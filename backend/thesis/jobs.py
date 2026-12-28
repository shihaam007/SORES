"""
Background AI steps for the Thesis Agent (research.md R6, spec FR-014, FR-026).

* One step (GenerationJob) at a time per thesis: a second request gets 409 `job_running`. The check
  runs under a row lock on the thesis, and a database constraint backs it up.
* A step runs in its own thread after the request's transaction commits (tests: inline). The page
  asks `thesis/jobs/<id>` for progress and may leave and come back.
* A step still open after STALE (e.g. the server restarted) is marked failed so the thesis is free.
* Limits: THESIS_JOBS_PER_DAY steps per person per day and THESIS_TOKEN_BUDGET AI tokens per thesis
  -> 429 `thesis_limit`. Every step records the tokens it used.
* Runners: `register(kind)` adds the function for a job kind. A runner gets (job, report) and returns
  {"provider", "input_tokens", "output_tokens"}; `report(step, progress)` saves progress. A runner that
  raises JobFailed shows its message; anything else shows a generic one (details go to the log).
"""

import logging
import threading
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, close_old_connections, connection, transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException

from .models import GenerationJob, Thesis

log = logging.getLogger(__name__)

STALE = timedelta(minutes=15)
J = GenerationJob.Status
RUNNERS = {}


class JobRunning(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "job_running"

    def __init__(self, job=None):
        super().__init__({"detail": "The agent is already working on this thesis. Wait for it to finish.",
                          "code": "job_running", "job": str(job.pk) if job else None})


class ThesisLimit(APIException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_code = "thesis_limit"

    def __init__(self, detail, resets_at=None):
        super().__init__({"detail": detail, "code": "thesis_limit",
                          "resets_at": resets_at.isoformat() if resets_at else None})


class JobFailed(Exception):
    """A runner's failure with a message that is safe to show the student."""


def register(kind):
    def wrap(fn):
        RUNNERS[kind] = fn
        return fn

    return wrap


def expire_stale(qs=None):
    """Steps cut off by a restart are failed instead of blocking the thesis forever."""
    qs = GenerationJob.objects.all() if qs is None else qs
    cutoff = timezone.now() - STALE
    return qs.filter(status__in=GenerationJob.OPEN, updated_at__lt=cutoff).update(
        status=J.FAILED, error="The step was interrupted. Please try again.", finished_at=timezone.now()
    )


def _today_start():
    return timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)


def check_limits(thesis):
    start = _today_start()
    # A step that failed (the AI service was busy or out of quota) does not use up one of the day's steps.
    used_today = GenerationJob.objects.filter(thesis__owner_id=thesis.owner_id, created_at__gte=start).exclude(
        status=GenerationJob.Status.FAILED).count()
    if used_today >= settings.THESIS_JOBS_PER_DAY:
        raise ThesisLimit(f"You have used today's {settings.THESIS_JOBS_PER_DAY} agent steps. "
                          "You can continue tomorrow.", resets_at=start + timedelta(days=1))
    if thesis.tokens_used >= settings.THESIS_TOKEN_BUDGET:
        raise ThesisLimit("This thesis has used its AI allowance. Contact the SORES team to extend it.")


def open_job(thesis):
    expire_stale(GenerationJob.objects.filter(thesis=thesis))
    return GenerationJob.objects.filter(thesis=thesis, status__in=GenerationJob.OPEN).first()


def start(thesis, kind, target=None, *, before_run=None):
    """
    Queue a step for `thesis` and run it after commit. `before_run(job)` runs inside the same locked
    transaction (e.g. mark a chapter "generating"). Returns the job.
    """
    if kind not in RUNNERS:
        raise ValueError(f"No runner for job kind {kind!r}")
    with transaction.atomic():
        Thesis.objects.select_for_update().filter(pk=thesis.pk).first()  # one starter at a time per thesis
        running = open_job(thesis)
        if running is not None:
            raise JobRunning(running)
        thesis.refresh_from_db(fields=["tokens_used"])
        check_limits(thesis)
        try:
            with transaction.atomic():
                job = GenerationJob.objects.create(thesis=thesis, kind=kind, target=target or {})
        except IntegrityError:
            raise JobRunning() from None
        if before_run is not None:
            before_run(job)
    if settings.THESIS_JOBS_INLINE:
        run(job.pk)
        job.refresh_from_db()
    else:
        transaction.on_commit(lambda: threading.Thread(target=run, args=(job.pk,), daemon=True).start())
    return job


def run(job_id):
    """Run one step. Never leaves a job open: success -> done, any error -> failed."""
    close_old_connections()
    try:
        job = GenerationJob.objects.select_related("thesis").get(pk=job_id)
        if job.status != J.QUEUED:
            return
        job.status, job.started_at, job.step = J.RUNNING, timezone.now(), "starting"
        job.save(update_fields=["status", "started_at", "step", "updated_at"])

        def report(step, progress):
            GenerationJob.objects.filter(pk=job.pk).update(step=str(step)[:40], progress=max(0, min(100, int(progress))),
                                                         updated_at=timezone.now())

        try:
            usage = RUNNERS[job.kind](job, report) or {}
        except JobFailed as exc:
            _finish(job, J.FAILED, error=str(exc), usage=getattr(exc, "usage", None) or {})
            return
        except Exception:  # noqa: BLE001 - a step must never stay running forever
            log.exception("thesis job %s (%s) crashed", job.pk, job.kind)
            _finish(job, J.FAILED, error="Something went wrong while the agent was working. Please try again.")
            return
        _finish(job, J.DONE, usage=usage)
    finally:
        if not settings.THESIS_JOBS_INLINE:
            connection.close()


def _finish(job, status_, *, error="", usage=None):
    usage = usage or {}
    tin, tout = int(usage.get("input_tokens") or 0), int(usage.get("output_tokens") or 0)
    GenerationJob.objects.filter(pk=job.pk).update(
        status=status_, error=error[:300], finished_at=timezone.now(), updated_at=timezone.now(),
        progress=100 if status_ == J.DONE else F("progress"), provider=str(usage.get("provider") or "")[:20],
        input_tokens=tin, output_tokens=tout,
    )
    if tin or tout:
        Thesis.objects.filter(pk=job.thesis_id).update(tokens_used=F("tokens_used") + tin + tout)


def out(job):
    if job is None:
        return None
    return {
        "id": str(job.pk), "kind": job.kind, "target": job.target, "status": job.status, "step": job.step,
        "progress": job.progress, "provider": job.provider, "error": job.error,
        "created_at": job.created_at.isoformat(), "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


# ------------------------------------------------------------------ writer runners (US2)
WRITER_DOWN = ("The AI writer is not available right now. Nothing was changed; please try again in a few "
               "minutes.")


def _restore_status(chapter):
    from .models import Chapter

    chapter.refresh_from_db(fields=["current_version", "approved_version", "status"])
    if chapter.status != Chapter.Status.GENERATING:
        return
    if chapter.current_version_id is None:
        chapter.status = Chapter.Status.LOCKED
    elif chapter.current_version_id == chapter.approved_version_id:
        chapter.status = Chapter.Status.APPROVED
    else:
        chapter.status = Chapter.Status.DRAFT
    chapter.save(update_fields=["status", "updated_at"])


def _write(job, report, section=None):
    from .agents import writer
    from .models import Chapter

    number = int(job.target.get("chapter"))
    chapter = Chapter.objects.get(thesis=job.thesis, number=number)
    instruction = job.target.get("instruction") or ""
    try:
        if section:
            _, usage = writer.rewrite_section(job.thesis, number, section, job=job, instruction=instruction,
                                              report=report)
        else:
            _, usage = writer.write_chapter(job.thesis, number, job=job, instruction=instruction, report=report)
    except writer.WriterUnavailable as exc:
        _restore_status(chapter)
        failed = JobFailed(WRITER_DOWN)
        failed.usage = exc.usage
        raise failed from exc
    except Exception:
        _restore_status(chapter)
        raise
    return usage


@register(GenerationJob.Kind.CHAPTER)
def run_chapter(job, report):
    return _write(job, report)


@register(GenerationJob.Kind.SECTION)
def run_section(job, report):
    return _write(job, report, section=job.target.get("section"))


# ------------------------------------------------------------------ research runner (US3)
NO_PAPERS = ("No papers could be found in OpenAlex, Semantic Scholar or Crossref right now. Try again later, "
             "add keywords, or add papers by DOI.")


@register(GenerationJob.Kind.RESEARCH)
def run_research(job, report):
    from . import stages
    from .agents import research
    from .models import Decision

    thesis = job.thesis
    try:
        stored, usage = research.run(thesis, extra=job.target.get("extra_keywords") or "", report=report)
    except research.NoPapers as exc:
        raise JobFailed(NO_PAPERS) from exc
    Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.NOTE, source=Decision.Source.AGENT,
                            text=f"Literature search added {len(stored)} verified papers.",
                            code="papers_added", args={"count": len(stored)})
    thesis.refresh_from_db()
    stages.papers_changed(thesis)
    return usage


# ------------------------------------------------------------------ questionnaire and documents (US4)
FORM_LIMIT = ("Your forms plan has no room for another form. Delete a form or upgrade your forms plan, then try "
              "again.")


@register(GenerationJob.Kind.QUESTIONNAIRE)
def run_questionnaire(job, report):
    from forms.services import FormLimit, create_draft_form

    from .agents import questionnaire, writer
    from .models import Decision

    thesis = job.thesis
    try:
        document, usage = questionnaire.generate(thesis, report=report)
    except writer.WriterUnavailable as exc:
        failed = JobFailed(WRITER_DOWN)
        failed.usage = exc.usage
        raise failed from exc
    try:
        form = create_draft_form(thesis.owner, document, source="thesis")
    except FormLimit as exc:
        failed = JobFailed(FORM_LIMIT)
        failed.usage = usage
        raise failed from exc
    Thesis.objects.filter(pk=thesis.pk).update(form=form, updated_at=timezone.now())
    GenerationJob.objects.filter(pk=job.pk).update(target={**job.target, "form_id": str(form.pk)})
    Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.NOTE, source=Decision.Source.AGENT,
                            text=f"Questionnaire drafted in SORES Forms: \"{form.title}\" (draft, not published)."[:1000],
                            code="questionnaire", args={"title": form.title[:200]})
    return usage


@register(GenerationJob.Kind.DOCUMENT)
def run_document(job, report):
    import uuid

    from django.core.files.base import ContentFile

    from .documents import book, docx
    from .models import ThesisDocument

    from . import stages
    from .agents import writer
    from .models import Decision, Stage

    thesis = job.thesis
    kind = job.target.get("kind") or ThesisDocument.Kind.PROPOSAL
    usage = {"provider": "none", "input_tokens": 0, "output_tokens": 0}
    if kind == ThesisDocument.Kind.BOOK:
        # The abstract is written from the approved chapters each time the book is built; when no AI
        # answers, the last abstract stays (or the book shows an [Add: abstract] marker).
        report("abstract", 10)
        try:
            text, usage = writer.abstract(thesis)
        except writer.WriterUnavailable as exc:
            usage = {**usage, **(exc.usage or {})}
        else:
            thesis.abstract = text
            thesis.save(update_fields=["abstract", "updated_at"])
    report("assembling", 40)
    doc = book.assemble(thesis, kind)
    report("writing", 70)
    data = docx.build(doc)
    item = ThesisDocument(thesis=thesis, kind=kind, format="docx", versions=doc["versions"])
    item.file.save(f"{uuid.uuid4().hex}.docx", ContentFile(data), save=False)
    item.save()
    GenerationJob.objects.filter(pk=job.pk).update(target={**job.target, "document_id": str(item.pk)})
    if kind == ThesisDocument.Kind.BOOK:
        if stages.advance(thesis, Stage.COMPLETE):
            Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.NOTE,
                                    source=Decision.Source.AGENT, text="Thesis book built from the five approved chapters.",
                                    code="book_built")
    return usage


# ------------------------------------------------------------------ analysis (US5)
@register(GenerationJob.Kind.ANALYSIS)
def run_analysis(job, report):
    """Compute Chapter Four's tables, charts and tests from a dataset (no AI), then confirm the dataset."""
    from rest_framework.exceptions import ValidationError

    from . import stages
    from .analysis import plan
    from .models import AnalysisResult, Chapter, Dataset, Decision, Stage

    thesis = job.thesis
    dataset = Dataset.objects.get(pk=job.target.get("dataset"), thesis=thesis)
    report("computing", 25)
    try:
        result = plan.build(dataset, thesis)
    except ValidationError as exc:
        raise JobFailed("The data file could not be read again. Upload it once more.") from exc
    report("saving_results", 85)
    AnalysisResult.objects.update_or_create(dataset=dataset, defaults=result)
    dataset.confirmed_at = timezone.now()
    dataset.save(update_fields=["confirmed_at", "updated_at"])
    ran = sum(1 for t in result["tests"] if not t.get("skipped_reason"))
    skipped = len(result["tests"]) - ran
    Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.NOTE, source=Decision.Source.AGENT,
                            text=f"Data analysed: {dataset.rows} responses, {len(result['tables'])} tables, "
                                 f"{ran} tests run" + (f", {skipped} could not be run" if skipped else "") + ".",
                            code="data_analysed", args={"rows": dataset.rows, "tables": len(result["tables"]), "ran": ran,
                                                        "skipped": skipped})
    # new numbers: an approved Chapter 4 or 5 no longer matches them
    Chapter.objects.filter(thesis=thesis, number__gte=4, status=Chapter.Status.APPROVED).update(
        status=Chapter.Status.OUTDATED)
    stages.advance(thesis, Stage.CH4)
    return {"provider": "none", "input_tokens": 0, "output_tokens": 0}
