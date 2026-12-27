"""
AI Thesis Agent data (specs/002-ai-thesis-agent/data-model.md).

ThesisAccess   who may use the agent: bought it ($30, billing/products.py) or a Super Admin granted it
Thesis         one student's thesis: settings, the stage it is on (thesis/stages.py)
Chapter        chapters 1-5 of a thesis: draft / approved, pointing at versions
ChapterVersion the full text of a chapter at one moment; never changed after it is saved
Decision       choices and instructions the later chapters must respect
GenerationJob  one background AI step (thesis/jobs.py): progress, provider, tokens, error

SourcePaper    a verified paper from OpenAlex / Semantic Scholar / Crossref that chapters may cite as [number]

ThesisDocument a built Word file (proposal = Chapters 1-3, book = everything) with the versions it used

Dataset        the real data for Chapter Four (upload or linked form), with the confirmed column mapping
AnalysisResult tables, figures and tests computed from a confirmed dataset (Chapter Four is written from these)
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from accounts.models import TimeStampedModel


class ThesisAccess(TimeStampedModel):
    class Source(models.TextChoices):
        PURCHASE = "purchase", "Purchase"
        GRANT = "grant", "Granted by a Super Admin"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="thesis_access")
    source = models.CharField(max_length=10, choices=Source.choices)
    active = models.BooleanField(default=True, db_index=True)
    payment = models.ForeignKey("billing.Payment", null=True, blank=True, on_delete=models.SET_NULL,
                                related_name="+")
    granted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name="+")
    revoked_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name="+")
    granted_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    reason = models.TextField(max_length=500, blank=True, default="")

    class Meta:
        db_table = "thesis_access"
        ordering = ["-granted_at"]

    def __str__(self):
        return f"{self.user_id}:{self.source}:{'on' if self.active else 'off'}"


class Stage(models.TextChoices):
    """The order a thesis moves through (thesis/stages.py enforces it)."""

    INTAKE = "intake", "Intake"
    CH1 = "ch1", "Chapter 1"
    RESEARCH = "research", "Research"
    CH2 = "ch2", "Chapter 2"
    CH3 = "ch3", "Chapter 3"
    PROPOSAL = "proposal", "Proposal"
    DATA = "data", "Data"
    CH4 = "ch4", "Chapter 4"
    CH5 = "ch5", "Chapter 5"
    BOOK = "book", "Thesis book"
    COMPLETE = "complete", "Complete"


class Thesis(TimeStampedModel):
    class Level(models.TextChoices):
        DIPLOMA = "diploma", "Diploma"
        BACHELOR = "bachelor", "Bachelor"
        MASTER = "master", "Master"
        PHD = "phd", "PhD"

    class Language(models.TextChoices):
        EN = "en", "English"
        SO = "so", "Somali"
        AR = "ar", "Arabic"

    class CitationStyle(models.TextChoices):
        APA7 = "apa7", "APA 7"
        HARVARD = "harvard", "Harvard"
        IEEE = "ieee", "IEEE"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        COMPLETED = "completed", "Completed"
        ARCHIVED = "archived", "Archived"

    class ProposalStatus(models.TextChoices):
        NOT_SUBMITTED = "not_submitted", "Not submitted"
        SUBMITTED = "submitted", "Submitted"
        APPROVED = "approved", "Approved"
        CHANGES_REQUESTED = "changes_requested", "Changes requested"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="theses")
    title = models.CharField(max_length=300)
    field = models.CharField(max_length=120, blank=True, default="")
    level = models.CharField(max_length=10, choices=Level.choices, default=Level.BACHELOR)
    language = models.CharField(max_length=2, choices=Language.choices, default=Language.EN)
    university = models.CharField(max_length=200, blank=True, default="")
    requirements = models.TextField(max_length=10000, blank=True, default="")
    guideline_file = models.FileField(upload_to="thesis/guidelines/%Y/%m/", max_length=255, blank=True, default="")
    guideline_text = models.TextField(blank=True, default="")  # read from guideline_file, given to the writer
    citation_style = models.CharField(max_length=10, choices=CitationStyle.choices, default=CitationStyle.APA7)
    format = models.JSONField(default=dict, blank=True)  # font, size, line spacing, margins, heading numbering
    details = models.JSONField(default=dict, blank=True)  # study area, population, supervisor notes, ...
    stage = models.CharField(max_length=10, choices=Stage.choices, default=Stage.INTAKE, db_index=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    form = models.ForeignKey("forms.Form", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    proposal_status = models.CharField(max_length=20, choices=ProposalStatus.choices,
                                       default=ProposalStatus.NOT_SUBMITTED)
    tokens_used = models.PositiveBigIntegerField(default=0)
    abstract = models.TextField(max_length=5000, blank=True, default="")  # written when the book is built

    class Meta:
        db_table = "theses"
        ordering = ["-updated_at"]
        indexes = [models.Index(fields=["owner", "status"])]

    def __str__(self):
        return self.title


class GenerationJob(TimeStampedModel):
    class Kind(models.TextChoices):
        CHAPTER = "chapter", "Chapter"
        SECTION = "section", "Section"
        RESEARCH = "research", "Research"
        QUESTIONNAIRE = "questionnaire", "Questionnaire"
        ANALYSIS = "analysis", "Analysis"
        DOCUMENT = "document", "Document"

    class Status(models.TextChoices):
        QUEUED = "queued", "Queued"
        RUNNING = "running", "Running"
        DONE = "done", "Done"
        FAILED = "failed", "Failed"

    OPEN = (Status.QUEUED, Status.RUNNING)

    thesis = models.ForeignKey(Thesis, on_delete=models.CASCADE, related_name="jobs")
    kind = models.CharField(max_length=15, choices=Kind.choices)
    target = models.JSONField(default=dict, blank=True)  # e.g. {"chapter": 2, "section": "gap"}
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.QUEUED, db_index=True)
    step = models.CharField(max_length=40, blank=True, default="")
    progress = models.PositiveSmallIntegerField(default=0)  # 0-100
    provider = models.CharField(max_length=20, blank=True, default="")  # openai / gemini / none
    input_tokens = models.PositiveIntegerField(default=0)
    output_tokens = models.PositiveIntegerField(default=0)
    error = models.CharField(max_length=300, blank=True, default="")
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "thesis_jobs"
        ordering = ["-created_at"]
        constraints = [
            # At most one AI step at a time per thesis (thesis/jobs.py also checks under a row lock).
            models.UniqueConstraint(fields=["thesis"], condition=Q(status__in=["queued", "running"]),
                                    name="one_open_job_per_thesis"),
        ]


class Chapter(TimeStampedModel):
    class Status(models.TextChoices):
        LOCKED = "locked", "Locked"
        GENERATING = "generating", "Generating"
        DRAFT = "draft", "Draft"
        APPROVED = "approved", "Approved"
        OUTDATED = "outdated", "Outdated"  # an earlier chapter changed after this one was approved

    thesis = models.ForeignKey(Thesis, on_delete=models.CASCADE, related_name="chapters")
    number = models.PositiveSmallIntegerField()  # 1-5
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.LOCKED)
    current_version = models.ForeignKey("ChapterVersion", null=True, blank=True, on_delete=models.SET_NULL,
                                        related_name="+")
    approved_version = models.ForeignKey("ChapterVersion", null=True, blank=True, on_delete=models.SET_NULL,
                                         related_name="+")
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "thesis_chapters"
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["thesis", "number"], name="uniq_chapter_number"),
            models.CheckConstraint(condition=Q(number__gte=1) & Q(number__lte=5), name="chapter_number_1_5"),
        ]


class ChapterVersion(TimeStampedModel):
    class Origin(models.TextChoices):
        AI = "ai", "Written by the agent"
        EDIT = "edit", "Edited by the student"
        RESTORE = "restore", "Restored"
        REGENERATE_SECTION = "regenerate_section", "Section regenerated"

    chapter = models.ForeignKey(Chapter, on_delete=models.CASCADE, related_name="versions")
    number = models.PositiveIntegerField()  # 1, 2, 3 ... per chapter
    # [{key, title, body_markdown, citations: [paper ids], tables: [...], figures: [...]}]
    sections = models.JSONField(default=list)
    origin = models.CharField(max_length=20, choices=Origin.choices)
    instruction = models.TextField(max_length=2000, blank=True, default="")
    job = models.ForeignKey(GenerationJob, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    summary = models.TextField(max_length=3000, blank=True, default="")  # context for later chapters

    class Meta:
        db_table = "thesis_chapter_versions"
        ordering = ["-number"]
        constraints = [models.UniqueConstraint(fields=["chapter", "number"], name="uniq_chapter_version")]

    def save(self, *args, **kwargs):
        # A version is a record of what was written: it is never edited, only followed by a new one.
        if not self._state.adding:
            raise ValueError("Chapter versions cannot be changed; save a new version instead.")
        super().save(*args, **kwargs)


class Decision(TimeStampedModel):
    class Kind(models.TextChoices):
        CHOICE = "choice", "Choice"
        INSTRUCTION = "instruction", "Instruction"
        NOTE = "note", "Note"

    class Source(models.TextChoices):
        STUDENT = "student", "Student"
        AGENT = "agent", "Agent"

    thesis = models.ForeignKey(Thesis, on_delete=models.CASCADE, related_name="decisions")
    stage = models.CharField(max_length=10, choices=Stage.choices)
    kind = models.CharField(max_length=12, choices=Kind.choices, default=Kind.NOTE)
    text = models.TextField(max_length=1000)
    source = models.CharField(max_length=8, choices=Source.choices, default=Source.STUDENT)
    # Notes the agent writes carry a code and its values, so the page can show them in the reader's
    # language; `text` stays in English as context for the writer.
    code = models.CharField(max_length=30, blank=True, default="")
    args = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "thesis_decisions"
        ordering = ["created_at"]


class SourcePaper(TimeStampedModel):
    """A paper confirmed by an academic registry. Its metadata comes from the registry, never from an AI."""

    class Source(models.TextChoices):
        OPENALEX = "openalex", "OpenAlex"
        SEMANTIC_SCHOLAR = "semantic_scholar", "Semantic Scholar"
        CROSSREF = "crossref", "Crossref"

    class AddedBy(models.TextChoices):
        AGENT = "agent", "Research agent"
        STUDENT_DOI = "student_doi", "Student (DOI)"

    thesis = models.ForeignKey(Thesis, on_delete=models.CASCADE, related_name="papers")
    doi = models.CharField(max_length=255, null=True, blank=True)  # lowercased, without https://doi.org/
    source = models.CharField(max_length=20, choices=Source.choices)
    source_id = models.CharField(max_length=64)  # OpenAlex W..., Semantic Scholar paperId, or the DOI
    title = models.TextField(max_length=1000)
    authors = models.JSONField(default=list, blank=True)
    year = models.PositiveSmallIntegerField(null=True, blank=True)
    venue = models.CharField(max_length=300, blank=True, default="")
    abstract = models.TextField(blank=True, default="")
    url = models.URLField(max_length=500, blank=True, default="")
    pdf_url = models.URLField(max_length=500, blank=True, default="")  # only when open access
    is_open_access = models.BooleanField(default=False)
    fulltext_excerpt = models.TextField(max_length=20000, blank=True, default="")  # only from open-access PDFs
    relevance = models.FloatField(default=0)
    relevance_reason = models.CharField(max_length=300, blank=True, default="")
    included = models.BooleanField(default=True, db_index=True)
    added_by = models.CharField(max_length=12, choices=AddedBy.choices, default=AddedBy.AGENT)
    number = models.PositiveIntegerField()  # stable citation number within the thesis: [number]

    class Meta:
        db_table = "thesis_papers"
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["thesis", "doi"], condition=Q(doi__isnull=False),
                                    name="uniq_thesis_paper_doi"),
            models.UniqueConstraint(fields=["thesis", "source", "source_id"], name="uniq_thesis_paper_source"),
            models.UniqueConstraint(fields=["thesis", "number"], name="uniq_thesis_paper_number"),
        ]

    def __str__(self):
        return f"[{self.number}] {self.title[:60]}"


class ThesisDocument(TimeStampedModel):
    """A generated Word document. Stored privately; downloaded only by the owner."""

    class Kind(models.TextChoices):
        PROPOSAL = "proposal", "Proposal (Chapters 1-3)"
        BOOK = "book", "Thesis book"

    thesis = models.ForeignKey(Thesis, on_delete=models.CASCADE, related_name="documents")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    format = models.CharField(max_length=5, default="docx")
    file = models.FileField(upload_to="thesis/documents/%Y/%m/", max_length=255)
    versions = models.JSONField(default=dict, blank=True)  # {"1": version id, ...} chapter -> ChapterVersion

    class Meta:
        db_table = "thesis_documents"
        ordering = ["-created_at"]


class Dataset(TimeStampedModel):
    """The real data for Chapter Four: an uploaded CSV/XLSX or a snapshot of the linked form's responses.

    The file is stored privately (never served from /media). `schema` is the column mapping the student
    confirms: [{name, type, role, label, question_id}] with role variable / independent / dependent /
    identifier / ignore. Identifier columns are never analysed and never sent to an AI service.
    """

    class Origin(models.TextChoices):
        FORM = "form", "Linked form responses"
        UPLOAD = "upload", "Uploaded file"

    thesis = models.ForeignKey(Thesis, on_delete=models.CASCADE, related_name="datasets")
    origin = models.CharField(max_length=10, choices=Origin.choices)
    file = models.FileField(upload_to="thesis/data/%Y/%m/", max_length=255, blank=True, default="")
    name = models.CharField(max_length=200, blank=True, default="")  # the uploaded file's name, for display
    rows = models.PositiveIntegerField(default=0)
    columns = models.PositiveIntegerField(default=0)
    schema = models.JSONField(default=list, blank=True)
    problems = models.JSONField(default=list, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "thesis_datasets"
        ordering = ["-created_at"]


class AnalysisResult(TimeStampedModel):
    """Numbers computed by thesis/analysis from a confirmed dataset; Chapter Four is written from these only."""

    dataset = models.OneToOneField(Dataset, on_delete=models.CASCADE, related_name="analysis")
    tables = models.JSONField(default=list, blank=True)  # [{id, title, columns, rows, note}]
    figures = models.JSONField(default=list, blank=True)  # [{id, title, kind, series: [{label, value}]}]
    tests = models.JSONField(default=list, blank=True)  # [{name, variables, statistic, df, p, n, result, skipped_reason}]
    computed_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "thesis_analysis_results"
