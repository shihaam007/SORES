"""
Super Admin controls for the AI Thesis Agent (spec FR-004, FR-006).

GET  admin/thesis/access?q=&source=&active=     who has (or had) access, how and when
POST admin/thesis/access {user_id, reason?}     grant, whatever they paid
GET  admin/thesis/access/<user_id>              one person's access (the admin user page card)
POST admin/thesis/access/<user_id>/revoke {reason?}
GET  admin/thesis/usage?days=30                 AI steps, tokens and estimated cost, per user and per thesis
"""

from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Count, Q, Sum
from django.utils import timezone
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.pagination import AdminPagination
from accounts.permissions import IsSuperAdmin

from . import access
from .models import GenerationJob, ThesisAccess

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


# ------------------------------------------------------------------ usage and cost (T083)
TOP = 25


def _cost(provider, tin, tout):
    """Estimated USD from settings.THESIS_COST (per million tokens); None when the price is not set."""
    pin, pout = settings.THESIS_COST.get(provider, (0, 0))
    if not (pin or pout):
        return None
    return round(((tin or 0) * pin + (tout or 0) * pout) / 1_000_000, 4)


def _rollup(rows, key):
    """Rows grouped by (key, provider) -> one row per key with tokens summed and cost per provider added up."""
    out = {}
    for r in rows:
        item = out.setdefault(r[key], {"jobs": 0, "failed": 0, "input_tokens": 0, "output_tokens": 0, "cost": None,
                                       "priced": True})
        item["jobs"] += r["jobs"]
        item["failed"] += r["failed"]
        item["input_tokens"] += r["tin"] or 0
        item["output_tokens"] += r["tout"] or 0
        if r["provider"] in ("", "none"):
            continue
        cost = _cost(r["provider"], r["tin"], r["tout"])
        if cost is None:
            item["priced"] = False
        else:
            item["cost"] = round((item["cost"] or 0) + cost, 4)
    return out


class AdminUsageView(APIView):
    """What the Thesis Agent has used: AI steps, tokens and estimated cost, over the last `days` days."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        try:
            days = max(1, min(365, int(request.query_params.get("days", 30))))
        except ValueError:
            days = 30
        since = timezone.now() - timedelta(days=days)
        jobs = GenerationJob.objects.filter(created_at__gte=since)
        agg = dict(jobs=Count("id"), failed=Count("id", filter=Q(status=GenerationJob.Status.FAILED)),
                   tin=Sum("input_tokens"), tout=Sum("output_tokens"))

        providers = _rollup([{**r, "all": "all"} for r in jobs.values("provider").annotate(**agg)], "provider")
        total = _rollup([{**r, "all": "all"} for r in jobs.values("provider").annotate(**agg)], "all").get("all") or {
            "jobs": 0, "failed": 0, "input_tokens": 0, "output_tokens": 0, "cost": None, "priced": True}
        kinds = _rollup(list(jobs.values("kind", "provider").annotate(**agg)), "kind")

        users = _rollup(list(jobs.values("thesis__owner", "provider").annotate(**agg)), "thesis__owner")
        people = {u.pk: u for u in User.objects.filter(pk__in=list(users))}
        user_rows = sorted(users.items(), key=lambda kv: -(kv[1]["input_tokens"] + kv[1]["output_tokens"]))[:TOP]

        theses = _rollup(list(jobs.values("thesis", "provider").annotate(**agg)), "thesis")
        from .models import Thesis

        found = {t.pk: t for t in Thesis.objects.filter(pk__in=list(theses)).select_related("owner")}
        thesis_rows = sorted(theses.items(), key=lambda kv: -(kv[1]["input_tokens"] + kv[1]["output_tokens"]))[:TOP]

        return Response({
            "days": days,
            "priced": any(a or b for a, b in settings.THESIS_COST.values()),
            "prices": {k: {"input": v[0], "output": v[1]} for k, v in settings.THESIS_COST.items()},
            "models": {"writer": settings.THESIS_OPENAI_MODEL, "researcher": settings.THESIS_GEMINI_MODEL},
            "total": total,
            "providers": [{"provider": k or "none", **v} for k, v in providers.items()],
            "kinds": [{"kind": k, **v} for k, v in sorted(kinds.items())],
            "users": [{"user": _person(people.get(k)), "theses": Thesis.objects.filter(owner_id=k).count(), **v}
                      for k, v in user_rows],
            "theses": [{"id": str(k), "title": found[k].title if k in found else "", "stage": found[k].stage if k in found else "",
                        "owner": _person(found[k].owner) if k in found else None,
                        "tokens_used": found[k].tokens_used if k in found else 0, **v} for k, v in thesis_rows],
        })
