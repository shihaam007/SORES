"""Endpoints-ka Super Admin: /api/v1/admin/*  (kaliya role = super_admin)."""

from datetime import timedelta

from django.db.models import Count
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework import filters, generics
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .permissions import IsSuperAdmin
from .serializers import AdminUserSerializer


class AdminStatsView(APIView):
    """GET admin/stats — tirakoob guud oo nidaamka."""

    permission_classes = [IsSuperAdmin]

    def get(self, request):
        since = timezone.now() - timedelta(days=29)
        per_day = {
            row["day"]: row["n"]
            for row in User.objects.filter(created_at__gte=since)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(n=Count("id"))
        }
        today = timezone.localdate()
        signups = [
            {"date": str(d), "count": per_day.get(d, 0)}
            for d in (today - timedelta(days=i) for i in range(29, -1, -1))
        ]
        by_role = {r: 0 for r in User.Role.values}
        for row in User.objects.values("role").annotate(n=Count("id")):
            by_role[row["role"]] = row["n"]
        return Response(
            {
                "users_total": sum(by_role.values()),
                "users_active": User.objects.filter(is_active=True).count(),
                "users_by_role": by_role,
                "signups_last_30_days": signups,
            }
        )


class AdminUserListView(generics.ListAPIView):
    """GET admin/users?search=&role= — liiska isticmaalayaasha."""

    permission_classes = [IsSuperAdmin]
    serializer_class = AdminUserSerializer
    filter_backends = [filters.SearchFilter]
    search_fields = ["email", "full_name"]

    def get_queryset(self):
        qs = User.objects.all().order_by("-created_at")
        role = self.request.query_params.get("role")
        if role in User.Role.values:
            qs = qs.filter(role=role)
        return qs
