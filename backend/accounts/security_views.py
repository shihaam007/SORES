"""Security (Super Admin): login attempts, sessions, lockouts — /api/v1/admin/security/*."""

from datetime import timedelta

from django.db.models import Count
from django.utils import timezone
from django_filters import rest_framework as df
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import filters, generics, mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.registry import get_setting

from .audit import log_action
from .models import LoginAttempt, User, UserSession
from .pagination import AdminPagination
from .rbac import HasPerm, P
from .security import failures_since_reset
from .serializers import AdminSessionSerializer, LoginAttemptSerializer, OptionalReasonSerializer

CanViewSecurity = HasPerm.of(P.SECURITY_VIEW)


class LoginAttemptFilter(df.FilterSet):
    result = df.ChoiceFilter(choices=LoginAttempt.Result.choices)
    failed = df.BooleanFilter(method="filter_failed")
    email = df.CharFilter(field_name="email", lookup_expr="iexact")
    ip = df.CharFilter(field_name="ip_address")
    user = df.UUIDFilter(field_name="user_id")
    created_after = df.IsoDateTimeFilter(field_name="created_at", lookup_expr="gte")
    created_before = df.IsoDateTimeFilter(field_name="created_at", lookup_expr="lte")

    def filter_failed(self, qs, name, value):
        bad = [LoginAttempt.Result.BAD_CREDENTIALS, LoginAttempt.Result.INACTIVE, LoginAttempt.Result.LOCKED,
               LoginAttempt.Result.OTP_FAILED]
        return qs.filter(result__in=bad) if value else qs.exclude(result__in=bad)

    class Meta:
        model = LoginAttempt
        fields = ["result", "failed", "email", "ip", "user", "created_after", "created_before"]


class LoginAttemptListView(generics.ListAPIView):
    """GET admin/security/login-attempts (?failed=true&email=&ip=&result=&created_after=)."""

    permission_classes = [CanViewSecurity]
    serializer_class = LoginAttemptSerializer
    pagination_class = AdminPagination
    queryset = LoginAttempt.objects.select_related("user")
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = LoginAttemptFilter
    search_fields = ["email", "ip_address", "user_agent"]
    ordering = ["-created_at"]


class SessionFilter(df.FilterSet):
    user = df.UUIDFilter(field_name="user_id")
    active = df.BooleanFilter(method="filter_active")

    def filter_active(self, qs, name, value):
        now = timezone.now()
        if value:
            return qs.filter(revoked_at__isnull=True, expires_at__gt=now)
        return qs.exclude(revoked_at__isnull=True, expires_at__gt=now)

    class Meta:
        model = UserSession
        fields = ["user", "active"]


class AdminSessionViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """
    GET  admin/security/sessions               (?active=true&user=<id>&search=)
    POST admin/security/sessions/{id}/revoke   {reason?}
    """

    permission_classes = [CanViewSecurity]
    serializer_class = AdminSessionSerializer
    pagination_class = AdminPagination
    queryset = UserSession.objects.select_related("user", "revoked_by")
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = SessionFilter
    search_fields = ["user__email", "user__full_name", "ip_address"]
    ordering_fields = ["last_seen_at", "created_at"]
    ordering = ["-last_seen_at"]

    @extend_schema(request=OptionalReasonSerializer, responses=AdminSessionSerializer)
    @action(detail=True, methods=["post"])
    def revoke(self, request, pk=None):
        session = self.get_object()
        if not session.is_active:
            raise ValidationError({"detail": "This session has already ended."})
        body = OptionalReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        session.revoke(by=request.user, reason=body.validated_data["reason"] or "revoked by admin")
        log_action(request.user, "security.session_revoked", session, request=request,
                   email=session.user.email, reason=body.validated_data["reason"], by="admin")
        return Response(AdminSessionSerializer(session).data)


class UnlockSerializer(serializers.Serializer):
    email = serializers.EmailField(required=False)
    ip = serializers.IPAddressField(required=False)

    def validate(self, attrs):
        if bool(attrs.get("email")) == bool(attrs.get("ip")):
            raise serializers.ValidationError("Give either an email or an IP address.")
        return attrs


class UnlockView(APIView):
    """POST admin/security/unlock {email} ama {ip} — fur xannibaadda login-ka."""

    permission_classes = [CanViewSecurity]

    @extend_schema(request=UnlockSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = UnlockSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        email, ip = (body.validated_data.get("email") or "").lower() or None, body.validated_data.get("ip")
        if email:
            LoginAttempt.objects.create(email=email, user=User.objects.filter(email=email).first(),
                                        result=LoginAttempt.Result.UNLOCKED)
        else:
            LoginAttempt.objects.create(email="", ip_address=ip, result=LoginAttempt.Result.UNLOCKED_IP)
        log_action(request.user, "security.unlocked", None, request=request, email=email, ip=ip)
        return Response({"unlocked": email or ip})


class SecuritySummaryView(APIView):
    """GET admin/security/summary — guuldarrooyinka 24 saac, akoonnada xannibmay, IP-yada ugu badan, sessions."""

    permission_classes = [CanViewSecurity]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        now = timezone.now()
        day = LoginAttempt.objects.filter(created_at__gte=now - timedelta(hours=24))
        failed = day.filter(result=LoginAttempt.Result.BAD_CREDENTIALS)
        window = now - timedelta(minutes=get_setting("login_lockout_minutes"))
        recent_emails = (
            LoginAttempt.objects.filter(created_at__gte=window, result=LoginAttempt.Result.BAD_CREDENTIALS)
            .values_list("email", flat=True).distinct()
        )
        limit = get_setting("login_max_failures")
        locked = sorted(e for e in recent_emails if failures_since_reset(email=e) >= limit)
        return Response(
            {
                "last_24h": {
                    "successful_logins": day.filter(result=LoginAttempt.Result.SUCCESS).count(),
                    "failed_logins": failed.count(),
                    "blocked_attempts": day.filter(result=LoginAttempt.Result.LOCKED).count(),
                },
                "locked_accounts": locked,
                "top_failed_ips": list(
                    failed.exclude(ip_address=None).values("ip_address").annotate(count=Count("id"))
                    .order_by("-count")[:5]
                ),
                "top_failed_emails": list(
                    failed.values("email").annotate(count=Count("id")).order_by("-count")[:5]
                ),
                "active_sessions": UserSession.active().count(),
                "users_online_15m": UserSession.active().filter(last_seen_at__gte=now - timedelta(minutes=15))
                .values("user").distinct().count(),
                "policy": {
                    "login_max_failures": limit,
                    "login_lockout_minutes": get_setting("login_lockout_minutes"),
                    "login_ip_max_failures": get_setting("login_ip_max_failures"),
                },
            }
        )
