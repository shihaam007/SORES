"""Endpoints-ka Super Admin: /api/v1/admin/*  (kaliya role = super_admin)."""

from datetime import timedelta

from django.apps import apps
from django.db import transaction
from django.db.models import Count
from django.db.models.functions import TruncDate
from django.utils import timezone
from django_filters import rest_framework as df
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .audit import log_action
from .models import AuditLog, User
from .permissions import IsSuperAdmin
from .serializers import (
    AdminUserSerializer,
    AuditLogSerializer,
    OptionalReasonSerializer,
    ReasonSerializer,
    RoleChangeSerializer,
)

RESEARCHER_ROLES = (User.Role.STUDENT, User.Role.LECTURER)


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

    def get(self, request):
        live_users = User.objects.exclude(status=User.Status.DELETED)
        pending_institutions = count_optional("institutions", "Institution", status="pending")
        pending_quota = count_optional("forms", "QuotaRequest", status="pending")  # Marxaladda 1
        recent = AuditLog.objects.select_related("actor")[:10]
        return Response(
            {
                "totals": {
                    "researchers": live_users.filter(role__in=RESEARCHER_ROLES).count(),
                    "universities": count_optional("institutions", "Institution", status="approved"),
                    "research_projects": count_optional("workspace", "Project"),
                    "forms": count_optional("forms", "Form"),
                    "pending_approvals": pending_institutions + pending_quota,
                },
                "pending_approvals": {"institutions": pending_institutions, "quota_requests": pending_quota},
                "users_by_role": users_by_role(),
                "signups_last_30_days": signups_last_30_days(),
                "recent_activities": AuditLogSerializer(recent, many=True).data,
            }
        )


class AdminStatsView(APIView):
    """GET admin/stats — tirakoob guud (hore u jiray; dashboard-ka cusub isticmaal admin/overview)."""

    permission_classes = [IsSuperAdmin]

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


class AdminActivityListView(APIView):
    """GET admin/activities?action=&limit= — diiwaanka falalka oo dhan."""

    permission_classes = [IsSuperAdmin]

    def get(self, request):
        qs = AuditLog.objects.select_related("actor")
        if act := request.query_params.get("action"):
            qs = qs.filter(action=act)
        try:
            limit = min(max(int(request.query_params.get("limit", 50)), 1), 200)
        except ValueError:
            limit = 50
        return Response(AuditLogSerializer(qs[:limit], many=True).data)


class UserPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class AdminUserFilter(df.FilterSet):
    role = df.ChoiceFilter(choices=User.Role.choices)
    status = df.ChoiceFilter(choices=User.Status.choices)
    locale = df.ChoiceFilter(choices=User.Locale.choices)
    joined_after = df.DateFilter(field_name="date_joined", lookup_expr="date__gte")
    joined_before = df.DateFilter(field_name="date_joined", lookup_expr="date__lte")

    class Meta:
        model = User
        fields = ["role", "status", "locale", "joined_after", "joined_before"]


class AdminUserViewSet(viewsets.ReadOnlyModelViewSet):
    """
    GET    admin/users                      liis (search, role, status, locale, joined_after/before, ordering, page)
    GET    admin/users/{id}                 faahfaahin
    POST   admin/users/{id}/activate        {reason?}   -> active
    POST   admin/users/{id}/deactivate      {reason?}   -> deactivated
    POST   admin/users/{id}/suspend         {reason}    -> suspended (sabab waa lagama maarmaan)
    PATCH  admin/users/{id}/role            {role, reason?}
    DELETE admin/users/{id}                 {reason}    -> deleted (soft delete; dib loo soo celin karo activate)
    """

    permission_classes = [IsSuperAdmin]
    serializer_class = AdminUserSerializer
    pagination_class = UserPagination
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
            log_action(
                request.user, log_name, target,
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
        previous = target.role
        with transaction.atomic():
            target.role = new_role
            # Django admin: is_staff/is_superuser waxay raacaan door-ka super_admin.
            is_super = new_role == User.Role.SUPER_ADMIN
            target.is_staff = target.is_superuser = is_super
            target.save(update_fields=["role", "is_staff", "is_superuser", "updated_at"])
            log_action(
                request.user, "user.role_changed", target,
                email=target.email, reason=reason, **{"from": previous, "to": new_role},
            )
        return self._respond(target)

    def destroy(self, request, *args, **kwargs):
        return self._change_status(
            request, User.Status.DELETED, ReasonSerializer, "user.deleted",
            require_not=(User.Status.DELETED,),
        )
