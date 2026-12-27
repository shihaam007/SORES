"""
The order a thesis moves through, enforced on the server (spec FR-008, FR-009; data-model.md "Stage transitions").

    intake -> ch1 -> research -> ch2 -> ch3 -> proposal -> data -> ch4 -> ch5 -> book -> complete

A chapter can be written only when the chapter before it is approved; Chapter 2 also needs enough
verified papers, Chapter 4 a confirmed dataset. The questionnaire is optional and possible any time
after Chapter 3 is approved. Approving a chapter moves the thesis on; changing an approved chapter
later marks the chapters after it "outdated" but never moves the thesis back or deletes anything.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException

from .models import Chapter, Stage, Thesis

ORDER = [s.value for s in Stage]
MIN_PAPERS = 5

# Chapter n is written at this stage, and approving it moves the thesis to the next one.
CHAPTER_STAGE = {1: Stage.CH1, 2: Stage.CH2, 3: Stage.CH3, 4: Stage.CH4, 5: Stage.CH5}
AFTER_APPROVAL = {1: Stage.RESEARCH, 2: Stage.CH3, 3: Stage.PROPOSAL, 4: Stage.CH5, 5: Stage.BOOK}


class StageLocked(APIException):
    """409: the step needs something first (the `needs` code says what)."""

    status_code = status.HTTP_409_CONFLICT
    default_code = "stage_locked"

    def __init__(self, needs, detail):
        super().__init__({"detail": detail, "code": "stage_locked", "needs": needs})


def index(stage):
    return ORDER.index(stage)


def reached(thesis, stage):
    return index(thesis.stage) >= index(stage)


def chapter(thesis, number):
    return Chapter.objects.filter(thesis=thesis, number=number).first()


def is_approved(thesis, number):
    ch = chapter(thesis, number)
    return ch is not None and ch.approved_version_id is not None


def included_papers(thesis):
    """Verified papers the student kept (SourcePaper arrives with US3; until then there are none)."""
    papers = getattr(thesis, "papers", None)
    return papers.filter(included=True).count() if papers is not None else 0


def has_confirmed_dataset(thesis):
    datasets = getattr(thesis, "datasets", None)
    return datasets is not None and datasets.filter(confirmed_at__isnull=False, analysis__isnull=False).exists()


# ------------------------------------------------------------------ gates
def check_can_write(thesis, number):
    """May chapter `number` be generated now? Raises StageLocked with what is missing."""
    if number not in CHAPTER_STAGE:
        raise StageLocked("valid_chapter", "Chapters are numbered 1 to 5.")
    if number > 1 and not is_approved(thesis, number - 1):
        raise StageLocked(f"approve_chapter_{number - 1}",
                          f"Approve Chapter {number - 1} before writing Chapter {number}.")
    if number == 2 and included_papers(thesis) < MIN_PAPERS:
        raise StageLocked("papers", f"Chapter 2 needs at least {MIN_PAPERS} verified papers. Run the research step "
                                    "or add papers by DOI.")
    if number == 4 and not has_confirmed_dataset(thesis):
        raise StageLocked("dataset", "Chapter 4 is written only from your real data. Upload it and confirm the "
                                     "columns first.")


def check_can_research(thesis):
    if not is_approved(thesis, 1):
        raise StageLocked("approve_chapter_1", "Approve Chapter 1 before searching for papers.")


def check_can_make_questionnaire(thesis):
    if not is_approved(thesis, 3):
        raise StageLocked("approve_chapter_3", "Approve Chapter 3 (methodology) before creating the questionnaire.")


def check_can_add_data(thesis):
    if not is_approved(thesis, 3):
        raise StageLocked("approve_chapter_3", "Approve Chapter 3 before adding your data.")


def check_can_build(thesis, kind):
    """Documents: the proposal needs Chapters 1-3 approved, the book all five."""
    last = 3 if kind == "proposal" else 5
    missing = [n for n in range(1, last + 1) if not is_approved(thesis, n)]
    if missing:
        raise StageLocked("approve_chapters", "Approve these chapters first: " + ", ".join(map(str, missing)) + ".")


# ------------------------------------------------------------------ moves
def advance(thesis, to):
    """Move forward only (never back): returns True when the stage changed."""
    if index(to) <= index(thesis.stage):
        return False
    thesis.stage = to
    thesis.save(update_fields=["stage", "updated_at"])
    return True


def start(thesis):
    """A new thesis: chapters 1-5 exist (locked), and the thesis is at Chapter 1."""
    with transaction.atomic():
        Chapter.objects.bulk_create(
            [Chapter(thesis=thesis, number=n) for n in range(1, 6)], ignore_conflicts=True
        )
        advance(thesis, Stage.CH1)


def approve(thesis, chapter_obj, version):
    """Freeze `version` as the approved text, move the thesis on, flag later chapters if this was a re-approval."""
    if version.chapter_id != chapter_obj.pk:
        raise StageLocked("valid_version", "That version belongs to another chapter.")
    with transaction.atomic():
        reapproval = chapter_obj.approved_version_id is not None and chapter_obj.approved_version_id != version.pk
        chapter_obj.approved_version, chapter_obj.current_version = version, version
        chapter_obj.status, chapter_obj.approved_at = Chapter.Status.APPROVED, timezone.now()
        chapter_obj.save(update_fields=["approved_version", "current_version", "status", "approved_at", "updated_at"])
        if reapproval:
            mark_later_outdated(thesis, chapter_obj.number)
        advance(thesis, AFTER_APPROVAL[chapter_obj.number])
    return chapter_obj


def mark_later_outdated(thesis, number):
    """An earlier chapter changed: approved chapters after it may no longer fit (nothing is deleted)."""
    return Chapter.objects.filter(thesis=thesis, number__gt=number, status=Chapter.Status.APPROVED).update(
        status=Chapter.Status.OUTDATED
    )


def next_actions(thesis):
    """What the student can do now, for the workspace page."""
    actions = []
    for n in range(1, 6):
        try:
            check_can_write(thesis, n)
        except StageLocked:
            continue
        if not is_approved(thesis, n):
            actions.append(f"write_chapter_{n}")
    if is_approved(thesis, 1) and not is_approved(thesis, 2):
        actions.append("research")
    if is_approved(thesis, 3):
        actions += ["questionnaire", "proposal", "data"]
    if all(is_approved(thesis, n) for n in range(1, 6)):
        actions.append("book")
    return actions


def can_change(thesis):
    return thesis.status == Thesis.Status.ACTIVE


def papers_changed(thesis):
    """Enough included papers move the thesis from the research step to Chapter 2 (forward only)."""
    if thesis.stage == Stage.RESEARCH and is_approved(thesis, 1) and included_papers(thesis) >= MIN_PAPERS:
        return advance(thesis, Stage.CH2)
    return False
