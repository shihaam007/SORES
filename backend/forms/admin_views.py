"""
Super Admin → Forms: every form on SORES, how close it is to its plan limits, and what is wrong with it.

GET    admin/forms?search=&status=&health=&page=&page_size=   liis + soo koobid
GET    admin/forms/{id}                                       faahfaahin
POST   admin/forms/{id}/close        {reason}                 jooji jawaabaha (owner-ka waa la ogeysiiyaa)
POST   admin/forms/{id}/reopen                                dib u fur
POST   admin/forms/{id}/release-held                          sii daa jawaabaha la hayo inta xadku oggol yahay
GET    admin/forms/{id}/export.csv                            jawaabaha oo CSV ah
DELETE admin/forms/{id}              {reason}                 tirtir (owner-ka waa la ogeysiiyaa)

"health" (cilladaha): limit_reached · near_limit · held · no_questions · owner_inactive · over_form_limit
"""

from datetime import timedelta

from django.db import transaction
from django.db.models import Count, IntegerField, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce, TruncDate
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import log_action
from accounts.models import User
from accounts.permissions import IsSuperAdmin
from accounts.serializers import ReasonSerializer
from billing.models import Subscription
from notifications.services import notify

from .access import monthly_limit, release_held
from .models import Form, FormQuestion, FormResponse, FormResponseAnswer
from .results import export_csv
from .schema import full_settings
from .views import delete_files

NEAR = 0.8  # "near_limit" from 80% of the response quota
HEALTH = ("limit_reached", "near_limit", "held", "no_questions", "owner_inactive", "over_form_limit", "issues", "ok")
STATUSES = [s for s, _ in Form.Status.choices]
V, H = FormResponse.Status.VALID, FormResponse.Status.HELD


def _iso(dt):
    return dt.isoformat() if dt else None


def _count(model, **flt):
    return Coalesce(
        Subquery(
            model.objects.filter(form=OuterRef("pk"), **flt).order_by().values("form").annotate(n=Count("pk")).values("n"),
            output_field=IntegerField(),
        ),
        0,
    )


def annotated(qs):
    return qs.select_related("owner").annotate(
        n_questions=_count(FormQuestion),
        n_valid=_count(FormResponse, status=V),
        n_held=_count(FormResponse, status=H),
        last_response=Subquery(
            FormResponse.objects.filter(form=OuterRef("pk")).order_by("-submitted_at").values("submitted_at")[:1]
        ),
    )


def owner_limits(owner_ids):
    """{owner_id: {"plan", "plan_status", "quota", "month_used", "max_forms", "owned"}}.

    Same rules as forms.access / billing.entitlements: `quota` is the owner's monthly response limit
    (shared by all their forms) and `month_used` the valid responses they collected this month.
    """
    from billing import entitlements

    subs = {}
    for sub in (
        Subscription.objects.filter(user_id__in=owner_ids).exclude(status=Subscription.Status.CANCELLED)
        .select_related("plan").order_by("-created_at")
    ):
        subs.setdefault(sub.user_id, sub)
    owned = dict(Form.objects.filter(owner_id__in=owner_ids).values_list("owner_id").annotate(n=Count("pk")))
    month = dict(
        FormResponse.objects.filter(form__owner_id__in=owner_ids, status=V,
                                    submitted_at__gte=entitlements.month_start())
        .values_list("form__owner_id").annotate(n=Count("pk"))
    )
    owners = {u.pk: u for u in User.objects.filter(pk__in=owner_ids)}
    out = {}
    for oid in owner_ids:
        sub = subs.get(oid)
        ent = entitlements.for_user(owners[oid]) if oid in owners else None
        out[oid] = {
            "plan": ent.plan_name if ent else (sub.plan.name if sub else None),
            "plan_status": sub.status if sub else None,
            "quota": monthly_limit(owners[oid]) if ent else None,  # includes a per-person override
            "month_used": month.get(oid, 0),
            "max_forms": ent.limit("max_forms") if ent else None,
            "owned": owned.get(oid, 0),
        }
    return out


def issues_of(form, lim):
    found = []
    quota, used = lim["quota"], lim.get("month_used", 0)
    if quota is not None and used >= quota:
        found.append("limit_reached")
    elif quota is not None and used >= quota * NEAR:
        found.append("near_limit")
    if form.n_held:
        found.append("held")
    if form.status == Form.Status.PUBLISHED and form.n_questions == 0:
        found.append("no_questions")
    if form.status == Form.Status.PUBLISHED and form.owner.status != User.Status.ACTIVE:
        found.append("owner_inactive")
    if lim["max_forms"] is not None and lim["owned"] > lim["max_forms"]:
        found.append("over_form_limit")
    return found


def row(form, lim):
    o = form.owner
    return {
        "id": str(form.id),
        "title": form.title,
        "status": form.status,
        "share_slug": form.share_slug,
        "owner": {
            "id": str(o.id), "name": o.full_name, "email": o.email, "status": o.status,
            "segment": "industry" if o.signup_type == User.SignupType.INDUSTRY else "academic",
        },
        "plan": lim["plan"],
        "questions": form.n_questions,
        "responses": form.n_valid,
        "held": form.n_held,
        "quota": lim["quota"],
        "month_used": lim.get("month_used", 0),
        "owner_forms": lim["owned"],
        "max_forms": lim["max_forms"],
        "issues": issues_of(form, lim),
        "last_response_at": _iso(form.last_response),
        "published_at": _iso(form.published_at),
        "created_at": _iso(form.created_at),
        "updated_at": _iso(form.updated_at),
    }


def _matches(r, health):
    if not health:
        return True
    if health == "issues":
        return bool(r["issues"])
    if health == "ok":
        return not r["issues"]
    return health in r["issues"]


class AdminFormListView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        q = request.query_params
        status_, health, search = q.get("status", ""), q.get("health", ""), q.get("search", "").strip()
        if status_ and status_ not in STATUSES:
            raise ValidationError({"status": f"Use one of: {', '.join(STATUSES)}."})
        if health and health not in HEALTH:
            raise ValidationError({"health": f"Use one of: {', '.join(HEALTH)}."})
        try:
            page = max(1, int(q.get("page", 1)))
            size = min(100, max(1, int(q.get("page_size", 20))))
        except ValueError:
            raise ValidationError({"page": "Must be a number."})

        forms = annotated(Form.objects.all())
        if search:
            forms = forms.filter(Q(title__icontains=search) | Q(owner__email__icontains=search) | Q(owner__full_name__icontains=search))
        if status_:
            forms = forms.filter(status=status_)
        forms = list(forms.order_by("-updated_at"))
        limits = owner_limits({f.owner_id for f in forms})
        rows = [row(f, limits[f.owner_id]) for f in forms]

        summary = {
            "forms": len(rows),
            "published": sum(r["status"] == "published" for r in rows),
            "draft": sum(r["status"] == "draft" for r in rows),
            "closed": sum(r["status"] == "closed" for r in rows),
            "responses": sum(r["responses"] for r in rows),
            "held": sum(r["held"] for r in rows),
            "limit_reached": sum("limit_reached" in r["issues"] for r in rows),
            "near_limit": sum("near_limit" in r["issues"] for r in rows),
            "with_issues": sum(bool(r["issues"]) for r in rows),
            "owners": len(limits),
        }
        rows = [r for r in rows if _matches(r, health)]
        start = (page - 1) * size
        return Response({"count": len(rows), "results": rows[start:start + size], "summary": summary})


class _FormAction(APIView):
    permission_classes = [IsSuperAdmin]

    def form(self, pk):
        return get_object_or_404(Form.objects.select_related("owner"), pk=pk)

    def out(self, form):
        f = annotated(Form.objects.filter(pk=form.pk)).get()
        return row(f, owner_limits({f.owner_id})[f.owner_id])

    def reason(self, request):
        body = ReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return body.validated_data["reason"]


class AdminFormDetailView(_FormAction):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        form = self.form(pk)
        data = self.out(form)
        settings = full_settings(form.settings_json)
        since = timezone.now() - timedelta(days=13)
        per_day = dict(
            form.responses.filter(submitted_at__date__gte=since.date())
            .annotate(day=TruncDate("submitted_at")).values_list("day").annotate(n=Count("pk"))
        )
        days = [(since + timedelta(days=i)).date() for i in range(14)]
        questions = FormQuestion.objects.filter(form=form).select_related("section").order_by("section__order_index", "order_index")
        data.update({
            "description": form.description,
            "share_slug": form.share_slug,
            "settings": {
                "collect_emails": settings.get("collect_emails"),
                "limit_one_response": settings.get("limit_one_response"),
                "require_sign_in": settings.get("require_sign_in"),
                "public_link": settings.get("public_link"),
            },
            "sections": form.sections.count(),
            "collaborators": [
                {"name": c.user.full_name, "email": c.user.email, "role": c.role}
                for c in form.collaborators.select_related("user")
            ],
            "question_list": [{"label": qn.label, "type": qn.type, "required": qn.required} for qn in questions[:100]],
            "responses_by_day": [{"date": d.isoformat(), "count": per_day.get(d, 0)} for d in days],
            "files": FormResponseAnswer.objects.filter(response__form=form).exclude(file="").count(),
        })
        return Response(data)

    @extend_schema(request=ReasonSerializer, responses=None)
    def delete(self, request, pk):
        form = self.form(pk)
        reason = self.reason(request)
        names = [form.banner.name, form.logo.name]
        names += list(FormResponseAnswer.objects.filter(response__form=form).exclude(file="").values_list("file", flat=True))
        owner, title = form.owner, form.title
        with transaction.atomic():
            log_action(request.user, "form.deleted_by_admin", form, request=request, title=title,
                       owner=owner.email, reason=reason)
            form.delete()
            delete_files(names)
        notify(owner, f"Your form “{title}” was removed", reason, link="/forms")
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminFormCloseView(_FormAction):
    @extend_schema(request=ReasonSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        form = self.form(pk)
        if form.status != Form.Status.PUBLISHED:
            raise ValidationError({"detail": "Only a form that is accepting responses can be closed."})
        reason = self.reason(request)
        form.status = Form.Status.CLOSED
        form.save(update_fields=["status", "updated_at"])
        log_action(request.user, "form.closed_by_admin", form, request=request, title=form.title, reason=reason)
        notify(form.owner, f"Your form “{form.title}” was closed", reason, link=f"/forms/{form.id}")
        return Response(self.out(form))


class AdminFormReopenView(_FormAction):
    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        form = self.form(pk)
        if form.status != Form.Status.CLOSED:
            raise ValidationError({"detail": "Only a closed form can be reopened."})
        form.status = Form.Status.PUBLISHED
        form.published_at = form.published_at or timezone.now()
        form.save(update_fields=["status", "published_at", "updated_at"])
        log_action(request.user, "form.reopened_by_admin", form, request=request, title=form.title)
        notify(form.owner, f"Your form “{form.title}” is accepting responses again", "", link=f"/forms/{form.id}")
        return Response(self.out(form))


class AdminFormReleaseHeldView(_FormAction):
    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        form = self.form(pk)
        before = form.responses.filter(status=H).count()
        release_held(form)
        released = before - form.responses.filter(status=H).count()
        if released:
            log_action(request.user, "form.held_released", form, request=request, title=form.title, count=released)
        return Response({"released": released, "form": self.out(form)})


class AdminFormExportView(_FormAction):
    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.STR})
    def get(self, request, pk):
        form = self.form(pk)
        log_action(request.user, "form.exported_by_admin", form, request=request, title=form.title)
        res = HttpResponse(export_csv(form), content_type="text/csv; charset=utf-8")
        res["Content-Disposition"] = f'attachment; filename="form-{form.id}-responses.csv"'
        res["X-Content-Type-Options"] = "nosniff"
        return res
