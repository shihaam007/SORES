from django.conf import settings
from django.db import models
from django.db.models import Q

from accounts.models import TimeStampedModel


class ResearchProject(TimeStampedModel):
    """Mashruuc cilmi-baaris. Gaar ahaan (private) ilaa codsi daabacaad la ansixiyo."""

    class Visibility(models.TextChoices):
        PRIVATE = "private", "Private"
        PUBLISHED = "published", "Published"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="research_projects")
    # Jaamacadda qofka markii la abuuray (server-ka ayaa dejiya, user-ku ma dooran karo).
    institution = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.SET_NULL, related_name="research_projects"
    )
    supervisor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="supervised_projects"
    )
    title = models.CharField(max_length=300)
    abstract = models.TextField(max_length=5000, blank=True, default="")
    field = models.CharField(max_length=120, blank=True, default="")  # tusaale Public Health
    keywords = models.JSONField(default=list, blank=True)
    visibility = models.CharField(max_length=10, choices=Visibility.choices, default=Visibility.PRIVATE, db_index=True)
    published_at = models.DateTimeField(null=True, blank=True)

    # Submission details. Nullable / db_default so code that doesn't know these columns keeps working.
    class Language(models.TextChoices):
        EN = "en", "English"
        SO = "so", "Somali"
        AR = "ar", "Arabic"

    language = models.CharField(max_length=2, choices=Language.choices, default=Language.EN, db_default="en")
    co_authors = models.JSONField(null=True, blank=True, default=list)  # list of names
    repository = models.ForeignKey(
        "repositories.Repository", null=True, blank=True, on_delete=models.SET_NULL, related_name="research_projects"
    )
    notes = models.TextField(max_length=2000, blank=True, default="", db_default="")  # for the reviewers
    attachment = models.FileField(upload_to="research/%Y/%m/", max_length=255, blank=True, default="", db_default="")
    attachment_name = models.CharField(max_length=255, blank=True, default="", db_default="")  # original file name

    class Meta:
        db_table = "research_projects"
        ordering = ["-created_at"]

    def __str__(self):
        return self.title


OPEN_STATUSES = ("pending_supervisor", "pending_approval")


class PublicationRequest(TimeStampedModel):
    """
    Codsi daabacaad:
      pending_supervisor --(kormeeruhu taageero)--> pending_approval --(approve)--> approved
              |                                          |--(reject)--> rejected
              +--(request-changes)--> changes_requested <-+
      milkiiluhu wuu ka noqon karaa (withdrawn) inta uu furan yahay.
    """

    class Status(models.TextChoices):
        PENDING_SUPERVISOR = "pending_supervisor", "Waiting for supervisor"
        PENDING_APPROVAL = "pending_approval", "Waiting for approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        CHANGES_REQUESTED = "changes_requested", "Changes requested"
        WITHDRAWN = "withdrawn", "Withdrawn"

    project = models.ForeignKey(ResearchProject, on_delete=models.CASCADE, related_name="publication_requests")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    # Nuqul jaamacadda markii la codsaday: cidda ansixin karta (scope) way go'an tahay.
    institution = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.SET_NULL, related_name="publication_requests"
    )
    status = models.CharField(max_length=20, choices=Status.choices, db_index=True)
    note = models.TextField(max_length=2000, blank=True, default="")

    supervisor_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    supervisor_at = models.DateTimeField(null=True, blank=True)
    supervisor_comment = models.TextField(max_length=2000, blank=True, default="")

    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_comment = models.TextField(max_length=2000, blank=True, default="")

    class Meta:
        db_table = "publication_requests"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["project"], condition=Q(status__in=OPEN_STATUSES), name="uniq_open_publication_request"
            )
        ]

    @property
    def is_open(self):
        return self.status in OPEN_STATUSES


class SavedPaper(TimeStampedModel):
    """A paper someone saved from the Search page. `data` is the row from OpenAlex (research/papers.py),
    copied when it was saved, so the list opens without asking OpenAlex again."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_papers")
    openalex_id = models.CharField(max_length=20)  # W123
    data = models.JSONField()

    class Meta:
        db_table = "saved_papers"
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["user", "openalex_id"], name="uniq_saved_paper_per_user")]

    def __str__(self):
        return self.data.get("title") or self.openalex_id


class LiteratureReview(TimeStampedModel):
    """One AI literature search (research/literature.py): keywords, the papers it found and chose,
    the analysis and the references. Shown under My research. Written step by step while it runs."""

    class Status(models.TextChoices):
        RUNNING = "running", "Running"
        DONE = "done", "Done"
        FAILED = "failed", "Failed"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="literature_reviews")
    title = models.CharField(max_length=400)
    locale = models.CharField(max_length=5, default="en")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.RUNNING, db_index=True)
    stage = models.PositiveSmallIntegerField(default=1)  # 1..9, the step it is on
    keywords = models.JSONField(default=dict, blank=True)  # keywords, synonyms, boolean_query, search_queries
    sources = models.JSONField(default=dict, blank=True)  # papers found per database, or why one was skipped
    collected = models.PositiveIntegerField(default=0)  # before duplicates are removed
    unique = models.PositiveIntegerField(default=0)  # after
    papers = models.JSONField(default=list, blank=True)  # the chosen 10-20, with what the analysis took from each
    analysis = models.JSONField(default=dict, blank=True)  # overview, findings, methods, gaps, directions
    provider = models.CharField(max_length=20, blank=True, default="")  # which AI wrote it (openai / gemini)
    error = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        db_table = "literature_reviews"
        ordering = ["-created_at"]

    def __str__(self):
        return self.title


class Script(TimeStampedModel):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    title = models.CharField(max_length=200)
    author = models.CharField(max_length=150, blank=True)
    body = models.TextField(max_length=200000, blank=True)

    class Meta:
        ordering = ["-updated_at"]
