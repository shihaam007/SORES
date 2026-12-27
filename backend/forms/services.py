"""
Form helpers for other apps (additive; the builder's own views are unchanged).

create_draft_form(owner, document)  a new *draft* form from a builder document (forms/schema.py),
                                    validated with clean_document and counted against the owner's
                                    plan form limit. Nothing is published. Used by the AI Thesis Agent
                                    for the questionnaire (specs/002-ai-thesis-agent research.md R9).
"""

from django.db import transaction
from rest_framework import status
from rest_framework.exceptions import APIException

from accounts.audit import log_action

from .access import max_forms
from .models import Form, FormQuestion, FormSection
from .schema import clean_document


class FormLimit(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = "form_limit"

    def __init__(self, limit):
        super().__init__({"detail": f"Your plan allows {limit} forms. Delete a form or upgrade your plan to create "
                                    "more.", "code": "form_limit"})


def create_draft_form(owner, document, *, actor=None, request=None, source=""):
    """Validate `document` and save it as a new draft form owned by `owner`. Returns the Form."""
    limit = max_forms(owner)
    if limit is not None and Form.objects.filter(owner=owner).count() >= limit:
        raise FormLimit(limit)
    doc = clean_document(document)
    with transaction.atomic():
        form = Form.objects.create(owner=owner, title=doc["title"], description=doc["description"],
                                   status=Form.Status.DRAFT)
        for si, s in enumerate(doc["sections"]):
            section = FormSection.objects.create(id=s["id"], form=form, title=s["title"],
                                                 description=s["description"], go_to=s["go_to"], order_index=si)
            FormQuestion.objects.bulk_create([
                FormQuestion(id=q["id"], form=form, section=section, type=q["type"], label=q["label"],
                             help_text=q["help_text"], required=q["required"], options_json=q["options"],
                             validation_json=q["validation"], logic_json=q["logic"], order_index=qi)
                for qi, q in enumerate(s["questions"])
            ])
    log_action(actor or owner, "form.created", form, request=request, title=form.title, source=source)
    return form
