"""
Super Admin sign-in, step 2: a 6-digit code sent to the admin's email with Resend.

- auth/login with a correct password for a Super Admin returns
  {otp_required, challenge, email_hint, expires_in, resend_in} instead of tokens.
- auth/login/verify {challenge, code} returns the tokens (accounts/security.py: verify_login_code).
- auth/login/resend {challenge} sends a new code: at most once a minute and MAX_SENDS times.

Only an HMAC of the code is stored. A code lasts ADMIN_OTP_TTL_MINUTES, allows MAX_ATTEMPTS tries and
works once; a wrong code counts as a failed sign-in for the lockout (accounts/security.py).
Without RESEND_API_KEY: in DEBUG the code goes to the server log; otherwise sign-in stops with 503.
Only the standard library is used to call Resend (no new packages).
"""

import hashlib
import hmac
import json
import logging
import secrets
import urllib.error
import urllib.request
from datetime import timedelta
from html import escape

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import exceptions, status

from .audit import client_ip
from .models import LoginChallenge, User

log = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"
MAX_ATTEMPTS = 5
MAX_SENDS = 5
RESEND_COOLDOWN_SECONDS = 60
# A sign-in that was started but not finished can be resent (new code) for this long.
RESTART_AFTER = timedelta(hours=1)
INVALID_CODE = "The code is wrong or has expired."
RESTART = "This sign-in has expired. Please sign in again."


class OtpUnavailable(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "We could not send the sign-in code. Please try again in a few minutes."
    default_code = "otp_unavailable"


class OtpCooldown(exceptions.APIException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_detail = "Please wait a moment before asking for a new code."
    default_code = "otp_cooldown"


def required_for(user):
    return bool(settings.ADMIN_OTP_REQUIRED and user.role == User.Role.SUPER_ADMIN)


def _ttl():
    return timedelta(minutes=settings.ADMIN_OTP_TTL_MINUTES)


def _new_code():
    return f"{secrets.randbelow(10 ** 6):06d}"


def _hash(challenge_id, code):
    msg = f"admin-otp:{challenge_id}:{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()


def matches(challenge, code):
    code = "".join(str(code or "").split())
    return len(code) == 6 and code.isdigit() and hmac.compare_digest(challenge.code_hash, _hash(challenge.pk, code))


def mask_email(email):
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}"


def usable(challenge):
    """The code of this challenge may still be tried."""
    user = challenge.user
    return (
        challenge.used_at is None
        and challenge.expires_at > timezone.now()
        and challenge.attempts < MAX_ATTEMPTS
        and user.is_active
        and required_for(user)
    )


def get(challenge_id):
    try:
        return LoginChallenge.objects.select_related("user").filter(pk=challenge_id).first()
    except (ValueError, DjangoValidationError):
        return None


def payload(challenge):
    return {
        "otp_required": True,
        "challenge": str(challenge.pk),
        "email_hint": mask_email(challenge.user.email),
        "expires_in": int(_ttl().total_seconds()),
        "resend_in": RESEND_COOLDOWN_SECONDS,
    }


def _message(user, code, request):
    minutes = settings.ADMIN_OTP_TTL_MINUTES
    ip = client_ip(request) or "unknown"
    text = (
        f"Your SORES admin sign-in code is {code}.\n\n"
        f"It expires in {minutes} minutes and works once.\n"
        f"Requested from IP {ip}.\n\n"
        "If you did not try to sign in, someone knows your password: change it now."
    )
    html = f"""<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#1f2937">
  <h2 style="margin:0 0 12px">SORES admin sign-in</h2>
  <p>Enter this code to finish signing in:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:16px 0">{code}</p>
  <p>It expires in {minutes} minutes and works once. Requested from IP {escape(ip)}.</p>
  <p style="color:#6b7280;font-size:13px">If you did not try to sign in, someone knows your password: change it now.</p>
</div>"""
    return f"{code} is your SORES admin sign-in code", text, html


def send(user, code, request):
    subject, text, html = _message(user, code, request)
    key = settings.RESEND_API_KEY
    if not key:
        if settings.DEBUG:
            log.warning("RESEND_API_KEY is not set (DEBUG): admin sign-in code for %s is %s", user.email, code)
            return
        log.error("RESEND_API_KEY is not set: admin sign-in codes cannot be sent.")
        raise OtpUnavailable()
    body = json.dumps(
        {"from": settings.RESEND_FROM, "to": [user.email], "subject": subject, "text": text, "html": html}
    ).encode()
    req = urllib.request.Request(
        RESEND_URL,
        data=body,
        method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "SORES/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            res.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read()[:300].decode("utf-8", "replace")
        log.error("Resend refused the admin sign-in email (HTTP %s): %s", exc.code, detail)
        raise OtpUnavailable() from None
    except Exception as exc:  # noqa: BLE001 - network errors, timeouts
        log.error("Admin sign-in email not sent: %s", exc)
        raise OtpUnavailable() from None


def start(user, request):
    """Password was right: send a code and return what the login page needs for step 2."""
    code = _new_code()
    challenge = LoginChallenge(user=user, expires_at=timezone.now() + _ttl(), ip_address=client_ip(request))
    challenge.code_hash = _hash(challenge.pk, code)
    send(user, code, request)
    challenge.save()
    return payload(challenge)


def resend(challenge, request):
    """A new code for a sign-in that was started (the old code stops working)."""
    now = timezone.now()
    user = challenge.user
    if (
        challenge.used_at is not None
        or challenge.created_at < now - RESTART_AFTER
        or challenge.attempts >= MAX_ATTEMPTS
        or challenge.sends >= MAX_SENDS
        or not user.is_active
        or not required_for(user)
    ):
        raise exceptions.AuthenticationFailed(RESTART, code="otp_restart")
    wait = RESEND_COOLDOWN_SECONDS - int((now - challenge.last_sent_at).total_seconds())
    if wait > 0:
        raise OtpCooldown(f"Please wait {wait} seconds before asking for a new code.")
    code = _new_code()
    send(user, code, request)
    challenge.code_hash = _hash(challenge.pk, code)
    challenge.expires_at = now + _ttl()
    challenge.sends += 1
    challenge.last_sent_at = now
    challenge.save(update_fields=["code_hash", "expires_at", "sends", "last_sent_at", "updated_at"])
    return payload(challenge)
