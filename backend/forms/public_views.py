"""Public form API: what respondents use, with or without a SORES account.

GET  public/forms/{slug}                    the form, or why it cannot be answered (state)
POST public/forms/{slug}/responses          submit (JSON, or multipart when there are files)
GET  public/forms/{slug}/responses/{token}  a response to edit ("allow editing" on)
PUT  public/forms/{slug}/responses/{token}  save the edit
GET  public/forms/{slug}/banner | logo      theme images

Everything a form's settings promise is enforced here: closed forms, sign-in, one response per
person, required answers, validation, file checks and the response quota.

"Limit to 1 response" without sign-in relies on a random token the browser keeps
(X-Respondent-Token). Clearing site data or using another browser gets around it; the builder
says so and suggests "Require sign-in" for a strict limit.
"""

import hashlib
import json
import re
import secrets

from django.db import transaction
from django.db.models import F
from django.http import FileResponse, Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import exceptions, serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.audit import log_action
from accounts.models import User
from accounts.security import SoresJWTAuthentication, ensure_not_in_maintenance
from notifications.services import notify
from notifications.whatsapp import notify_quota_reached

from .access import form_role, monthly_quota
from .answers import check_submission, section_order
from .files import IMAGE_EXT, display_name, extension
from .models import Form, FormResponse, FormResponseAnswer
from .results import form_public, theme_out
from .schema import full_settings
from .views import delete_files

TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,128}$")
WARN_AT = 0.8  # tell the owner when the form has used 80% of its quota


class OptionalJWTAuthentication(SoresJWTAuthentication):
    """Signed-in respondents are recognised; a missing, expired or ended session just means anonymous."""

    def authenticate(self, request):
        try:
            return super().authenticate(request)
        except exceptions.AuthenticationFailed:
            return None


def _sha(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _fingerprint(request, form):
    token = request.headers.get("X-Respondent-Token", "")
    return _sha(f"{form.id}:{token}") if TOKEN_RE.match(token) else ""


def _signed_in(request):
    return request.user if request.user and request.user.is_authenticated else None


class PublicBase(APIView):
    authentication_classes = [OptionalJWTAuthentication]
    permission_classes = [AllowAny]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        ensure_not_in_maintenance(_signed_in(request))

    def get_form(self, slug, *, lock=False):
        qs = Form.objects.select_related("owner")
        if lock:
            qs = qs.select_for_update()
        form = qs.filter(share_slug=slug).first()
        if form is None:
            raise Http404
        return form

    def gate(self, request, form, settings):
        """Why this person cannot answer right now, or None. 404 when the form must stay hidden."""
        role = form_role(request.user, form)
        if form.status == Form.Status.DRAFT or not settings["public_link"]:
            if role is None:
                raise Http404
            return "preview"
        if form.status == Form.Status.CLOSED:
            return "closed"
        if settings["require_sign_in"] and not _signed_in(request):
            return "sign_in"
        if settings["limit_one_response"] and not self.editing(request, form, settings) and self.already_responded(request, form, settings):
            return "responded"
        return None

    def editing(self, request, form, settings):
        """GET ?edit=<token>: the respondent opens their own response to change it."""
        token = request.query_params.get("edit", "")
        return (
            request.method == "GET"
            and settings["allow_edit"]
            and bool(TOKEN_RE.match(token))
            and form.responses.filter(edit_token_hash=_sha(token)).exists()
        )

    def already_responded(self, request, form, settings):
        user = _signed_in(request)
        if user is not None:
            if form.responses.filter(respondent_user=user).exists():
                return True
            if settings["require_sign_in"]:
                return False
        fp = _fingerprint(request, form)
        return bool(fp) and form.responses.filter(respondent_fingerprint=fp).exists()

    def read_body(self, request):
        """(answers, email, uploads) from a JSON or multipart body."""
        data = request.data
        answers = data.get("answers", {})
        if isinstance(answers, str):  # multipart sends the answers as one JSON field
            try:
                answers = json.loads(answers or "{}")
            except ValueError:
                raise serializers.ValidationError({"answers": "Could not read the answers."})
        uploads = {}
        for key in request.FILES:
            if key.startswith("file:"):
                uploads[key[5:]] = request.FILES.getlist(key)
        email = data.get("email", "")
        return answers, email if isinstance(email, str) else "", uploads

    def respondent_email(self, request, settings, email):
        mode = settings["collect_emails"]
        if mode == "verified":
            return _signed_in(request).email
        if mode == "input":
            email = email.strip()
            try:
                serializers.EmailField().run_validation(email)
            except serializers.ValidationError:
                raise serializers.ValidationError({"email": "Enter a valid email address."})
            return email.lower()
        return ""


CLIENT_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
ISO_TIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?$")


def _client_fields(request):
    """(client_id, captured_at) a queued offline submission sends; ("", "") when absent or malformed."""
    cid = request.data.get("client_id", "")
    when = request.data.get("captured_at", "")
    cid = cid.lower() if isinstance(cid, str) and CLIENT_ID.match(cid.lower()) else ""
    when = when if isinstance(when, str) and len(when) <= 40 and ISO_TIME.match(when) else ""
    return cid, when


def _screening_fields(request):
    """
    The respondent page's consent gate: {"consent": "yes", "background": "yes" | "no"}. Only the
    values "yes" and "no" are kept; older pages and responses queued offline before the gate send
    nothing, which stays {}.
    """
    out = {}
    for key in ("consent", "background"):
        value = request.data.get(key, "")
        if value in ("yes", "no"):
            out[key] = value
    return out


def _save_answers(resp, values, files):
    FormResponseAnswer.objects.bulk_create(
        [FormResponseAnswer(response=resp, question=q, value_json=v) for q, v in values.items()]
    )
    for q, (_kept, new_files) in files.items():
        for f in new_files:
            a = FormResponseAnswer(response=resp, question=q, value_json={"name": display_name(f.name), "size": f.size})
            a.file.save(f.name, f, save=False)
            a.save()


class PublicFormView(PublicBase):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, slug):
        form = self.get_form(slug)
        settings = full_settings(form.settings_json)
        # The builder's "Preview" (?preview=1) shows the form to its owner and collaborators
        # whatever its state; nothing can be submitted from a preview. The Super Admin may
        # preview any form (Admin → Forms → View form); that view is recorded in the activity log.
        admin_view = getattr(request.user, "role", None) == "super_admin" and not form_role(request.user, form)
        if request.query_params.get("preview") == "1" and (form_role(request.user, form) or admin_view):
            state = "preview"
            if admin_view:
                log_action(request.user, "form.viewed_by_admin", form, request=request, title=form.title)
        else:
            state = self.gate(request, form, settings)
        base = {"title": form.title, "theme": theme_out(form, settings)}
        if state == "closed":
            return Response({"state": "closed", **base, "closed_message": settings["closed_message"]})
        if state == "sign_in":
            return Response({"state": "sign_in", **base})
        if state == "responded":
            return Response({"state": "responded", **base, "allow_edit": settings["allow_edit"]})
        user = _signed_in(request)
        return Response(
            {
                "state": "open",
                **form_public(form, settings, preview=state == "preview"),
                "signed_in_email": user.email if user else None,
            }
        )


class PublicViewCountView(PublicBase):
    """POST: the public link was opened (the page sends this once per browser session, never for previews).
    Counted only while the form is open to answers; owners and collaborators opening their own form are not counted."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "form_view"

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, slug):
        form = self.get_form(slug)
        if form_role(request.user, form) is None and self.gate(request, form, full_settings(form.settings_json)) is None:
            Form.objects.filter(pk=form.pk).update(views_count=F("views_count") + 1)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PublicSubmitView(PublicBase):
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "form_submit"

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def post(self, request, slug):
        answers, email, uploads = self.read_body(request)
        with transaction.atomic():
            # Lock the form row: submissions to one form run one at a time, so the one-response
            # check and the quota count cannot be raced.
            form = self.get_form(slug, lock=True)
            settings = full_settings(form.settings_json)
            # Offline sync: a response sent again after a dropped connection is recognised by the
            # browser's own id and not saved twice (also when the form closed in the meantime).
            client_id, captured_at = _client_fields(request)
            if client_id:
                saved = form.responses.filter(metadata_json__client_id=client_id).first()
                if saved:
                    return Response({"id": str(saved.id), "confirmation_message": settings["confirmation_message"], "duplicate": True})
            state = self.gate(request, form, settings)
            if state == "preview":
                return Response({"detail": "This form is not published yet.", "code": "preview"}, status=status.HTTP_409_CONFLICT)
            if state == "closed":
                return Response({"detail": settings["closed_message"] or "This form is no longer accepting responses.", "code": "closed"}, status=status.HTTP_409_CONFLICT)
            if state == "sign_in":
                return Response({"detail": "Sign in to answer this form.", "code": "sign_in"}, status=status.HTTP_401_UNAUTHORIZED)
            if state == "responded":
                return Response({"detail": "You have already answered this form.", "code": "responded"}, status=status.HTTP_409_CONFLICT)
            if settings["limit_one_response"] and not _signed_in(request) and not _fingerprint(request, form):
                raise serializers.ValidationError({"detail": "Your browser did not send a respondent token. Reload the page and try again."})

            screening = _screening_fields(request)
            if screening.get("consent") == "no":
                raise serializers.ValidationError({"consent": "You did not agree to take part, so no answers are saved."})
            respondent_email = self.respondent_email(request, settings, email)
            values, files, errors = check_submission(section_order(form), answers, uploads)
            if errors:
                raise serializers.ValidationError({"answers": errors})

            # The owner's monthly limit is shared by all their forms: lock the owner row so two
            # forms of the same person cannot both take the last free place.
            User.objects.select_for_update().filter(pk=form.owner_id).first()
            quota, valid = monthly_quota(form.owner)
            held = quota is not None and valid >= quota
            edit_token = secrets.token_urlsafe(24) if settings["allow_edit"] else ""
            resp = FormResponse.objects.create(
                form=form,
                respondent_email=respondent_email,
                respondent_user=_signed_in(request),
                respondent_fingerprint=_fingerprint(request, form),
                edit_token_hash=_sha(edit_token) if edit_token else "",
                status=FormResponse.Status.HELD if held else FormResponse.Status.VALID,
                metadata_json={
                    "user_agent": request.headers.get("User-Agent", "")[:200],
                    **({"client_id": client_id} if client_id else {}),
                    **({"captured_at": captured_at} if captured_at else {}),  # when it was filled offline
                    **screening,  # consent gate: agreed to take part, background in the topic
                },
            )
            _save_answers(resp, values, files)
            self.quota_notice(form, quota, valid + (0 if held else 1))

        out = {"id": str(resp.id), "confirmation_message": settings["confirmation_message"]}
        if edit_token:
            out["edit_token"] = edit_token
        return Response(out, status=status.HTTP_201_CREATED)

    def quota_notice(self, form, quota, valid_now):
        if not quota:
            return
        link = f"/forms/{form.id}?tab=responses"
        if valid_now == quota:
            notify(form.owner, "You reached this month's response limit",
                   f"{quota} responses collected this month across your forms. New responses are kept but held "
                   "until next month or until you upgrade your plan.", link=link)
            notify_quota_reached(form.owner, quota)  # WhatsApp, if configured; never blocks the response
        elif valid_now == max(1, int(quota * WARN_AT)):
            notify(form.owner, f"You have used {int(WARN_AT * 100)}% of this month's responses",
                   f"{valid_now} of {quota} responses collected this month across your forms.", link=link)


class PublicEditView(PublicBase):
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "form_submit"

    def _find(self, form, token):
        if not TOKEN_RE.match(token or ""):
            raise Http404
        resp = form.responses.filter(edit_token_hash=_sha(token)).first()
        if resp is None:
            raise Http404
        return resp

    def _editable(self, form, settings):
        if not settings["allow_edit"]:
            return Response({"detail": "Editing responses is turned off for this form.", "code": "no_edit"}, status=status.HTTP_403_FORBIDDEN)
        if form.status != Form.Status.PUBLISHED:
            return Response({"detail": settings["closed_message"] or "This form is no longer accepting responses.", "code": "closed"}, status=status.HTTP_409_CONFLICT)
        return None

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, slug, token):
        form = self.get_form(slug)
        settings = full_settings(form.settings_json)
        resp = self._find(form, token)
        refusal = self._editable(form, settings)
        if refusal:
            return refusal
        answers = {}
        for a in resp.answers.all():
            if a.file:
                answers.setdefault(str(a.question_id), []).append({"id": str(a.id), **(a.value_json or {})})
            else:
                answers[str(a.question_id)] = a.value_json
        return Response({"email": resp.respondent_email, "answers": answers, "submitted_at": resp.submitted_at})

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def put(self, request, slug, token):
        answers, email, uploads = self.read_body(request)
        with transaction.atomic():
            form = self.get_form(slug, lock=True)
            settings = full_settings(form.settings_json)
            resp = self._find(form, token)
            refusal = self._editable(form, settings)
            if refusal:
                return refusal
            if settings["require_sign_in"] and not _signed_in(request):
                return Response({"detail": "Sign in to answer this form.", "code": "sign_in"}, status=status.HTTP_401_UNAUTHORIZED)
            existing_files = {}
            for a in resp.answers.exclude(file="").select_related("question"):
                existing_files.setdefault(str(a.question_id), []).append(a)
            values, files, errors = check_submission(section_order(form), answers, uploads, existing_files)
            if errors:
                raise serializers.ValidationError({"answers": errors})
            if settings["collect_emails"] != "off":
                resp.respondent_email = self.respondent_email(request, settings, email)

            kept_ids = {a.id for kept, _new in files.values() for a in kept}
            dropped = resp.answers.exclude(file="").exclude(id__in=kept_ids)
            delete_files(list(dropped.values_list("file", flat=True)))
            dropped.delete()
            resp.answers.filter(file="").delete()
            _save_answers(resp, values, files)
            resp.save(update_fields=["respondent_email", "updated_at"])
        return Response({"id": str(resp.id), "confirmation_message": settings["confirmation_message"]})


class PublicThemeImageView(APIView):
    """Header banner / logo. The share slug is unguessable; images only, never served as HTML."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(responses={(200, "image/*"): OpenApiTypes.BINARY})
    def get(self, request, slug, kind):
        form = Form.objects.filter(share_slug=slug).first()
        field = getattr(form, kind, None) if form else None
        ext = extension(field.name) if field else ""
        if not field or ext not in IMAGE_EXT:
            raise Http404
        try:
            handle = field.open("rb")
        except FileNotFoundError:
            raise Http404
        res = FileResponse(handle, content_type=IMAGE_EXT[ext])
        res["X-Content-Type-Options"] = "nosniff"
        res["Cache-Control"] = "public, max-age=86400"
        res["Content-Security-Policy"] = "default-src 'none'"
        return res
