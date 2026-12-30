"""
Amniga galitaanka: login la diiwaangeliyo + xannibaad (lockout), sessions, iyo maintenance mode.

- Login kasta (guul/guuldarro) -> LoginAttempt.
- `login_max_failures` guuldarro email-ka ah gudaha `login_lockout_minutes` -> waa la xannibaa (429)
  ilaa waqtigu dhaco ama admin furo. IP-ga sidoo kale wuxuu leeyahay xad (`login_ip_max_failures`).
- Login guulaystay -> UserSession; token-yada (access + refresh) waxay sitaan `sid`.
- Codsi kasta: SoresJWTAuthentication waxay hubisaa in session-ku furan yahay (revoked = 401)
  iyo maintenance mode (kaliya Super Admin ayaa sii shaqayn kara).
"""

from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.contrib.auth.models import update_last_login
from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from rest_framework import exceptions, permissions, status
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.tokens import RefreshToken

from core.registry import get_setting

from .audit import client_ip, log_action
from . import otp
from .models import LoginAttempt, LoginChallenge, User, UserSession

SID_CLAIM = "sid"
GENERIC_LOGIN_ERROR = "No active account found with the given credentials."
SESSION_TOUCH_SECONDS = 60
# A Super Admin signs in again (password + email code) after this long, however active the session is.
ADMIN_SESSION_LIFETIME = timedelta(hours=12)
# Counted for the lockout: a wrong password, and a wrong Super Admin email code.
FAILED_RESULTS = (LoginAttempt.Result.BAD_CREDENTIALS, LoginAttempt.Result.OTP_FAILED)


class Locked(exceptions.APIException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_detail = "Too many failed sign-in attempts. Try again later."
    default_code = "locked"


class Maintenance(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "SORES is under maintenance. Please try again later."
    default_code = "maintenance"


def ensure_not_in_maintenance(user=None):
    if get_setting("maintenance_mode") and not (user and user.role == User.Role.SUPER_ADMIN):
        raise Maintenance(get_setting("maintenance_message") or None)


def _user_agent(request):
    return request.META.get("HTTP_USER_AGENT", "")[:300]


def _record(request, email, result, user=None):
    return LoginAttempt.objects.create(
        email=email, user=user, ip_address=client_ip(request), user_agent=_user_agent(request), result=result
    )


def failures_since_reset(email=None, ip=None):
    """Guuldarrooyinka daaqadda lockout-ka, ka dib login-kii u dambeeyay ee guulaystay ama furitaankii admin."""
    window_start = timezone.now() - timedelta(minutes=get_setting("login_lockout_minutes"))
    qs = LoginAttempt.objects.filter(created_at__gte=window_start)
    qs = qs.filter(email=email) if email is not None else qs.filter(ip_address=ip)
    reset_kinds = [LoginAttempt.Result.SUCCESS, LoginAttempt.Result.UNLOCKED] if email is not None else [
        LoginAttempt.Result.UNLOCKED_IP
    ]
    last_reset = qs.filter(result__in=reset_kinds).aggregate(t=Max("created_at"))["t"]
    if last_reset:
        qs = qs.filter(created_at__gt=last_reset)
    return qs.filter(result__in=FAILED_RESULTS).count()


def is_locked(email=None, ip=None):
    if email is not None:
        return failures_since_reset(email=email) >= get_setting("login_max_failures")
    if ip is not None:
        return failures_since_reset(ip=ip) >= get_setting("login_ip_max_failures")
    return False


def session_lifetime(user):
    if user.role == User.Role.SUPER_ADMIN:
        return ADMIN_SESSION_LIFETIME
    return settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"]


def confirm_password(request, password):
    """The signed-in person types their password again before a critical change. Wrong ones count for the lockout."""
    user = request.user
    if is_locked(email=user.email) or is_locked(ip=client_ip(request)):
        raise Locked()
    if not password or not user.check_password(password):
        if password:
            _record(request, user.email, LoginAttempt.Result.BAD_CREDENTIALS, user)
        raise exceptions.ValidationError({"current_password": "Enter your own password to confirm this change."})


def issue_tokens(user, request):
    """Abuur session cusub iyo token-yo sita `sid`."""
    refresh = RefreshToken.for_user(user)
    session = UserSession.objects.create(
        user=user,
        ip_address=client_ip(request),
        user_agent=_user_agent(request),
        expires_at=timezone.now() + session_lifetime(user),
    )
    refresh[SID_CLAIM] = str(session.pk)
    update_last_login(None, user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}, session


def login(request, email, password):
    email = (email or "").strip().lower()
    ip = client_ip(request)
    if is_locked(email=email) or is_locked(ip=ip):
        _record(request, email, LoginAttempt.Result.LOCKED, User.objects.filter(email=email).first())
        raise Locked()

    user = User.objects.filter(email=email).first()
    if user is None:
        User().set_password(password)  # waqti isku mid ah: ha muujin in email-ku jiro iyo in kale
        _record(request, email, LoginAttempt.Result.BAD_CREDENTIALS)
        raise exceptions.AuthenticationFailed(GENERIC_LOGIN_ERROR)
    if not user.check_password(password):
        _record(request, email, LoginAttempt.Result.BAD_CREDENTIALS, user)
        if is_locked(email=email):
            log_action(None, "security.account_locked", user, request=request, email=email)
        raise exceptions.AuthenticationFailed(GENERIC_LOGIN_ERROR)
    if not user.is_active:
        _record(request, email, LoginAttempt.Result.INACTIVE, user)
        raise exceptions.AuthenticationFailed(GENERIC_LOGIN_ERROR)

    ensure_not_in_maintenance(user)
    if otp.required_for(user):
        # Super Admin: no tokens yet; a code goes to the email and auth/login/verify finishes the sign-in.
        result = otp.start(user, request)
        _record(request, email, LoginAttempt.Result.OTP_SENT, user)
        return result
    tokens, _ = issue_tokens(user, request)
    _record(request, email, LoginAttempt.Result.SUCCESS, user)
    return tokens


def _challenge_or_401(challenge_id):
    challenge = otp.get(challenge_id)
    if challenge is None:
        raise exceptions.AuthenticationFailed(otp.INVALID_CODE, code="otp_invalid")
    return challenge


def verify_login_code(request, challenge_id, code):
    """Step 2 of a Super Admin sign-in: the email code -> tokens."""
    challenge = _challenge_or_401(challenge_id)
    user = challenge.user
    if is_locked(email=user.email) or is_locked(ip=client_ip(request)):
        _record(request, user.email, LoginAttempt.Result.LOCKED, user)
        raise Locked()

    with transaction.atomic():
        challenge = LoginChallenge.objects.select_for_update().select_related("user").get(pk=challenge.pk)
        ok_to_try = otp.usable(challenge)
        right = ok_to_try and otp.matches(challenge, code)
        if right:
            challenge.used_at = timezone.now()
            challenge.save(update_fields=["used_at", "updated_at"])
        elif ok_to_try:
            challenge.attempts += 1
            challenge.save(update_fields=["attempts", "updated_at"])

    if not ok_to_try:
        raise exceptions.AuthenticationFailed(otp.INVALID_CODE, code="otp_invalid")
    if not right:
        _record(request, user.email, LoginAttempt.Result.OTP_FAILED, user)
        if is_locked(email=user.email):
            log_action(None, "security.account_locked", user, request=request, email=user.email)
        raise exceptions.AuthenticationFailed(otp.INVALID_CODE, code="otp_invalid")

    ensure_not_in_maintenance(user)
    tokens, _ = issue_tokens(user, request)
    _record(request, user.email, LoginAttempt.Result.SUCCESS, user)
    return tokens


def resend_login_code(request, challenge_id):
    challenge = _challenge_or_401(challenge_id)
    if is_locked(email=challenge.user.email) or is_locked(ip=client_ip(request)):
        raise Locked()
    return otp.resend(challenge, request)


def session_from_token(token):
    sid = token.get(SID_CLAIM) if token is not None else None
    if not sid:
        return None
    try:
        return UserSession.objects.filter(pk=sid).first()
    except (ValueError, DjangoValidationError):
        return None


def check_session(token, user):
    """Session-ka token-ka: waa inuu jiraa, uu leeyahay user-kan, oo uusan xirnayn."""
    session = session_from_token(token)
    if session is None or session.user_id != user.pk or not session.is_active:
        raise exceptions.AuthenticationFailed("This session has ended. Please sign in again.", code="session_revoked")
    return session


class SoresJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, token = result
        session = check_session(token, user)
        if (timezone.now() - session.last_seen_at).total_seconds() > SESSION_TOUCH_SECONDS:
            UserSession.objects.filter(pk=session.pk).update(last_seen_at=timezone.now())
        ensure_not_in_maintenance(user)
        if not user.onboarding_completed and not onboarding_exempt(request):
            raise exceptions.PermissionDenied(
                "Finish setting up your account first.", code="onboarding_required"
            )
        return user, token


def onboarding_exempt(request):
    """
    Endpoints open to someone who has not finished /onboarding: those marked `onboarding_exempt`
    (me, logout, onboarding/complete) and public ones (AllowAny). Everything else answers 403.
    """
    view = (getattr(request, "parser_context", None) or {}).get("view")
    if view is None:
        return False
    if getattr(view, "onboarding_exempt", False):
        return True
    return any(p is permissions.AllowAny for p in getattr(view, "permission_classes", ()))

