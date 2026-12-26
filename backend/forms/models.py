"""Forms (Google Forms-style): a form has sections (pages) of questions; respondents submit responses.

Builder data is normalised into tables so answers can point at the exact question they answer.
JSON columns hold the per-type details (choices, validation rules, routing); their shapes are
checked in forms/schema.py, which is the single source of truth for them.
"""

import secrets
import uuid
from pathlib import PurePosixPath

from django.conf import settings
from django.db import models

from accounts.models import TimeStampedModel


def new_share_slug():
    return secrets.token_urlsafe(12)  # 16 URL-safe characters, ~96 bits: not guessable


def _upload_path(prefix, filename):
    # Never reuse the uploader's file name on disk: random name, safe lower-case extension.
    ext = PurePosixPath(filename.replace("\\", "/")).suffix.lower()[:10]
    if not ext[1:].isalnum():
        ext = ""
    return f"{prefix}/{uuid.uuid4().hex}{ext}"


def theme_upload_to(instance, filename):
    return _upload_path(f"forms/{instance.pk}/theme", filename)


def answer_upload_to(instance, filename):
    return _upload_path(f"forms/{instance.response.form_id}/files", filename)


class Form(TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"  # accepting responses
        CLOSED = "closed", "Closed"  # published before, not accepting responses now

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="forms")
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, db_index=True)
    settings_json = models.JSONField(default=dict, blank=True)  # see schema.DEFAULT_SETTINGS
    share_slug = models.CharField(max_length=32, unique=True, default=new_share_slug)
    # Bumped on every builder save; a save based on an older revision is refused (409) so two
    # editors cannot silently overwrite each other.
    revision = models.PositiveIntegerField(default=1)
    banner = models.FileField(upload_to=theme_upload_to, max_length=255, blank=True, default="")
    logo = models.FileField(upload_to=theme_upload_to, max_length=255, blank=True, default="")
    published_at = models.DateTimeField(null=True, blank=True)
    # Times the public link was opened (once per browser session; previews not counted).
    views_count = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        db_table = "forms"
        ordering = ["-updated_at"]

    def __str__(self):
        return self.title


class FormCollaborator(TimeStampedModel):
    """Another SORES user the owner shared the form with. Editors build; viewers only read results."""

    class Role(models.TextChoices):
        EDITOR = "editor", "Editor"
        VIEWER = "viewer", "Viewer"

    form = models.ForeignKey(Form, on_delete=models.CASCADE, related_name="collaborators")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="form_shares")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.VIEWER)

    class Meta:
        db_table = "form_collaborators"
        ordering = ["created_at"]
        constraints = [models.UniqueConstraint(fields=["form", "user"], name="form_collaborator_unique")]


class FormSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)  # client-generated ids are accepted
    form = models.ForeignKey(Form, on_delete=models.CASCADE, related_name="sections")
    title = models.CharField(max_length=300, blank=True, default="")
    description = models.TextField(blank=True, default="")
    order_index = models.PositiveIntegerField(default=0)
    # Where to go after this section when no answer routes elsewhere: "" = next section,
    # "submit", or the id of another section of the same form.
    go_to = models.CharField(max_length=40, blank=True, default="")

    class Meta:
        db_table = "form_sections"
        ordering = ["order_index"]


class FormQuestion(models.Model):
    class Type(models.TextChoices):
        SHORT_TEXT = "short_text", "Short answer"
        PARAGRAPH = "paragraph", "Paragraph"
        MULTIPLE_CHOICE = "multiple_choice", "Multiple choice"
        CHECKBOXES = "checkboxes", "Checkboxes"
        DROPDOWN = "dropdown", "Dropdown"
        LINEAR_SCALE = "linear_scale", "Linear scale"
        GRID = "grid", "Grid"
        DATE = "date", "Date"
        TIME = "time", "Time"
        FILE_UPLOAD = "file_upload", "File upload"
        GPS = "gps", "Location (GPS)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    form = models.ForeignKey(Form, on_delete=models.CASCADE, related_name="questions")
    section = models.ForeignKey(FormSection, on_delete=models.CASCADE, related_name="questions")
    type = models.CharField(max_length=20, choices=Type.choices)
    label = models.CharField(max_length=500, blank=True, default="")
    help_text = models.TextField(blank=True, default="")
    required = models.BooleanField(default=False)
    validation_json = models.JSONField(default=dict, blank=True)
    options_json = models.JSONField(default=dict, blank=True)
    logic_json = models.JSONField(default=dict, blank=True)  # {"routes": {choice_id: section_id | "submit"}}
    order_index = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "form_questions"
        ordering = ["order_index"]


class FormResponse(models.Model):
    class Status(models.TextChoices):
        VALID = "valid", "Valid"
        # Arrived after the form's response quota was used up. Kept (never thrown away) and
        # released oldest-first once the quota allows it again.
        HELD = "held", "Held"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    form = models.ForeignKey(Form, on_delete=models.CASCADE, related_name="responses")
    respondent_email = models.EmailField(blank=True, default="")
    respondent_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="form_responses"
    )
    # sha256 of the per-browser token the public page sends (the "1 response" guard for people
    # who are not signed in). Never the raw token.
    respondent_fingerprint = models.CharField(max_length=64, blank=True, default="", db_index=True)
    # sha256 of the secret edit token handed to the respondent when "allow editing" is on.
    edit_token_hash = models.CharField(max_length=64, blank=True, default="", db_index=True)
    status = models.CharField(max_length=5, choices=Status.choices, default=Status.VALID)
    submitted_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    metadata_json = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "form_responses"
        ordering = ["-submitted_at"]
        indexes = [models.Index(fields=["form", "status", "submitted_at"], name="form_resp_form_status_time")]


class FormResponseAnswer(models.Model):
    """One answer. A file-upload question gets one row per uploaded file."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    response = models.ForeignKey(FormResponse, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey(FormQuestion, on_delete=models.CASCADE, related_name="answers")
    value_json = models.JSONField(null=True, blank=True)
    # Private file: downloaded only through the authenticated responses API (see file_url()).
    file = models.FileField(upload_to=answer_upload_to, max_length=255, blank=True, default="")

    class Meta:
        db_table = "form_response_answers"

    def file_url(self):
        if not self.file:
            return None
        return f"/forms/{self.response.form_id}/responses/{self.response_id}/files/{self.id}"
