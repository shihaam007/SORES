from django.conf import settings
from django.db import transaction
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import exceptions, generics, mixins, permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from core.registry import get_setting
from notifications.whatsapp import notify_registered

from . import security
from .audit import diff, log_action
from .models import User, UserSession
from .rbac import HasPerm, P
from .serializers import ProfileUpdateSerializer, RegisterSerializer, SessionSerializer, UserSerializer


class LoginSerializer(serializers.Serializer):
    email = serializers.CharField(max_length=254)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class TokenPairSerializer(serializers.Serializer):
    access = serializers.CharField()
    refresh = serializers.CharField()


class NoAuthMixin:
    """Endpoints login la'aan ah: token lama akhriyo, laakiin khaladka auth wuxuu ahaanayaa 401 (ma aha 403)."""

    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []

    def get_authenticate_header(self, request):
        return 'Bearer realm="api"'


class RegisterView(NoAuthMixin, generics.CreateAPIView):
    """POST /api/v1/auth/register — abuur akoon cusub (student ama researcher), soo celi JWT."""

    serializer_class = RegisterSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    def create(self, request, *args, **kwargs):
        security.ensure_not_in_maintenance()
        if not get_setting("allow_registration"):
            raise exceptions.PermissionDenied("New registrations are closed at the moment.")
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            user = serializer.save()
            tokens, _ = security.issue_tokens(user, request)
            notify_registered(user)  # WhatsApp, after commit, in the background; never blocks sign-up
        log_action(user, "user.registered", user, request=request, email=user.email, role=user.role,
                   signup_type=user.signup_type)
        return Response({"user": UserSerializer(user).data, **tokens}, status=status.HTTP_201_CREATED)


class LoginView(NoAuthMixin, APIView):
    """POST /api/v1/auth/login {email, password} -> {access, refresh}. Waa la diiwaangeliyaa, xannibaadna leh.

    Super Admin: {otp_required, challenge, email_hint, ...} instead; auth/login/verify gives the tokens.
    """

    @extend_schema(request=LoginSerializer, responses=TokenPairSerializer)
    def post(self, request):
        body = LoginSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        tokens = security.login(request, body.validated_data["email"], body.validated_data["password"])
        return Response(tokens)


class LoginCodeSerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=64)
    code = serializers.CharField(max_length=12)


class ResendCodeSerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=64)


class LoginVerifyView(NoAuthMixin, APIView):
    """POST /api/v1/auth/login/verify {challenge, code} -> {access, refresh}: Super Admin, step 2 (email code)."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "admin_otp"

    @extend_schema(request=LoginCodeSerializer, responses=TokenPairSerializer)
    def post(self, request):
        body = LoginCodeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return Response(security.verify_login_code(request, body.validated_data["challenge"], body.validated_data["code"]))


class LoginResendView(NoAuthMixin, APIView):
    """POST /api/v1/auth/login/resend {challenge}: a new email code (once a minute at most)."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "admin_otp"

    @extend_schema(request=ResendCodeSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = ResendCodeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return Response(security.resend_login_code(request, body.validated_data["challenge"]))


class GoogleSerializer(serializers.Serializer):
    # access_token: from the account chooser (our button); credential: an ID token from Google's own button.
    access_token = serializers.CharField(max_length=4096, required=False)
    credential = serializers.CharField(max_length=4096, required=False)
    # Language of the page: a new account (and its welcome email) uses it.
    locale = serializers.ChoiceField(choices=User.Locale.choices, required=False)

    def validate(self, attrs):
        if not attrs.get("access_token") and not attrs.get("credential"):
            raise serializers.ValidationError("Send access_token or credential.")
        return attrs


class GoogleLoginView(NoAuthMixin, APIView):
    """POST /api/v1/auth/google {access_token | credential, locale} -> {access, refresh, created}."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "google_login"

    @extend_schema(request=GoogleSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        from . import google

        body = GoogleSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        tokens, created = google.sign_in(
            request, data.get("credential"), data.get("locale"), access_token=data.get("access_token")
        )
        return Response({**tokens, "created": created}, status=status.HTTP_201_CREATED if created else 200)


class RefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class RefreshView(NoAuthMixin, APIView):
    """POST /api/v1/auth/refresh {refresh} -> {access, refresh}. Session xiran ama user aan firfircoonayn = 401."""

    @extend_schema(request=RefreshSerializer, responses=TokenPairSerializer)
    def post(self, request):
        body = RefreshSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            refresh = RefreshToken(body.validated_data["refresh"])
        except TokenError as e:
            raise exceptions.AuthenticationFailed(str(e), code="token_not_valid") from None
        user = User.objects.filter(pk=refresh.get(settings.SIMPLE_JWT.get("USER_ID_CLAIM", "user_id"))).first()
        if user is None or not user.is_active:
            raise exceptions.AuthenticationFailed(security.GENERIC_LOGIN_ERROR)
        session = security.check_session(refresh, user)
        security.ensure_not_in_maintenance(user)

        # Rotation: refresh cusub (isla sid), access cusub.
        refresh.set_jti()
        refresh.set_exp()
        refresh.set_iat()
        now = timezone.now()
        # A Super Admin's session is not extended: it ends ADMIN_SESSION_LIFETIME after the sign-in.
        extend = {} if user.role == User.Role.SUPER_ADMIN else {"expires_at": now + security.session_lifetime(user)}
        UserSession.objects.filter(pk=session.pk).update(last_seen_at=now, **extend)
        return Response({"access": str(refresh.access_token), "refresh": str(refresh)})


class LogoutView(APIView):
    """POST /api/v1/auth/logout — xir session-kan (token-yadiisu mar dambe ma shaqeeyaan)."""

    onboarding_exempt = True

    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        session = security.session_from_token(request.auth)
        if session:
            session.revoke(by=request.user, reason="logout")
            log_action(request.user, "security.logout", session, request=request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(generics.RetrieveUpdateAPIView):
    """GET/PATCH /api/v1/me — profile-ka isticmaalaha (oo ay ku jiraan ogolaanshihiisa iyo jaamacaddiisa)."""

    serializer_class = UserSerializer
    http_method_names = ["get", "patch", "head", "options"]
    parser_classes = [JSONParser, MultiPartParser, FormParser]  # multipart for the profile photo
    onboarding_exempt = True  # /onboarding reads the signed-in user before it is set up
    PROFILE_FIELDS = ("full_name", "email", "role", "locale", "phone", "organization", "research_interests", "bio")

    def get_object(self):
        return self.request.user

    @extend_schema(request=ProfileUpdateSerializer, responses=UserSerializer)
    def patch(self, request, *args, **kwargs):
        user = self.get_object()
        before = {f: getattr(user, f) for f in self.PROFILE_FIELDS}
        photo_before = user.avatar.name if user.avatar else ""
        ser = ProfileUpdateSerializer(user, data=request.data, partial=True, context=self.get_serializer_context())
        ser.is_valid(raise_exception=True)
        ser.save()
        changes = diff(before, {f: getattr(user, f) for f in self.PROFILE_FIELDS})
        photo_after = user.avatar.name if user.avatar else ""
        if photo_after != photo_before:
            changes["avatar"] = "updated" if photo_after else "removed"
        if changes:
            log_action(user, "user.profile_updated", user, request=request, changes=changes)
        return Response(UserSerializer(user, context=self.get_serializer_context()).data)


class MySessionViewSet(mixins.ListModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """
    GET    me/sessions                 sessions-kayga firfircoon (`current` = kan aan hadda isticmaalayo)
    DELETE me/sessions/{id}            xir session (qalab kale)
    POST   me/sessions/revoke-others   xir dhammaan kuwa kale
    """

    permission_classes = [HasPerm.of(P.SESSIONS_OWN)]
    serializer_class = SessionSerializer
    pagination_class = None

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return UserSession.objects.none()
        # Kaliya sessions-ka qofka laftiisa — qof kale kuma soo gali karo (404).
        return UserSession.active().filter(user=self.request.user)

    def get_serializer_context(self):
        current = security.session_from_token(self.request.auth)
        return {**super().get_serializer_context(), "current_sid": current.pk if current else None}

    def perform_destroy(self, session):
        session.revoke(by=self.request.user, reason="revoked by user")
        log_action(self.request.user, "security.session_revoked", session, request=self.request, by="self")

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["post"], url_path="revoke-others")
    def revoke_others(self, request):
        current = security.session_from_token(request.auth)
        n = self.get_queryset().exclude(pk=getattr(current, "pk", None)).update(
            revoked_at=timezone.now(), revoked_by=request.user, revoke_reason="revoked by user"
        )
        log_action(request.user, "security.sessions_revoked", request.user, request=request, count=n, by="self")
        return Response({"revoked": n})
