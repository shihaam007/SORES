"""Form builder, settings, sharing and results API for signed-in users (see access.py for roles)."""

import json
import logging
import uuid

from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse, Http404, HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import log_action
from accounts.models import User
from accounts.pagination import AdminPagination

from billing import entitlements

from .access import accessible_forms, get_form_for, max_forms, monthly_quota, release_held, response_quota
from . import header_image
from .files import CONTENT_TYPES, check_theme_image, extension
from .models import Form, FormCollaborator, FormQuestion, FormResponse, FormResponseAnswer, FormSection, new_share_slug
from .importer import parse_upload
from .results import export_csv, export_spss, export_xlsx, form_out, response_out, summary
from .schema import clean_document, clean_settings, full_settings

T = FormQuestion.Type
log = logging.getLogger(__name__)


def _new_choice(n):
    return {"id": uuid.uuid4().hex[:12], "label": f"Option {n}"}


def delete_files(names):
    """Remove stored files once the database change is committed."""
    from django.core.files.storage import default_storage

    def run():
        for name in names:
            if name:
                default_storage.delete(name)

    transaction.on_commit(run)


class FormListCreateView(APIView):
    """GET: forms I own or that were shared with me (?search=, ?status=). POST: a new form."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        qs = accessible_forms(request.user).select_related("owner")
        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(Q(title__icontains=search) | Q(description__icontains=search))
        st = request.query_params.get("status", "").strip()
        if st in Form.Status.values:
            qs = qs.filter(status=st)
        qs = qs.annotate(
            n_valid=Count("responses", filter=Q(responses__status=FormResponse.Status.VALID), distinct=True),
            n_held=Count("responses", filter=Q(responses__status=FormResponse.Status.HELD), distinct=True),
            n_questions=Count("questions", distinct=True),
        )
        roles = dict(FormCollaborator.objects.filter(user=request.user).values_list("form_id", "role"))
        quotas = {}
        results = []
        for f in qs:
            if f.owner_id not in quotas:
                quotas[f.owner_id] = response_quota(f)
            results.append(
                {
                    "id": str(f.id),
                    "title": f.title,
                    "description": f.description,
                    "status": f.status,
                    "share_slug": f.share_slug,
                    "role": "owner" if f.owner_id == request.user.id else roles.get(f.id, "viewer"),
                    "owner": {"id": str(f.owner_id), "full_name": f.owner.full_name},
                    "response_count": f.n_valid,
                    "held_count": f.n_held,
                    "question_count": f.n_questions,
                    "response_quota": quotas[f.owner_id],
                    "updated_at": f.updated_at,
                    "created_at": f.created_at,
                }
            )
        limit = max_forms(request.user)
        owned = Form.objects.filter(owner=request.user).count()
        month_limit, month_used = monthly_quota(request.user)
        return Response({"results": results, "limits": {
            "max_forms": limit, "owned": owned,
            # Valid responses this calendar month across all my forms, and my plan's monthly limit.
            "responses_per_month": month_limit, "responses_this_month": month_used,
        }})

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        limit = max_forms(request.user)
        if limit is not None and Form.objects.filter(owner=request.user).count() >= limit:
            return Response(
                {"detail": f"Your plan allows {limit} forms. Delete a form or upgrade your plan to create more.", "code": "form_limit"},
                status=status.HTTP_403_FORBIDDEN,
            )
        title = request.data.get("title") if isinstance(request.data, dict) else None
        title = (title or "").strip()[:200] or "Untitled form"
        with transaction.atomic():
            form = Form.objects.create(owner=request.user, title=title)
            section = FormSection.objects.create(form=form, order_index=0)
            FormQuestion.objects.create(
                form=form, section=section, type=T.MULTIPLE_CHOICE, label="", options_json={"choices": [_new_choice(1)]}
            )
        log_action(request.user, "form.created", form, request=request, title=form.title)
        return Response(form_out(form, "owner"), status=status.HTTP_201_CREATED)


class StatusField(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(max_length=5000, required=False, allow_blank=True)
    status = serializers.ChoiceField(choices=Form.Status.choices, required=False)
    settings = serializers.JSONField(required=False)

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        return value


ALLOWED_MOVES = {
    (Form.Status.DRAFT, Form.Status.PUBLISHED),
    (Form.Status.PUBLISHED, Form.Status.CLOSED),
    (Form.Status.CLOSED, Form.Status.PUBLISHED),
}


class FormDetailView(APIView):
    """GET (viewer) the whole form; PATCH (editor) title, description, status or settings; DELETE (owner)."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        form, role = get_form_for(request.user, pk)
        return Response(form_out(form, role))

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def patch(self, request, pk):
        form, role = get_form_for(request.user, pk, "editor")
        body = StatusField(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        fields = ["updated_at"]
        if "title" in data:
            form.title = data["title"]
            fields.append("title")
        if "description" in data:
            form.description = data["description"].strip()
            fields.append("description")
        if "settings" in data:
            form.settings_json = clean_settings(form.settings_json, data["settings"])
            fields.append("settings_json")
        new_status = data.get("status")
        if new_status and new_status != form.status:
            if (form.status, new_status) not in ALLOWED_MOVES:
                raise serializers.ValidationError({"status": "A published form can be closed or reopened, not made a draft again."})
            if new_status == Form.Status.PUBLISHED and not form.questions.exists():
                raise serializers.ValidationError({"status": "Add at least one question before publishing."})
            if form.status == Form.Status.DRAFT:
                form.published_at = timezone.now()
                fields.append("published_at")
            log_action(request.user, f"form.{'closed' if new_status == Form.Status.CLOSED else 'published'}", form, request=request)
            form.status = new_status
            fields.append("status")
        form.save(update_fields=fields)
        return Response(form_out(form, role))

    def delete(self, request, pk):
        form, _ = get_form_for(request.user, pk, "owner")
        names = [form.banner.name, form.logo.name]
        names += list(
            FormResponseAnswer.objects.filter(response__form=form).exclude(file="").values_list("file", flat=True)
        )
        with transaction.atomic():
            log_action(request.user, "form.deleted", form, request=request, title=form.title)
            form.delete()
            delete_files(names)
        return Response(status=status.HTTP_204_NO_CONTENT)


class FormContentView(APIView):
    """PUT (editor): save the builder document (sections + questions) in one go. Used by autosave.

    The body carries the `revision` it was based on; if someone else saved in between, the save is
    refused with 409 and the current revision so the builder can reload instead of overwriting.
    """

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def put(self, request, pk):
        form, role = get_form_for(request.user, pk, "editor")
        doc = clean_document(request.data)
        with transaction.atomic():
            form = Form.objects.select_for_update().get(pk=form.pk)
            if request.data.get("revision") != form.revision:
                return Response(
                    {"detail": "This form was changed somewhere else. Reload to see the latest version.", "code": "conflict", "revision": form.revision},
                    status=status.HTTP_409_CONFLICT,
                )
            section_ids = [s["id"] for s in doc["sections"]]
            question_ids = [q["id"] for s in doc["sections"] for q in s["questions"]]
            if (
                FormSection.objects.filter(id__in=section_ids).exclude(form=form).exists()
                or FormQuestion.objects.filter(id__in=question_ids).exclude(form=form).exists()
            ):
                raise serializers.ValidationError({"detail": "Some ids belong to another form."})

            existing_s = {str(s.id): s for s in FormSection.objects.filter(form=form)}
            existing_q = {str(q.id): q for q in FormQuestion.objects.filter(form=form)}
            for si, s in enumerate(doc["sections"]):
                section = existing_s.get(s["id"]) or FormSection(id=s["id"], form=form)
                section.title, section.description, section.go_to, section.order_index = s["title"], s["description"], s["go_to"], si
                section.save()
                for qi, q in enumerate(s["questions"]):
                    question = existing_q.get(q["id"]) or FormQuestion(id=q["id"], form=form)
                    question.section = section
                    question.type = q["type"]
                    question.label = q["label"]
                    question.help_text = q["help_text"]
                    question.required = q["required"]
                    question.options_json = q["options"]
                    question.validation_json = q["validation"]
                    question.logic_json = q["logic"]
                    question.order_index = qi
                    question.save()
            # Delete what the document no longer has, after moving questions (a removed section
            # would otherwise take questions that moved out of it along).
            removed = FormQuestion.objects.filter(form=form).exclude(id__in=question_ids)
            delete_files(list(FormResponseAnswer.objects.filter(question__in=removed).exclude(file="").values_list("file", flat=True)))
            removed.delete()
            FormSection.objects.filter(form=form).exclude(id__in=section_ids).delete()
            form.title = doc["title"]
            form.description = doc["description"]
            form.revision += 1
            form.save(update_fields=["title", "description", "revision", "updated_at"])
        return Response(form_out(form, role))


class FormLinkView(APIView):
    """POST (owner): a new share link; the old link stops working."""

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        form, role = get_form_for(request.user, pk, "owner")
        form.share_slug = new_share_slug()
        form.save(update_fields=["share_slug", "updated_at"])
        log_action(request.user, "form.link_regenerated", form, request=request)
        return Response(form_out(form, role))


class FormThemeImageView(APIView):
    """POST (editor) multipart `file`: set the header banner / logo. DELETE: remove it."""

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk, kind):
        form, role = get_form_for(request.user, pk, "editor")
        upload = request.FILES.get("file")
        if not upload:
            raise serializers.ValidationError({"file": "Choose an image."})
        check_theme_image(upload)
        field = getattr(form, kind)
        old = field.name
        field.save(upload.name, upload, save=False)
        fields = [kind, "updated_at"]
        if kind == "banner":  # an uploaded banner replaces a ready-made cover
            settings = full_settings(form.settings_json)
            if settings["theme"].get("cover"):
                form.settings_json = {**(form.settings_json or {}), "theme": {**settings["theme"], "cover": ""}}
                fields.append("settings_json")
        form.save(update_fields=fields)
        if old:
            delete_files([old])
        return Response(form_out(form, role))

    def delete(self, request, pk, kind):
        form, role = get_form_for(request.user, pk, "editor")
        field = getattr(form, kind)
        if field:
            delete_files([field.name])
            setattr(form, kind, "")
            form.save(update_fields=[kind, "updated_at"])
        return Response(form_out(form, role))


class BannerGenerateSerializer(serializers.Serializer):
    hint = serializers.CharField(required=False, allow_blank=True, max_length=300, default="")


class FormBannerGenerateView(APIView):
    """POST (editor) `{hint?}`: an AI header image from the form's title and description, saved as the banner.

    Only on request (the "Generate header image" button), never automatically.
    """

    @extend_schema(request=BannerGenerateSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        form, role = get_form_for(request.user, pk, "editor")
        ent = entitlements.for_user(request.user)
        if not ent.has("ai_assistant"):
            return Response({"code": "plan_feature", "detail": f"AI header images are not included in your "
                             f"{ent.plan_name} plan. Upgrade to Pro to use them."}, status=status.HTTP_403_FORBIDDEN)
        data = BannerGenerateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if not header_image.spend(request.user):
            header_image.give_back(request.user)
            return Response({"code": "image_limit", "detail": "You have made today's header images. Please try again tomorrow."},
                            status=status.HTTP_429_TOO_MANY_REQUESTS)
        try:
            image, ext = header_image.generate(form, data.validated_data["hint"])
        except header_image.ImageUnavailable as exc:
            header_image.give_back(request.user)
            log.warning("header image for form %s failed: %s", form.pk, exc)
            return Response({"code": "image_unavailable", "detail": "The header image could not be made right now. "
                             "Please try again later or upload an image."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        old = form.banner.name
        form.banner.save(f"ai-header.{ext}", ContentFile(image), save=False)
        fields = ["banner", "updated_at"]
        settings = full_settings(form.settings_json)
        if settings["theme"].get("cover"):  # like an upload, it replaces a ready-made cover
            form.settings_json = {**(form.settings_json or {}), "theme": {**settings["theme"], "cover": ""}}
            fields.append("settings_json")
        form.save(update_fields=fields)
        if old:
            delete_files([old])
        log_action(request.user, "form.banner_generated", form, request=request)
        return Response(form_out(form, role))


def _collaborator_out(c):
    return {"id": str(c.id), "role": c.role, "user": {"id": str(c.user_id), "full_name": c.user.full_name, "email": c.user.email}}


class CollaboratorBody(serializers.Serializer):
    email = serializers.EmailField(required=False)
    role = serializers.ChoiceField(choices=FormCollaborator.Role.choices, default=FormCollaborator.Role.VIEWER)


class CollaboratorListView(APIView):
    """GET (viewer): who has access. POST (owner) {email, role}: share with a SORES user."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        form, _ = get_form_for(request.user, pk)
        rows = form.collaborators.select_related("user")
        return Response({"results": [_collaborator_out(c) for c in rows]})

    @extend_schema(request=CollaboratorBody, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        form, _ = get_form_for(request.user, pk, "owner")
        body = CollaboratorBody(data=request.data)
        body.is_valid(raise_exception=True)
        email = body.validated_data.get("email", "").strip().lower()
        if not email:
            raise serializers.ValidationError({"email": "Enter an email address."})
        user = User.objects.filter(email__iexact=email).exclude(status=User.Status.DELETED).first()
        if user is None:
            raise serializers.ValidationError({"email": "No SORES account uses this email. Ask them to sign up first."})
        if user.id == form.owner_id:
            raise serializers.ValidationError({"email": "This is the form's owner."})
        if not form.collaborators.filter(user=user).exists():
            # Collaborators per form come from the owner's plan (billing/entitlements.py).
            entitlements.check_room(entitlements.for_user(form.owner), "max_collaborators",
                                    form.collaborators.count(), noun="collaborators per form")
        share, created = FormCollaborator.objects.update_or_create(form=form, user=user, defaults={"role": body.validated_data["role"]})
        log_action(request.user, "form.shared", form, request=request, email=user.email, role=share.role)
        return Response(_collaborator_out(share), status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class CollaboratorDetailView(APIView):
    """PATCH (owner) {role}. DELETE: the owner removes someone, or a collaborator leaves."""

    def _get(self, request, pk, cid):
        form, role = get_form_for(request.user, pk)
        share = form.collaborators.select_related("user").filter(pk=cid).first()
        if share is None:
            raise Http404
        return form, role, share

    @extend_schema(request=CollaboratorBody, responses=OpenApiTypes.OBJECT)
    def patch(self, request, pk, cid):
        form, _ = get_form_for(request.user, pk, "owner")
        share = form.collaborators.select_related("user").filter(pk=cid).first()
        if share is None:
            raise Http404
        body = CollaboratorBody(data=request.data)
        body.is_valid(raise_exception=True)
        share.role = body.validated_data["role"]
        share.save(update_fields=["role", "updated_at"])
        return Response(_collaborator_out(share))

    def delete(self, request, pk, cid):
        form, role, share = self._get(request, pk, cid)
        if role != "owner" and share.user_id != request.user.id:
            return Response({"detail": "Only the form's owner can do this."}, status=status.HTTP_403_FORBIDDEN)
        share.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SummaryView(APIView):
    """GET (viewer): response count, last 30 days, and per-question distributions."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        form, _ = get_form_for(request.user, pk)
        release_held(form)
        return Response(summary(form))


class ResponsePagination(AdminPagination):
    page_size = 50
    max_page_size = 200


class ResponseListView(APIView):
    """GET (viewer): valid responses, newest first (?page=, ?page_size=, ?order=oldest)."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        form, _ = get_form_for(request.user, pk)
        release_held(form)
        qs = form.responses.filter(status=FormResponse.Status.VALID).select_related("respondent_user").prefetch_related("answers")
        if request.query_params.get("order") == "oldest":
            qs = qs.order_by("submitted_at")
        paginator = ResponsePagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        return paginator.get_paginated_response([response_out(r) for r in page])


class ResponseDetailView(APIView):
    """GET (viewer) one response; DELETE (editor) it, with its files."""

    def _get(self, request, pk, rid, need="viewer"):
        form, _ = get_form_for(request.user, pk, need)
        resp = form.responses.filter(pk=rid, status=FormResponse.Status.VALID).select_related("respondent_user").first()
        if resp is None:
            raise Http404
        return form, resp

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk, rid):
        _, resp = self._get(request, pk, rid)
        return Response(response_out(resp))

    def delete(self, request, pk, rid):
        form, resp = self._get(request, pk, rid, "editor")
        names = list(resp.answers.exclude(file="").values_list("file", flat=True))
        with transaction.atomic():
            resp.delete()
            delete_files(names)
        log_action(request.user, "form.response_deleted", form, request=request, response=str(rid))
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResponseFileView(APIView):
    """GET (viewer): download a file a respondent uploaded. Always as an attachment, never inline."""

    @extend_schema(responses={(200, "application/octet-stream"): OpenApiTypes.BINARY})
    def get(self, request, pk, rid, aid):
        form, _ = get_form_for(request.user, pk)
        answer = FormResponseAnswer.objects.filter(
            pk=aid, response_id=rid, response__form=form, response__status=FormResponse.Status.VALID
        ).exclude(file="").first()
        if answer is None:
            raise Http404
        try:
            handle = answer.file.open("rb")
        except FileNotFoundError:
            raise Http404
        name = (answer.value_json or {}).get("name") or "file"
        res = FileResponse(handle, as_attachment=True, filename=name, content_type=CONTENT_TYPES.get(extension(name), "application/octet-stream"))
        res["X-Content-Type-Options"] = "nosniff"
        return res


class ExportView(APIView):
    """GET (viewer): all valid responses as a UTF-8 CSV file."""

    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.STR})
    def get(self, request, pk):
        form, _ = get_form_for(request.user, pk)
        # CSV export is a plan feature of the form's owner (their plan covers everyone they share with).
        entitlements.require_feature(entitlements.for_user(form.owner), "csv_export", what="CSV export")
        release_held(form)
        res = HttpResponse(export_csv(form), content_type="text/csv; charset=utf-8")
        res["Content-Disposition"] = f'attachment; filename="form-{form.id}-responses.csv"'
        res["X-Content-Type-Options"] = "nosniff"
        return res


class FormImportView(APIView):
    """POST (editor), multipart `file`: read a PDF / Excel / Word / CSV / TXT (or XLSForm) file and
    return draft questions for the builder to review. Nothing is saved (see importer.py)."""

    parser_classes = [MultiPartParser]

    @extend_schema(request={"multipart/form-data": OpenApiTypes.OBJECT}, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        get_form_for(request.user, pk, "editor")
        f = request.FILES.get("file")
        if f is None:
            raise serializers.ValidationError({"file": "Choose a file to import."})
        return Response(parse_upload(f))


class ExportSpssView(APIView):
    """GET (viewer): SPSS-ready coded CSV (kind=csv) or its JSON codebook (kind=codebook).

    Same plan feature as the CSV export. See results.export_spss for the coding."""

    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.STR, (200, "application/json"): OpenApiTypes.OBJECT})
    def get(self, request, pk, kind):
        form, _ = get_form_for(request.user, pk)
        entitlements.require_feature(entitlements.for_user(form.owner), "csv_export", what="CSV export")
        release_held(form)
        data, codebook = export_spss(form)
        if kind == "codebook":
            res = HttpResponse(json.dumps(codebook, ensure_ascii=False, indent=2), content_type="application/json; charset=utf-8")
            res["Content-Disposition"] = f'attachment; filename="form-{form.id}-codebook.json"'
        else:
            res = HttpResponse(data, content_type="text/csv; charset=utf-8")
            res["Content-Disposition"] = f'attachment; filename="form-{form.id}-spss.csv"'
        res["X-Content-Type-Options"] = "nosniff"
        return res


XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


class ExportXlsxView(APIView):
    """GET (viewer): all valid responses as an Excel workbook."""

    @extend_schema(responses={(200, XLSX_TYPE): OpenApiTypes.BINARY})
    def get(self, request, pk):
        form, _ = get_form_for(request.user, pk)
        entitlements.require_feature(entitlements.for_user(form.owner), "excel_export", what="Excel export")
        release_held(form)
        res = HttpResponse(export_xlsx(form), content_type=XLSX_TYPE)
        res["Content-Disposition"] = f'attachment; filename="form-{form.id}-responses.xlsx"'
        res["X-Content-Type-Options"] = "nosniff"
        return res
