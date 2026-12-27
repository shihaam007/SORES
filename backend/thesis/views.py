"""
AI Thesis Agent API for students (specs/002-ai-thesis-agent/contracts/api.md).

GET  thesis/access                       has_access, read_only, source, price (drives the sidebar lock)
GET  thesis/checkout                     price, methods, latest attempt
POST thesis/checkout/pay                 {method, phone?, reference?} -> redirect / awaiting_confirmation
GET  thesis/checkout/status/<uuid>       my payment and my access (asks the gateway while open)
GET  thesis/checkout/payments/<ref>      same, by our reference (the gateway's return page)

Workspace (US2), all behind access.HasThesisAccess and owner-only (404 for other people's theses):

GET/POST   thesis/theses                                 my theses / intake (starts the Chapter 1 job)
GET/PATCH/DELETE thesis/theses/<id>                      full state / settings, archive / delete
POST       thesis/theses/<id>/guideline                  university guideline (PDF or DOCX, 10 MB)
GET/POST   thesis/theses/<id>/decisions, DELETE .../<did>
GET/PUT    thesis/theses/<id>/chapters/<n>               draft + approved / manual edit {sections, base_version}
POST       thesis/theses/<id>/chapters/<n>/generate      {instruction?} -> 202 job (gate-checked)
POST       thesis/theses/<id>/chapters/<n>/sections/<key>/regenerate {instruction?} -> 202 job
POST       thesis/theses/<id>/chapters/<n>/approve       {version}
GET        thesis/jobs/<job_id>                          progress

Research (US3):
POST       thesis/theses/<id>/research                   {extra_keywords?} -> 202 job (after Chapter 1 approval)
GET/POST   thesis/theses/<id>/papers                     verified papers / add one by DOI (checked in registries)
PATCH      thesis/theses/<id>/papers/<pid>               {included}

Methodology, questionnaire and proposal (US4):
POST       thesis/theses/<id>/questionnaire              -> 202 job: a *draft* SORES form (after Chapter 3)
GET/POST   thesis/theses/<id>/documents                  built Word files / {kind: proposal|book} -> 202 job
GET        thesis/theses/<id>/documents/<doc_id>         the .docx (owner only, as an attachment)
GET        thesis/theses/<id>/print?kind=proposal|book   the assembled document for the print view (Save as PDF)
PATCH      thesis/theses/<id> {proposal_status}          "approved" moves the thesis on to the data step

Data and analysis (US5):
GET/POST   thesis/theses/<id>/datasets                   my datasets / upload CSV-XLSX or {from_form: true}
GET/DELETE thesis/theses/<id>/datasets/<did>             schema, problems, masked preview / remove (not once used)
PUT        thesis/theses/<id>/datasets/<did>/mapping     {columns: [{index, role, label}]} -> 202 analysis job
GET        thesis/theses/<id>/analysis                   computed tables, figures and tests
GET        thesis/theses/<id>/figures/<fid>.<svg|png>    a chart of the latest analysis
"""

import io
import uuid

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Max
from django.http import FileResponse, Http404, HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.exceptions import APIException
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from billing import checkout as billing_checkout
from forms import files as form_files

from . import access, checkout, jobs, stages
from .agents import integrity, outline, research, sources, writer
from .analysis import charts
from .analysis import data as data_io
from .documents import book
from .models import (Chapter, ChapterVersion, Dataset, Decision, GenerationJob, SourcePaper, Stage, Thesis,
                     ThesisDocument)
from .serializers import (ApproveSerializer, ChapterEditSerializer, DecisionSerializer, DocumentSerializer,
                          InstructionSerializer, MappingSerializer, PaperAddSerializer, PaperUpdateSerializer,
                          ResearchSerializer, ThesisSerializer, analysis_out, chapter_out, dataset_out, document_out,
                          paper_out, papers_summary, thesis_out, thesis_row, version_out)


class AccessView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(access.state(request.user))


class PaySerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=list(billing_checkout.METHODS))
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")


class CheckoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(checkout.summary(request.user))


class CheckoutPayView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=PaySerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        data = PaySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        return Response(checkout.pay(request.user, v["method"], phone=v["phone"], reference=v["reference"],
                                     request=request))


class CheckoutStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, payment_id):
        return Response(checkout.status_of(request.user, payment_id))


class CheckoutReferenceView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, reference):
        return Response(checkout.status_by_reference(request.user, reference))


# ------------------------------------------------------------------ workspace (US2)
class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"

    def __init__(self, code, detail, **extra):
        super().__init__({"detail": detail, "code": code, **extra})


class GenerateThrottle(ScopedRateThrottle):
    """AI steps only: reading the workspace is never throttled."""

    scope_attr = "throttle_scope"

    def allow_request(self, request, view):
        if request.method != "POST":
            return True
        return super().allow_request(request, view)


def _writable(thesis):
    if not stages.can_change(thesis):
        raise Conflict("thesis_not_active", "This thesis is archived or completed. Make it active to change it.")


def _max_active(user, exclude=None):
    qs = Thesis.objects.filter(owner=user, status=Thesis.Status.ACTIVE)
    if exclude is not None:
        qs = qs.exclude(pk=exclude.pk)
    if qs.count() >= settings.THESIS_MAX_ACTIVE:
        raise Conflict("thesis_max_active", f"You can work on {settings.THESIS_MAX_ACTIVE} theses at a time. "
                                            "Archive one to start another.", limit=settings.THESIS_MAX_ACTIVE)


def _chapter(thesis, n):
    if n not in stages.CHAPTER_STAGE:
        raise Http404
    ch = Chapter.objects.select_related("current_version", "approved_version").filter(thesis=thesis, number=n).first()
    if ch is None:
        stages.start(thesis)
        ch = Chapter.objects.select_related("current_version", "approved_version").get(thesis=thesis, number=n)
    return ch


def _no_running_job(thesis):
    running = jobs.open_job(thesis)
    if running is not None:
        raise jobs.JobRunning(running)


def _start_chapter_job(thesis, n, instruction=""):
    stages.check_can_write(thesis, n)
    chapter = _chapter(thesis, n)

    def mark(job):
        Chapter.objects.filter(pk=chapter.pk).update(status=Chapter.Status.GENERATING)

    return jobs.start(thesis, GenerationJob.Kind.CHAPTER, {"chapter": n, "instruction": instruction},
                      before_run=mark)


class ThesisView(APIView):
    permission_classes = [permissions.IsAuthenticated, access.HasThesisAccess]

    def thesis(self, request, pk):
        return access.get_thesis(request.user, pk)

    def read_only(self, request):
        return access.is_read_only(request.user)


class ThesisListView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response([thesis_row(t) for t in access.owned(request.user).order_by("-updated_at")])

    @extend_schema(request=ThesisSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        data = ThesisSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        _max_active(request.user)
        jobs.check_limits(Thesis(owner=request.user))  # 429 before anything is created
        thesis = data.save(owner=request.user, status=Thesis.Status.ACTIVE)
        stages.start(thesis)
        try:
            _start_chapter_job(thesis, 1)
        except (jobs.ThesisLimit, jobs.JobRunning):
            pass  # the thesis exists; the workspace offers "write Chapter 1" again
        thesis.refresh_from_db()
        return Response(thesis_out(thesis), status=status.HTTP_201_CREATED)


class ThesisDetailView(ThesisView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        return Response(thesis_out(self.thesis(request, pk), read_only=self.read_only(request)))

    @extend_schema(request=ThesisSerializer, responses=OpenApiTypes.OBJECT)
    def patch(self, request, pk):
        thesis = self.thesis(request, pk)
        data = ThesisSerializer(thesis, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        new_status = data.validated_data.get("status", thesis.status)
        if new_status == Thesis.Status.ACTIVE and thesis.status != Thesis.Status.ACTIVE:
            _max_active(request.user, exclude=thesis)
        elif set(data.validated_data) - {"status"} and new_status != Thesis.Status.ACTIVE:
            _writable(thesis)  # settings change only on an active thesis
        data.save()
        thesis.refresh_from_db()
        if thesis.proposal_status == Thesis.ProposalStatus.APPROVED:
            stages.advance(thesis, Stage.DATA)
        return Response(thesis_out(thesis))

    def delete(self, request, pk):
        thesis = self.thesis(request, pk)
        _no_running_job(thesis)
        if thesis.guideline_file:
            thesis.guideline_file.delete(save=False)
        for d in thesis.documents.all():
            d.file.delete(save=False)
        for d in thesis.datasets.all():
            if d.file:
                d.file.delete(save=False)
        thesis.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


GUIDELINE_EXT = (".pdf", ".docx")
GUIDELINE_MAX = 10 * 1024 * 1024
GUIDELINE_PAGES = 40
GUIDELINE_CHARS = 20000


def read_guideline(data, ext):
    """Plain text of a university guideline (first pages of a PDF, the paragraphs of a DOCX)."""
    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise serializers.ValidationError({"file": "This PDF is password-protected. Remove the password first."})
        text = "\n".join((reader.pages[i].extract_text() or "") for i in range(min(GUIDELINE_PAGES, len(reader.pages))))
    else:
        from forms import importer

        text = "\n".join(line for _, line in importer.docx_lines(data))
    lines = [" ".join(line.split()) for line in text.replace("\x00", "").splitlines()]
    return "\n".join(line for line in lines if line)[:GUIDELINE_CHARS]


class GuidelineView(ThesisView):
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        f = request.FILES.get("file")
        if f is None:
            raise serializers.ValidationError({"file": "Choose a PDF or Word (.docx) file."})
        ext = form_files.extension(f.name)
        if ext not in GUIDELINE_EXT:
            raise serializers.ValidationError({"file": "Upload the guideline as PDF or Word (.docx)."})
        if f.size == 0 or f.size > GUIDELINE_MAX:
            raise serializers.ValidationError({"file": "The file must be between 1 byte and 10 MB."})
        if not form_files.content_matches(f, ext):
            raise serializers.ValidationError({"file": "The file's contents do not match its type."})
        f.seek(0)
        data = f.read()
        try:
            text = read_guideline(data, ext)
        except serializers.ValidationError:
            raise
        except Exception:  # damaged files fail in many ways inside the parsers
            raise serializers.ValidationError({"file": "This file could not be read. Save it again and retry."})
        if len(text) < 40:
            raise serializers.ValidationError({"file": "No readable text was found in this file. If it is a scan, "
                                                       "paste the requirements into the text box instead."})
        if thesis.guideline_file:
            thesis.guideline_file.delete(save=False)
        thesis.guideline_file.save(f"{uuid.uuid4().hex}{ext}", ContentFile(data), save=False)
        thesis.guideline_text = text
        thesis.save(update_fields=["guideline_file", "guideline_text", "updated_at"])
        return Response(thesis_out(thesis))

    def delete(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        if thesis.guideline_file:
            thesis.guideline_file.delete(save=False)
        thesis.guideline_file, thesis.guideline_text = "", ""
        thesis.save(update_fields=["guideline_file", "guideline_text", "updated_at"])
        return Response(thesis_out(thesis))


class DecisionListView(ThesisView):
    @extend_schema(responses=DecisionSerializer(many=True))
    def get(self, request, pk):
        return Response(DecisionSerializer(self.thesis(request, pk).decisions.all(), many=True).data)

    @extend_schema(request=DecisionSerializer, responses=DecisionSerializer)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = DecisionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if thesis.decisions.count() >= 200:
            raise serializers.ValidationError({"text": "This thesis already has 200 decisions. Remove some first."})
        d = data.save(thesis=thesis, stage=thesis.stage, source=Decision.Source.STUDENT)
        return Response(DecisionSerializer(d).data, status=status.HTTP_201_CREATED)


class DecisionDetailView(ThesisView):
    def delete(self, request, pk, did):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        deleted, _ = thesis.decisions.filter(pk=did).delete()
        if not deleted:
            raise Http404
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChapterView(ThesisView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk, n):
        thesis = self.thesis(request, pk)
        return Response({**chapter_out(thesis, _chapter(thesis, n)), "read_only": self.read_only(request)})

    @extend_schema(request=ChapterEditSerializer, responses=OpenApiTypes.OBJECT)
    def put(self, request, pk, n):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = ChapterEditSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        allowed_keys = set(outline.keys(n)) if n in stages.CHAPTER_STAGE else set()
        unknown = [s["key"] for s in v["sections"] if s["key"] not in allowed_keys]
        if unknown:
            raise serializers.ValidationError({"sections": f"Unknown section: {unknown[0]}."})
        _no_running_job(thesis)
        allowed = {num for num, _ in writer.papers(thesis)}
        with transaction.atomic():
            chapter = Chapter.objects.select_for_update().get(pk=_chapter(thesis, n).pk)
            base = chapter.current_version
            if base is None:
                raise stages.StageLocked("write_first", f"Chapter {n} has no draft yet.")
            if base.number != v["base_version"]:
                raise Conflict("stale_version", "This chapter changed since you opened it. Reload to see the latest "
                                                "version, then make your edit again.", current=base.number)
            edits = {s["key"]: s["body_markdown"] for s in v["sections"]}
            sections, changed = [], False
            for s in base.sections:
                s = dict(s)
                if s.get("key") in edits:
                    body = writer.clean_citations(edits[s["key"]], allowed)
                    if body != s.get("body_markdown", "").strip():
                        s["body_markdown"], changed = body, True
                        cited = set(integrity.cited_numbers(body))
                        s["citations"] = sorted(cited & allowed)
                sections.append(s)
            if changed:
                version = ChapterVersion.objects.create(chapter=chapter, number=base.number + 1, sections=sections,
                                                        origin=ChapterVersion.Origin.EDIT, summary=base.summary)
                chapter.current_version, chapter.status = version, Chapter.Status.DRAFT
                chapter.save(update_fields=["current_version", "status", "updated_at"])
        thesis.refresh_from_db()
        return Response({**chapter_out(thesis, _chapter(thesis, n)), "read_only": False})


# ------------------------------------------------------------------ versions (US7)
def _version(chapter, v):
    version = ChapterVersion.objects.filter(chapter=chapter, number=v).first()
    if version is None:
        raise Http404
    return version


class ChapterVersionListView(ThesisView):
    """Every version of a chapter, newest first (no text: open one to compare it)."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk, n):
        thesis = self.thesis(request, pk)
        chapter = _chapter(thesis, n)
        out = []
        for version in chapter.versions.order_by("-number"):
            item = version_out(version, full=False)
            item["is_current"] = version.pk == chapter.current_version_id
            item["is_approved"] = version.pk == chapter.approved_version_id
            item["words"] = sum(len(str(sec.get("body_markdown", "")).split()) for sec in version.sections or [])
            out.append(item)
        return Response(out)


class ChapterVersionDetailView(ThesisView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk, n, v):
        thesis = self.thesis(request, pk)
        chapter = _chapter(thesis, n)
        version = _version(chapter, v)
        return Response({**version_out(version), "is_current": version.pk == chapter.current_version_id,
                         "is_approved": version.pk == chapter.approved_version_id})


class ChapterRestoreView(ThesisView):
    """An older version becomes a new draft (origin "restore"); the approved version stays as it is."""

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk, n, v):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        _no_running_job(thesis)
        with transaction.atomic():
            chapter = Chapter.objects.select_for_update().get(pk=_chapter(thesis, n).pk)
            source = _version(chapter, v)
            if source.pk == chapter.current_version_id:
                raise Conflict("already_current", f"Version {v} is already the current draft.")
            number = (chapter.versions.order_by("-number").values_list("number", flat=True).first() or 0) + 1
            version = ChapterVersion.objects.create(
                chapter=chapter, number=number, sections=source.sections, origin=ChapterVersion.Origin.RESTORE,
                instruction=f"Restored from version {source.number}", summary=source.summary)
            chapter.current_version, chapter.status = version, Chapter.Status.DRAFT
            chapter.save(update_fields=["current_version", "status", "updated_at"])
            Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.NOTE,
                                    source=Decision.Source.STUDENT,
                                    text=f"Chapter {n}: version {source.number} restored as version {number}.",
                                    code="restored", args={"chapter": n, "from": source.number, "to": number})
        thesis.refresh_from_db()
        return Response({**chapter_out(thesis, _chapter(thesis, n)), "read_only": False})


class ChapterGenerateView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(request=InstructionSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk, n):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = InstructionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if n not in stages.CHAPTER_STAGE:
            raise Http404
        job = _start_chapter_job(thesis, n, data.validated_data["instruction"])
        return Response({"job": jobs.out(job)}, status=status.HTTP_202_ACCEPTED)


class SectionRegenerateView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(request=InstructionSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk, n, key):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = InstructionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        chapter = _chapter(thesis, n)
        if outline.section(n, key) is None:
            raise Http404
        if chapter.current_version_id is None:
            raise stages.StageLocked("write_first", f"Write Chapter {n} first.")
        stages.check_can_write(thesis, n)

        def mark(job):
            Chapter.objects.filter(pk=chapter.pk).update(status=Chapter.Status.GENERATING)

        job = jobs.start(thesis, GenerationJob.Kind.SECTION,
                         {"chapter": n, "section": key, "instruction": data.validated_data["instruction"]},
                         before_run=mark)
        return Response({"job": jobs.out(job)}, status=status.HTTP_202_ACCEPTED)


class ChapterApproveView(ThesisView):
    @extend_schema(request=ApproveSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk, n):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = ApproveSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        chapter = _chapter(thesis, n)
        _no_running_job(thesis)
        if n > 1 and not stages.is_approved(thesis, n - 1):
            raise stages.StageLocked(f"approve_chapter_{n - 1}", f"Approve Chapter {n - 1} first.")
        version = chapter.versions.filter(number=data.validated_data["version"]).first()
        if version is None:
            raise serializers.ValidationError({"version": "This chapter has no such version."})
        stages.approve(thesis, chapter, version)
        Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.CHOICE,
                                source=Decision.Source.STUDENT,
                                text=f"Approved Chapter {n}, version {version.number}.",
                                code="approved", args={"chapter": n, "version": version.number})
        thesis.refresh_from_db()
        return Response({"thesis": thesis_out(thesis),
                         "chapter": {**chapter_out(thesis, _chapter(thesis, n)), "read_only": False}})


class JobView(APIView):
    permission_classes = [permissions.IsAuthenticated, access.HasThesisAccess]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, job_id):
        job = GenerationJob.objects.filter(pk=job_id, thesis__owner=request.user).first()
        if job is None:
            raise Http404
        jobs.expire_stale(GenerationJob.objects.filter(pk=job.pk))
        job.refresh_from_db()
        return Response(jobs.out(job))


# ------------------------------------------------------------------ research (US3)
class ResearchView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(request=ResearchSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = ResearchSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        stages.check_can_research(thesis)
        job = jobs.start(thesis, GenerationJob.Kind.RESEARCH,
                         {"extra_keywords": " ".join(data.validated_data["extra_keywords"].split())})
        return Response({"job": jobs.out(job)}, status=status.HTTP_202_ACCEPTED)


class PaperListView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        thesis = self.thesis(request, pk)
        last = thesis.jobs.filter(kind=GenerationJob.Kind.RESEARCH).first()
        return Response({"papers": [paper_out(p) for p in thesis.papers.all()], **papers_summary(thesis),
                         "job": jobs.out(jobs.open_job(thesis)), "last_job": jobs.out(last),
                         "can_research": stages.is_approved(thesis, 1), "stage": thesis.stage,
                         "read_only": self.read_only(request)})

    @extend_schema(request=PaperAddSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = PaperAddSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        stages.check_can_research(thesis)
        doi = sources.normalize_doi(data.validated_data["doi"])
        if not doi:
            raise serializers.ValidationError({"doi": "This is not a DOI. A DOI looks like 10.1234/abcd."})
        found = thesis.papers.filter(doi=doi).first()
        if found is not None:
            if not found.included:
                found.included = True
                found.save(update_fields=["included", "updated_at"])
            stages.papers_changed(thesis)
            return Response(paper_out(found))
        candidate = sources.resolve_doi(doi)
        if candidate is None or not candidate.get("title"):
            raise serializers.ValidationError({"doi": "No academic registry knows this DOI. Check it and try again.",
                                               "code": "doi_not_found"})
        candidate["doi"] = candidate.get("doi") or doi
        with transaction.atomic():
            Thesis.objects.select_for_update().filter(pk=thesis.pk).first()
            if thesis.papers.filter(source=candidate["source"], source_id=candidate["source_id"]).exists():
                paper = thesis.papers.get(source=candidate["source"], source_id=candidate["source_id"])
            else:
                number = (thesis.papers.aggregate(m=Max("number"))["m"] or 0) + 1
                paper = research.save(thesis, candidate, number, SourcePaper.AddedBy.STUDENT_DOI)
        Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.CHOICE,
                                text=f"Added paper [{paper.number}] by DOI {doi}.",
                                code="paper_doi", args={"number": paper.number, "doi": doi})
        stages.papers_changed(thesis)
        return Response(paper_out(paper), status=status.HTTP_201_CREATED)


class PaperDetailView(ThesisView):
    @extend_schema(request=PaperUpdateSerializer, responses=OpenApiTypes.OBJECT)
    def patch(self, request, pk, pid):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = PaperUpdateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        paper = thesis.papers.filter(pk=pid).first()
        if paper is None:
            raise Http404
        included = data.validated_data["included"]
        if paper.included != included:
            paper.included = included
            paper.save(update_fields=["included", "updated_at"])
            Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.CHOICE,
                                    text=f"{'Included' if included else 'Removed'} paper [{paper.number}]: "
                                         f"{paper.title}"[:1000],
                                    code="paper_included" if included else "paper_removed",
                                    args={"number": paper.number, "title": paper.title[:300]})
            stages.papers_changed(thesis)
        return Response(paper_out(paper))


# ------------------------------------------------------------------ questionnaire and documents (US4)
class QuestionnaireView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        stages.check_can_make_questionnaire(thesis)
        job = jobs.start(thesis, GenerationJob.Kind.QUESTIONNAIRE, {})
        return Response({"job": jobs.out(job)}, status=status.HTTP_202_ACCEPTED)


class DocumentListView(ThesisView):
    throttle_classes = [GenerateThrottle]
    throttle_scope = "thesis_generate"

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        return Response([document_out(d) for d in self.thesis(request, pk).documents.all()])

    @extend_schema(request=DocumentSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        data = DocumentSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        kind = data.validated_data["kind"]
        stages.check_can_build(thesis, kind)
        job = jobs.start(thesis, GenerationJob.Kind.DOCUMENT, {"kind": kind})
        return Response({"job": jobs.out(job)}, status=status.HTTP_202_ACCEPTED)


def _download_name(thesis, kind):
    words = "".join(c if c.isalnum() else " " for c in thesis.title).split()[:8]
    return f"{'-'.join(words) or 'thesis'}-{'proposal' if kind == 'proposal' else 'thesis'}.docx"


class DocumentDetailView(ThesisView):
    @extend_schema(responses={(200, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"):
                              OpenApiTypes.BINARY})
    def get(self, request, pk, doc_id):
        thesis = self.thesis(request, pk)  # owner only: anyone else gets 404
        item = ThesisDocument.objects.filter(thesis=thesis, pk=doc_id).first()
        if item is None or not item.file or not item.file.storage.exists(item.file.name):
            raise Http404
        response = FileResponse(item.file.open("rb"), as_attachment=True, filename=_download_name(thesis, item.kind),
                                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        return response


class PrintView(ThesisView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        thesis = self.thesis(request, pk)
        kind = request.query_params.get("kind", "proposal")
        if kind not in ("proposal", "book"):
            raise serializers.ValidationError({"kind": "Use proposal or book."})
        stages.check_can_build(thesis, kind)
        doc = book.assemble(thesis, kind)
        for ch in doc["chapters"]:
            for sec in ch["sections"]:
                sec.pop("markdown", None)
                for b in sec["blocks"]:
                    b.pop("chart", None)  # the page loads the chart from figures/<id>.svg
        return Response(doc)


# ------------------------------------------------------------------ data and analysis (US5)
MAX_DATASETS = 10


class DatasetListView(ThesisView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        return Response([dataset_out(d) for d in self.thesis(request, pk).datasets.all()])

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk):
        thesis = self.thesis(request, pk)
        _writable(thesis)
        stages.check_can_add_data(thesis)
        if thesis.datasets.count() >= MAX_DATASETS:
            raise serializers.ValidationError({"file": f"A thesis keeps at most {MAX_DATASETS} data files. Remove an "
                                                       "unused one first."})
        f = request.FILES.get("file")
        if f is not None:
            header, rows, raw, ext = data_io.read_upload(f)
            origin, name, stored, stored_ext = Dataset.Origin.UPLOAD, form_files.display_name(f.name)[:200], raw, ext
        elif str(request.data.get("from_form", "")).lower() in ("true", "1"):
            if thesis.form is None:
                raise Conflict("no_form", "This thesis has no linked questionnaire. Draft one first or upload a file.")
            header, rows = data_io.from_form(thesis.form)
            if not rows:
                raise Conflict("no_responses", "Your questionnaire has no responses yet.")
            origin, name, stored, stored_ext = Dataset.Origin.FORM, thesis.form.title[:200], data_io.to_csv(header, rows), ".csv"
        else:
            raise serializers.ValidationError({"file": "Choose a CSV or Excel file, or use your form's responses."})
        schema, problems = data_io.detect(header, rows, thesis.language)
        dataset = Dataset(thesis=thesis, origin=origin, name=name, rows=len(rows), columns=len(header), schema=schema,
                          problems=problems)
        dataset.file.save(f"{uuid.uuid4().hex}{stored_ext}", ContentFile(stored), save=False)
        dataset.save()
        return Response({**dataset_out(dataset), "preview": data_io.masked_preview(schema, rows)},
                        status=status.HTTP_201_CREATED)


class DatasetDetailView(ThesisView):
    def dataset(self, request, pk, did):
        thesis = self.thesis(request, pk)
        d = Dataset.objects.filter(thesis=thesis, pk=did).first()
        if d is None:
            raise Http404
        return thesis, d

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk, did):
        _, d = self.dataset(request, pk, did)
        try:
            _, rows = data_io.load(d)
        except serializers.ValidationError:
            rows = []
        return Response({**dataset_out(d), "preview": data_io.masked_preview(d.schema, rows)})

    def delete(self, request, pk, did):
        thesis, d = self.dataset(request, pk, did)
        _writable(thesis)
        if d.confirmed_at is not None:
            raise Conflict("dataset_in_use", "This data was analysed and Chapter 4 may use it, so it is kept.")
        if d.file:
            d.file.delete(save=False)
        d.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MappingView(DatasetDetailView):
    http_method_names = ["put", "options"]

    @extend_schema(request=MappingSerializer, responses=OpenApiTypes.OBJECT)
    def put(self, request, pk, did):
        thesis, d = self.dataset(request, pk, did)
        _writable(thesis)
        stages.check_can_add_data(thesis)
        data = MappingSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        by_index = {c["index"]: c for c in d.schema}
        schema = [dict(c) for c in d.schema]
        for col in data.validated_data["columns"]:
            if col["index"] not in by_index:
                raise serializers.ValidationError({"columns": f"Column {col['index'] + 1} does not exist."})
            entry = schema[[c["index"] for c in schema].index(col["index"])]
            entry["role"] = col["role"]
            entry["label"] = (col.get("label") or "").strip() or entry["name"]
        usable = [c for c in schema if c["role"] in ("variable", "independent", "dependent")
                  and c["type"] in ("number", "category")]
        if not usable:
            raise serializers.ValidationError({"columns": "Choose at least one column with answers to analyse."})
        if d.rows == 0:
            raise serializers.ValidationError({"columns": "The data has no responses to analyse."})
        d.schema = schema
        d.save(update_fields=["schema", "updated_at"])
        job = jobs.start(thesis, GenerationJob.Kind.ANALYSIS, {"dataset": str(d.pk)})
        return Response({"job": jobs.out(job)}, status=status.HTTP_202_ACCEPTED)


class AnalysisView(ThesisView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        result = writer.latest_analysis(self.thesis(request, pk))
        return Response({"analysis": analysis_out(result) if result else None})


class FigureView(ThesisView):
    def get(self, request, pk, fid, fmt):
        result = writer.latest_analysis(self.thesis(request, pk))
        fig = next((f for f in (result.figures if result else []) if f["id"] == fid), None)
        if fig is None or fmt not in ("svg", "png"):
            raise Http404
        if fmt == "svg":
            response = HttpResponse(charts.svg(fig), content_type="image/svg+xml")
            response["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'"
        else:
            response = HttpResponse(charts.png(fig), content_type="image/png")
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, max-age=60"
        return response
