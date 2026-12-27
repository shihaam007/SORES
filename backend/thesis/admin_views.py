"""
Super Admin controls for the AI Thesis Agent (spec FR-004, FR-006).

GET  admin/thesis/access?q=&source=&active=     who has (or had) access, how and when
POST admin/thesis/access {user_id, reason?}     grant, whatever they paid
GET  admin/thesis/access/<user_id>              one person's access (the admin user page card)
POST admin/thesis/access/<user_id>/revoke {reason?}
"""

from django.contrib.auth import get_user_model
from django.db.models import Q
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.pagination import AdminPagination
from accounts.permissions import IsSuperAdmin

from . import access
from .models import ThesisAccess

User = get_user_model()


def _person(u):
    return {"id": str(u.pk), "email": u.email, "full_name": u.full_name} if u else None


def access_out(row):
    if row is None:
        return None
    return {
        "user": _person(row.user),
        "source": row.source,
        "active": row.active,
        "payment": str(row.payment_id) if row.payment_id else None,
        "granted_by": _person(row.granted_by),
        "granted_at": row.granted_at.isoformat() if row.granted_at else None,
        "revoked_by": _person(row.revoked_by),
        "revoked_at": row.revoked_at.isoformat() if row.revoked_at else None,
        "reason": row.reason,
        "theses": row.user.theses.count(),
    }


class GrantSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class AdminAccessListView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        qs = ThesisAccess.objects.select_related("user", "granted_by", "revoked_by").order_by("-updated_at")
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(user__email__icontains=q) | Q(user__full_name__icontains=q))
        source = request.query_params.get("source")
        if source in ThesisAccess.Source.values:
            qs = qs.filter(source=source)
        active = request.query_params.get("active")
        if active in ("true", "false"):
            qs = qs.filter(active=active == "true")
        pager = AdminPagination()
        page = pager.paginate_queryset(qs, request, view=self)
        return pager.get_paginated_response([access_out(r) for r in page])

    @extend_schema(request=GrantSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        data = GrantSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = User.objects.filter(pk=data.validated_data["user_id"]).first()
        if user is None:
            raise serializers.ValidationError({"user_id": "No account with this id."})
        row = access.grant(user, actor=request.user, reason=data.validated_data["reason"], request=request)
        return Response(access_out(row), status=status.HTTP_201_CREATED)


class AdminAccessUserView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, user_id):
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            raise Http404
        row = ThesisAccess.objects.select_related("user", "granted_by", "revoked_by").filter(user=user).first()
        return Response({"has_access": access.has_access(user), "access": access_out(row)})


class AdminAccessRevokeView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(request=ReasonSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, user_id):
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            raise Http404
        row = access.revoke(user, actor=request.user, reason=data.validated_data["reason"], request=request)
        if row is None:
            raise Http404
        return Response(access_out(row))
