"""
Sign in / sign up with Google (POST auth/google {credential}).

The login page shows Google's own button (Google Identity Services). Google gives the browser an
ID token (`credential`); this module checks it with Google and signs the person in:
- an existing account with the same email signs in;
- a new email gets a new account on the Free plan, exactly like the email sign-up (accounts/serializers.py),
  in the language of the page, and a welcome email (notifications/welcome.py);
- a Super Admin cannot use Google: their sign-in is email + password + email code (accounts/otp.py).

The token is checked at Google's tokeninfo endpoint (signature, expiry) and then here: it must be for our
GOOGLE_CLIENT_ID, from Google, and for a verified email. Only the standard library is used.
"""

import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings
from django.db import transaction
from rest_framework import exceptions, status

from core.registry import get_setting
from notifications.welcome import send_welcome

from . import security
from .audit import log_action
from .models import LoginAttempt, User

log = logging.getLogger(__name__)

TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
ISSUERS = {"accounts.google.com", "https://accounts.google.com"}
INVALID = "Google sign-in failed. Please try again."


class GoogleUnavailable(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Google sign-in is not available right now. Please use your email and password."
    default_code = "google_unavailable"


def verify_credential(credential):
    """The checked claims of a Google ID token (email lower-cased), or AuthenticationFailed."""
    client_id = settings.GOOGLE_CLIENT_ID
    if not client_id:
        raise GoogleUnavailable()
    if not credential or len(credential) > 4096:
        raise exceptions.AuthenticationFailed(INVALID, code="google_invalid")
    url = f"{TOKENINFO_URL}?{urllib.parse.urlencode({'id_token': credential})}"
    req = urllib.request.Request(url, headers={"User-Agent": "SORES/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            claims = json.load(res)
    except urllib.error.HTTPError as exc:
        if exc.code == 400:  # Google: not a valid / expired token
            raise exceptions.AuthenticationFailed(INVALID, code="google_invalid") from None
        log.error("Google tokeninfo error: HTTP %s", exc.code)
        raise GoogleUnavailable() from None
    except Exception as exc:  # noqa: BLE001 - network errors, timeouts, bad JSON
        log.error("Google tokeninfo not reachable: %s", exc)
        raise GoogleUnavailable() from None

    email = (claims.get("email") or "").strip().lower()
    try:
        expired = int(claims.get("exp", 0)) < time.time()
    except (TypeError, ValueError):
        expired = True
    if (
        claims.get("aud") != client_id
        or claims.get("iss") not in ISSUERS
        or str(claims.get("email_verified")).lower() != "true"
        or not email
        or expired
    ):
        raise exceptions.AuthenticationFailed(INVALID, code="google_invalid")
    claims["email"] = email
    return claims


def _create_account(claims, request, locale=None):
    from billing.services import start_onboarding_plan

    if not get_setting("allow_registration"):
        raise exceptions.PermissionDenied("New registrations are closed at the moment.")
    name = (claims.get("name") or "").strip()[:150] or claims["email"].split("@")[0][:150]
    extra = {"locale": locale} if locale in User.Locale.values else {}
    user = User.objects.create_user(
        claims["email"], None, full_name=name, role=User.Role.RESEARCHER, onboarding_completed=True, **extra
    )  # no password: they sign in with Google
    start_onboarding_plan(user, "free", "academic", "month", request=request)
    return user


def sign_in(request, credential, locale=None):
    """-> ({access, refresh}, created) for the Google account in `credential`."""
    claims = verify_credential(credential)
    email = claims["email"]
    user = User.objects.filter(email=email).first()
    created = False
    if user is None:
        security.ensure_not_in_maintenance()
        with transaction.atomic():
            user = _create_account(claims, request, locale)
            tokens, _ = security.issue_tokens(user, request)
            send_welcome(user)  # after commit, in the background; never blocks the sign-up
        created = True
        log_action(user, "user.registered", user, request=request, email=email, role=user.role,
                   signup_type=user.signup_type, method="google")
    else:
        if user.role == User.Role.SUPER_ADMIN:
            raise exceptions.PermissionDenied(
                "Super Admins sign in with their email and password.", code="google_not_for_admin"
            )
        if not user.is_active:
            security._record(request, email, LoginAttempt.Result.INACTIVE, user)
            raise exceptions.AuthenticationFailed(security.GENERIC_LOGIN_ERROR)
        security.ensure_not_in_maintenance(user)
        tokens, _ = security.issue_tokens(user, request)
    security._record(request, email, LoginAttempt.Result.SUCCESS, user)
    return tokens, created
