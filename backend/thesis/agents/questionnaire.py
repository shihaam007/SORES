"""
The questionnaire (spec FR-022, research.md R9): the writer drafts questions from the approved
Chapter Three, we turn them into a SORES Forms builder document, and forms.services saves it as a
*draft* form owned by the student. Nothing is published: the student reviews it in the Form Builder.

The AI returns a simple shape (no ids):
    {"title", "description", "sections": [{"title", "description",
      "questions": [{"type", "label", "help_text", "required", "choices": [...], "scale": {...}}]}]}
Unknown types fall back to short text; choice questions without choices are dropped.
"""

import uuid

from thesis.models import Chapter

from . import llm, writer

TYPES = {"short_text", "paragraph", "multiple_choice", "checkboxes", "dropdown", "linear_scale"}
CHOICE = {"multiple_choice", "checkboxes", "dropdown"}
MAX_SECTIONS, MAX_QUESTIONS, MAX_CHOICES = 12, 80, 20


def _s(value, limit):
    return str(value or "").strip()[:limit]


def to_document(data, fallback_title):
    """The AI's questionnaire -> a builder document (forms/schema.py) with fresh ids."""
    data = data if isinstance(data, dict) else {}
    sections, count = [], 0
    for s in (data.get("sections") or [])[:MAX_SECTIONS]:
        if not isinstance(s, dict):
            continue
        questions = []
        for q in s.get("questions") or []:
            if count >= MAX_QUESTIONS or not isinstance(q, dict):
                break
            label = _s(q.get("label"), 500)
            if not label:
                continue
            qtype = q.get("type") if q.get("type") in TYPES else "short_text"
            options = {}
            if qtype in CHOICE:
                labels = list(dict.fromkeys(_s(c, 200) for c in (q.get("choices") or []) if _s(c, 200)))[:MAX_CHOICES]
                if len(labels) < 2:
                    continue
                options = {"choices": [{"id": f"c{i + 1}", "label": c} for i, c in enumerate(labels)]}
            elif qtype == "linear_scale":
                scale = q.get("scale") if isinstance(q.get("scale"), dict) else {}
                hi = scale.get("max", 5)
                hi = hi if isinstance(hi, int) and 2 <= hi <= 10 else 5
                options = {"min": 1, "max": hi, "min_label": _s(scale.get("min_label"), 100) or "Strongly disagree",
                           "max_label": _s(scale.get("max_label"), 100) or "Strongly agree"}
            questions.append({"id": str(uuid.uuid4()), "type": qtype, "label": label,
                              "help_text": _s(q.get("help_text"), 2000), "required": q.get("required") is not False,
                              "options": options, "validation": {}, "logic": {}})
            count += 1
        if questions:
            sections.append({"id": str(uuid.uuid4()), "title": _s(s.get("title"), 300),
                             "description": _s(s.get("description"), 5000), "go_to": "", "questions": questions})
    return {"title": _s(data.get("title"), 200) or fallback_title[:200],
            "description": _s(data.get("description"), 5000), "sections": sections}


SYSTEM = (
    "You design research questionnaires. From the methodology (Chapter Three) and the objectives, draft the "
    "questionnaire the student will use to collect data. Write in {lang}. Start with a short consent/introduction "
    "description, then a section of respondent background questions, then one section per specific objective. "
    "Use closed questions where possible: multiple_choice for one answer, checkboxes for several, linear_scale for "
    "Likert agreement statements (1-5), short_text or paragraph only when needed. Do not ask for names or phone "
    "numbers. Do not invent facts or statistics. "
    'Return JSON only: {{"title": "...", "description": "...", "sections": [{{"title": "...", "description": "...", '
    '"questions": [{{"type": "multiple_choice|checkboxes|dropdown|linear_scale|short_text|paragraph", '
    '"label": "...", "help_text": "", "required": true, "choices": ["..."], '
    '"scale": {{"max": 5, "min_label": "...", "max_label": "..."}}}}]}}]}}'
)


def generate(thesis, report=None):
    """(builder document, usage). Raises writer.WriterUnavailable when no provider answers usefully."""
    ctx = [writer.context(thesis, 4)]
    ch3 = Chapter.objects.filter(thesis=thesis, number=3, approved_version__isnull=False).select_related(
        "approved_version").first()
    if ch3 is not None:
        text = "\n\n".join(f"## {s.get('title', '')}\n{s.get('body_markdown', '')}" for s in ch3.approved_version.sections)
        ctx.append(llm.quote("approved_chapter_3", text, 14000))
    if report:
        report("drafting", 20)
    lang = writer.LANGUAGES.get(thesis.language, "English")
    try:
        data, usage = llm.write_json(SYSTEM.format(lang=lang), "\n\n".join(ctx), max_tokens=5000)
    except llm.AIUnavailable as exc:
        raise writer.WriterUnavailable(getattr(exc, "usage", None) or {}) from exc
    document = to_document(data, f"Questionnaire: {thesis.title}")
    if not document["sections"]:
        raise writer.WriterUnavailable(usage)
    if report:
        report("saving", 80)
    return document, usage
