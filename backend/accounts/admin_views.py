"""Endpoints-ka Super Admin: /api/v1/admin/*  (kaliya role = super_admin)."""

from datetime import timedelta

from django.apps import apps
from django.db import transaction
from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.utils import timezone
from django_filters import rest_framework as df
from rest_framework import filters, generics, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from . import security
from .audit import log_action
from .deletion import permanently_delete
from .models import AuditLog, User, UserSession
from .pagination import AdminPagination
from .permissions import IsSuperAdmin
from .serializers import (
    AdminProfileUpdateSerializer,
    AdminUserSerializer,
    AuditLogSerializer,
    OptionalReasonSerializer,
    ReasonSerializer,
    RoleChangeSerializer,
)

RESEARCHER_ROLES = (User.Role.STUDENT, User.Role.RESEARCHER, User.Role.LECTURER)


def count_optional(app_label, model_name, **filters_):
    """Tiri model-ka haddii app-kiisu jiro; haddii kale 0 (forms/projects weli lama dhisin)."""
    try:
        model = apps.get_model(app_label, model_name)
    except LookupError:
        return 0
    return model.objects.filter(**filters_).count()


def signups_last_30_days():
    since = timezone.now() - timedelta(days=29)
    per_day = {
        row["day"]: row["n"]
        for row in User.objects.filter(created_at__gte=since)
        .annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(n=Count("id"))
    }
    today = timezone.localdate()
    return [
        {"date": str(d), "count": per_day.get(d, 0)}
        for d in (today - timedelta(days=i) for i in range(29, -1, -1))
    ]


def users_by_role():
    by_role = {r: 0 for r in User.Role.values}
    for row in User.objects.exclude(status=User.Status.DELETED).values("role").annotate(n=Count("id")):
        by_role[row["role"]] = row["n"]
    return by_role


class AdminOverviewView(APIView):
    """GET admin/overview — dashboard-ka: totals, pending approvals, recent activities."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        live_users = User.objects.exclude(status=User.Status.DELETED)
        pending_institutions = count_optional("institutions", "Institution", status="pending")
        pending_quota = count_optional("forms", "QuotaRequest", status="pending")  # Marxaladda 1
        pending_research = count_optional("research", "PublicationRequest", status__in=["pending_supervisor", "pending_approval"])
        open_tickets = count_optional("support", "SupportTicket", status__in=["open", "in_progress"])
        recent = AuditLog.objects.select_related("actor")[:10]
        return Response(
            {
                "totals": {
                    "researchers": live_users.filter(role__in=RESEARCHER_ROLES).count(),
                    "universities": count_optional("institutions", "Institution", status="approved"),
                    "research_projects": count_optional("research", "ResearchProject"),
                    "forms": count_optional("forms", "Form"),
                    "pending_approvals": pending_institutions + pending_quota + pending_research,
                    "open_support_tickets": open_tickets,
                },
                "pending_approvals": {
                    "institutions": pending_institutions,
                    "quota_requests": pending_quota,
                    "research_publications": pending_research,
                },
                "users_by_role": users_by_role(),
                "signups_last_30_days": signups_last_30_days(),
                "recent_activities": AuditLogSerializer(recent, many=True).data,
            }
        )


class AdminStatsView(APIView):
    """GET admin/stats — tirakoob guud (hore u jiray; dashboard-ka cusub isticmaal admin/overview)."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        by_role = users_by_role()
        return Response(
            {
                "users_total": sum(by_role.values()),
                "users_active": User.objects.filter(status=User.Status.ACTIVE).count(),
                "users_by_role": by_role,
                "signups_last_30_days": signups_last_30_days(),
            }
        )


class ActivityFilter(df.FilterSet):
    action = df.CharFilter(field_name="action", lookup_expr="exact")
    action_prefix = df.CharFilter(field_name="action", lookup_expr="startswith")  # tusaale user. | institution. | plan.
    actor = df.UUIDFilter(field_name="actor_id")
    target_type = df.CharFilter(field_name="target_type", lookup_expr="exact")
    target_id = df.CharFilter(field_name="target_id", lookup_expr="exact")
    created_after = df.DateFilter(field_name="created_at", lookup_expr="date__gte")
    created_before = df.DateFilter(field_name="created_at", lookup_expr="date__lte")

    class Meta:
        model = AuditLog
        fields = ["action", "action_prefix", "actor", "target_type", "target_id", "created_after", "created_before"]


class AdminActivityListView(generics.ListAPIView):
    """GET admin/activities — activity logs: yaa, maxaa, goorma (filter + pagination)."""

    permission_classes = [IsSuperAdmin]
    serializer_class = AuditLogSerializer
    pagination_class = AdminPagination
    queryset = AuditLog.objects.select_related("actor")
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = ActivityFilter
    search_fields = ["actor__full_name", "actor__email", "action", "target_id"]
    ordering_fields = ["created_at"]
    ordering = ["-created_at"]


class AdminUserFilter(df.FilterSet):
    role = df.ChoiceFilter(choices=User.Role.choices)
    status = df.ChoiceFilter(choices=User.Status.choices)
    locale = df.ChoiceFilter(choices=User.Locale.choices)
    joined_after = df.DateFilter(field_name="date_joined", lookup_expr="date__gte")
    joined_before = df.DateFilter(field_name="date_joined", lookup_expr="date__lte")
    # Codsiyada macallinka ee weli furan: is-diiwaangeliyay "lecturer" laakiin aan weli la siin doorka.
    lecturer_requested = df.BooleanFilter(method="filter_lecturer_requested")

    def filter_lecturer_requested(self, qs, name, value):
        pending = Q(signup_type=User.SignupType.LECTURER) & ~Q(role=User.Role.LECTURER)
        return qs.filter(pending) if value else qs.exclude(pending)

    class Meta:
        model = User
        fields = ["role", "status", "locale", "joined_after", "joined_before", "lecturer_requested"]


class ResponseQuotaSerializer(serializers.Serializer):
    unlimited_responses = serializers.BooleanField(required=False)
    custom_responses_limit = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=10_000_000)


class AdminUserViewSet(viewsets.ReadOnlyModelViewSet):
    """
    GET    admin/users                      liis (search, role, status, locale, joined_after/before, ordering, page)
    GET    admin/users/{id}                 faahfaahin
    POST   admin/users/{id}/activate        {reason?}   -> active
    POST   admin/users/{id}/deactivate      {reason?}   -> deactivated
    POST   admin/users/{id}/suspend         {reason}    -> suspended (sabab waa lagama maarmaan)
    PATCH  admin/users/{id}/role            {role, reason?}
    PATCH  admin/users/{id}/profile         {full_name?, email?, phone?, organization?, signup_type?}
    DELETE admin/users/{id}                 {reason}    -> deleted (soft delete; dib loo soo celin karo activate)
    """

    permission_classes = [IsSuperAdmin]
    serializer_class = AdminUserSerializer
    pagination_class = AdminPagination
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = AdminUserFilter
    search_fields = ["email", "full_name"]
    ordering_fields = ["created_at", "date_joined", "full_name", "email", "last_login"]
    ordering = ["-created_at"]

    def get_queryset(self):
        qs = User.objects.select_related("status_changed_by")
        # Akoonnada la tirtiray waa la qariyaa ilaa si gaar ah loo weydiiyo (?status=deleted).
        if self.action == "list" and "status" not in self.request.query_params:
            qs = qs.exclude(status=User.Status.DELETED)
        return qs

    # ---- caawiyeyaal ----
    def _target(self):
        target = self.get_object()
        if target.pk == self.request.user.pk:
            raise ValidationError({"detail": "You cannot do this to your own account."})
        if target.anonymized_at:
            raise ValidationError({"detail": "This account was permanently deleted and cannot be changed."})
        return target

    def _respond(self, target):
        target.refresh_from_db()
        return Response(AdminUserSerializer(target).data)

    def _change_status(self, request, new_status, serializer_class, log_name, *, require_not=()):
        target = self._target()
        if target.status in require_not:
            raise ValidationError({"detail": f"Account is already {target.status}."})
        data = serializer_class(data=request.data)
        data.is_valid(raise_exception=True)
        reason = data.validated_data.get("reason", "")
        previous = target.status
        with transaction.atomic():
            target.set_status(new_status, by=request.user, reason=reason)
            if new_status != User.Status.ACTIVE:
                # Ka saar qalab kasta hadda (token-yadiisu isla markiiba way dhacaan).
                UserSession.revoke_all_for(target, by=request.user, reason=f"account {new_status}")
            log_action(
                request.user, log_name, target, request=request,
                email=target.email, reason=reason, **{"from": previous, "to": new_status},
            )
        return self._respond(target)

    # ---- falalka ----
    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        return self._change_status(
            request, User.Status.ACTIVE, OptionalReasonSerializer, "user.activated",
            require_not=(User.Status.ACTIVE,),
        )

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        return self._change_status(
            request, User.Status.DEACTIVATED, OptionalReasonSerializer, "user.deactivated",
            require_not=(User.Status.DEACTIVATED, User.Status.DELETED),
        )

    @action(detail=True, methods=["post"])
    def suspend(self, request, pk=None):
        return self._change_status(
            request, User.Status.SUSPENDED, ReasonSerializer, "user.suspended",
            require_not=(User.Status.SUSPENDED, User.Status.DELETED),
        )

    @action(detail=True, methods=["patch"])
    def role(self, request, pk=None):
        target = self._target()
        data = RoleChangeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        new_role, reason = data.validated_data["role"], data.validated_data["reason"]
        if new_role == target.role:
            raise ValidationError({"role": "User already has this role."})
        if new_role == User.Role.SUPER_ADMIN:
            # A stolen admin session alone must not be able to create another admin.
            security.confirm_password(request, data.validated_data["current_password"])
        previous = target.role
        with transaction.atomic():
            target.role = new_role
            # Django admin: is_staff/is_superuser waxay raacaan door-ka super_admin.
            is_super = new_role == User.Role.SUPER_ADMIN
            target.is_staff = target.is_superuser = is_super
            target.save(update_fields=["role", "is_staff", "is_superuser", "updated_at"])
            if is_super or previous == User.Role.SUPER_ADMIN:
                # Old sessions were opened without the admin email code, or with admin access: sign in again.
                UserSession.revoke_all_for(target, by=request.user, reason="role changed")
            log_action(
                request.user, "user.role_changed", target, request=request,
                email=target.email, reason=reason, **{"from": previous, "to": new_role},
            )
        return self._respond(target)

    @extend_schema(request=AdminProfileUpdateSerializer, responses=AdminUserSerializer)
    @action(detail=True, methods=["patch"])
    def profile(self, request, pk=None):
        target = self.get_object()
        if target.status == User.Status.DELETED:
            raise ValidationError({"detail": "Restore this account before editing it."})
        data = AdminProfileUpdateSerializer(data=request.data, context={"target": target})
        data.is_valid(raise_exception=True)
        if target.role == User.Role.SUPER_ADMIN and data.validated_data.get("email", target.email) != target.email:
            # The sign-in code goes to this address; the admin changes it on their own account page (password needed).
            raise ValidationError({"email": "A Super Admin's email can only be changed on their own account page."})
        changes = {}
        for field, value in data.validated_data.items():
            if getattr(target, field) != value:
                changes[field] = {"from": getattr(target, field), "to": value}
                setattr(target, field, value)
        # The admin's Academic / Industry choice (signup_type) is also the account type plans follow.
        if "signup_type" in changes:
            target.account_type = (
                User.AccountType.INDUSTRY if target.signup_type == User.SignupType.INDUSTRY else User.AccountType.ACADEMIC
            )
        if changes:
            with transaction.atomic():
                extra = ["account_type"] if "signup_type" in changes else []
                target.save(update_fields=[*changes, *extra, "updated_at"])
                log_action(request.user, "user.updated", target, request=request, email=target.email, changes=changes)
        return self._respond(target)

    @extend_schema(request=OpenApiTypes.OBJECT, responses=AdminUserSerializer)
    @action(detail=True, methods=["patch"], url_path="response-quota")
    def response_quota(self, request, pk=None):
        """Super Admin only (IsSuperAdmin on this viewset): this person's monthly Forms response limit.
        {"unlimited_responses": bool, "custom_responses_limit": int | null (null = the plan's limit)}."""
        target = self.get_object()
        data = ResponseQuotaSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        new = {
            "unlimited_responses": data.validated_data.get("unlimited_responses", target.unlimited_responses),
            "custom_responses_limit": data.validated_data.get("custom_responses_limit", target.custom_responses_limit),
        }
        changes = {k: {"from": getattr(target, k), "to": v} for k, v in new.items() if getattr(target, k) != v}
        if changes:
            from forms.access import release_held
            from forms.models import Form

            with transaction.atomic():
                for k in changes:
                    setattr(target, k, new[k])
                target.save(update_fields=[*changes, "updated_at"])
                log_action(request.user, "user.response_quota_changed", target, request=request, email=target.email, changes=changes)
            for form in Form.objects.filter(owner=target, responses__status="held").distinct():
                release_held(form)  # a higher limit lets responses that were held through, oldest first
        return self._respond(target)

    @extend_schema(request=OptionalReasonSerializer, responses=OpenApiTypes.OBJECT)
    @action(detail=True, methods=["post"], url_path="revoke-sessions")
    def revoke_sessions(self, request, pk=None):
        target = self._target()
        data = OptionalReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        n = UserSession.revoke_all_for(target, by=request.user, reason=data.validated_data["reason"] or "revoked by admin")
        log_action(request.user, "security.sessions_revoked", target, request=request,
                   email=target.email, count=n, by="admin", reason=data.validated_data["reason"])
        return Response({"revoked": n})

    @extend_schema(request=ReasonSerializer, responses={204: None})
    @action(detail=True, methods=["post"], url_path="delete-permanently")
    def delete_permanently(self, request, pk=None):
        """Second step after Delete: remove the account and its data completely (accounts/deletion.py)."""
        target = self.get_object()
        if target.pk == request.user.pk:
            raise ValidationError({"detail": "You cannot do this to your own account."})
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        permanently_delete(target, by=request.user, reason=data.validated_data["reason"], request=request)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def destroy(self, request, *args, **kwargs):
        return self._change_status(
            request, User.Status.DELETED, ReasonSerializer, "user.deleted",
            require_not=(User.Status.DELETED,),
        )
