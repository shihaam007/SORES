"""Shapes of the JSON columns, and validation of what the builder saves.

Builder document (PUT forms/{id}/content):
    {"revision": 3, "title": "...", "description": "...",
     "sections": [{"id": uuid, "title", "description", "go_to": "" | "submit" | section_id,
                   "questions": [{"id": uuid, "type", "label", "help_text", "required",
                                  "options": {...}, "validation": {...}, "logic": {...}}]}]}

Per-type `options`:
    multiple_choice / checkboxes / dropdown: {"choices": [{"id": str, "label": str}]}
    linear_scale: {"min": 0|1, "max": 2..10, "min_label": str, "max_label": str}
    grid: {"rows": [{"id", "label"}], "columns": [{"id", "label"}], "multiple": bool}
    file_upload: {"max_files": 1..5, "max_size_mb": 1..10, "types": [FILE_KINDS...]}
    gps: {}  (the answer is {"lat", "lng", "accuracy", "captured_at"}, see answers.py)
Per-type `validation`:
    short_text: {"kind": "email"|"url"|"number"|"length"|"regex", "min", "max", "pattern", "message"}
    paragraph:  {"kind": "length"|"regex", ...}
    checkboxes: {"min": int, "max": int}   (how many boxes may be ticked)
`logic`:
    "routes" (multiple_choice / dropdown only): {choice_id: section_id | "submit"}
    "show_if" (any type): {"question": earlier question id, "op": "equals"|"not_equals"|"includes",
        "value": choice id (choice questions) or text}. The question is shown only when the rule
        holds; hidden questions are not required and their answers are dropped (answers.py).
"""

import re
import uuid

from rest_framework import serializers

from .files import FILE_KINDS
from .models import FormQuestion

T = FormQuestion.Type
CHOICE_TYPES = {T.MULTIPLE_CHOICE, T.CHECKBOXES, T.DROPDOWN}
ROUTABLE_TYPES = {T.MULTIPLE_CHOICE, T.DROPDOWN}
# Questions a visibility rule can look at (grid, files and GPS have no single comparable value).
CONDITION_SOURCES = {T.SHORT_TEXT, T.PARAGRAPH, T.MULTIPLE_CHOICE, T.CHECKBOXES, T.DROPDOWN, T.LINEAR_SCALE, T.DATE, T.TIME}
CONDITION_OPS = ("equals", "not_equals", "includes")

MAX_SECTIONS = 50
MAX_QUESTIONS = 300
MAX_CHOICES = 200
MAX_GRID_ITEMS = 30
SHORT_TEXT_MAX = 1000
PARAGRAPH_MAX = 10000
PATTERN_MAX = 200

DEFAULT_ACCENT = "#1a49e0"
DEFAULT_SETTINGS = {
    "closed_message": "",
    "collect_emails": "off",  # off | input (respondent types it) | verified (signed-in account email)
    "require_sign_in": False,
    "limit_one_response": False,
    "allow_edit": False,
    "confirmation_message": "",
    "show_progress": True,
    "shuffle_questions": False,
    "public_link": True,
    "theme": {"accent": DEFAULT_ACCENT, "cover": ""},
}
# Ready-made cover images the builder offers (drawn by the frontend; "" = none).
# An uploaded banner replaces the chosen cover.
COVERS = ("", "accent", "waves", "dots", "lines", "sunrise", "hills", "ocean", "geo")
COLLECT_EMAILS = ("off", "input", "verified")
HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def full_settings(stored):
    """Stored settings merged over the defaults (old forms keep working when keys are added)."""
    out = {**DEFAULT_SETTINGS, **{k: v for k, v in (stored or {}).items() if k in DEFAULT_SETTINGS}}
    out["theme"] = {**DEFAULT_SETTINGS["theme"], **(out.get("theme") or {})}
    # Verified emails come from the respondent's account, so they must be signed in.
    if out["collect_emails"] == "verified":
        out["require_sign_in"] = True
    return out


def clean_settings(current, patch):
    """Validate a partial settings update and return the new stored settings."""
    if not isinstance(patch, dict):
        raise serializers.ValidationError({"settings": "Expected an object."})
    out = full_settings(current)
    errors = {}
    for key, value in patch.items():
        if key not in DEFAULT_SETTINGS:
            errors[key] = "Unknown setting."
        elif key in ("closed_message", "confirmation_message"):
            if not isinstance(value, str) or len(value) > 2000:
                errors[key] = "Use text of at most 2000 characters."
            else:
                out[key] = value.strip()
        elif key == "collect_emails":
            if value not in COLLECT_EMAILS:
                errors[key] = f"Use one of: {', '.join(COLLECT_EMAILS)}."
            else:
                out[key] = value
        elif key == "theme":
            if not isinstance(value, dict) or set(value) - {"accent", "cover"}:
                errors[key] = "Only the accent colour and cover can be set here."
            elif "accent" in value and not (isinstance(value["accent"], str) and HEX_COLOR.match(value["accent"])):
                errors[key] = "Use a colour like #1a49e0."
            elif "cover" in value and value["cover"] not in COVERS:
                errors[key] = "Unknown cover."
            else:
                out["theme"] = {**out["theme"], **{k: v.lower() for k, v in value.items()}}
        elif not isinstance(value, bool):
            errors[key] = "Expected true or false."
        else:
            out[key] = value
    if errors:
        raise serializers.ValidationError({"settings": errors})
    return full_settings(out)


# ---------------------------------------------------------------------------- builder document


def _text(value, field, max_len, errors, *, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        errors[field] = "Expected text."
        return ""
    value = value.strip()
    if len(value) > max_len:
        errors[field] = f"Use at most {max_len} characters."
    if required and not value:
        errors[field] = "This field may not be blank."
    return value


def _int(value, lo, hi):
    return isinstance(value, int) and not isinstance(value, bool) and lo <= value <= hi


def _uuid(value):
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError):
        return None


def _items(raw, field, errors, max_items, *, min_items=1):
    """[{id, label}] list: ids unique non-empty strings, labels non-blank and unique."""
    if not isinstance(raw, list) or not (min_items <= len(raw) <= max_items):
        errors[field] = f"Add between {min_items} and {max_items} items."
        return []
    out, seen_ids, seen_labels = [], set(), set()
    for item in raw:
        if not isinstance(item, dict):
            errors[field] = "Each item needs an id and a label."
            return []
        item_id = item.get("id")
        label = item.get("label")
        if not isinstance(item_id, str) or not (1 <= len(item_id) <= 40) or item_id in seen_ids:
            errors[field] = "Each item needs its own id."
            return []
        if not isinstance(label, str) or not label.strip() or len(label.strip()) > 300:
            errors[field] = "Every option needs a label (at most 300 characters)."
            return []
        if label.strip().casefold() in seen_labels:
            errors[field] = f"“{label.strip()}” is listed twice."
            return []
        seen_ids.add(item_id)
        seen_labels.add(label.strip().casefold())
        out.append({"id": item_id, "label": label.strip()})
    return out


# Patterns like (a+)+ or (a|aa)* can take exponential time in Python's re; refuse nested quantifiers.
_NESTED_QUANTIFIER = re.compile(r"\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)\s*[+*{]")


def check_pattern(pattern):
    if not isinstance(pattern, str) or not pattern or len(pattern) > PATTERN_MAX:
        return f"Enter a pattern of at most {PATTERN_MAX} characters."
    if _NESTED_QUANTIFIER.search(pattern) or re.search(r"\\[1-9]", pattern):
        return "This pattern is too complex (nested repeats or back-references are not allowed)."
    try:
        re.compile(pattern)
    except re.error:
        return "This is not a valid pattern."
    return None


def _validation(qtype, raw, errors):
    if raw in (None, {}):
        return {}
    if not isinstance(raw, dict):
        errors["validation"] = "Expected an object."
        return {}
    message = raw.get("message", "")
    if not isinstance(message, str) or len(message) > 300:
        errors["validation"] = "The error message is too long."
        return {}
    if qtype == T.CHECKBOXES:
        lo, hi = raw.get("min"), raw.get("max")
        if (lo is not None and not _int(lo, 0, MAX_CHOICES)) or (hi is not None and not _int(hi, 1, MAX_CHOICES)):
            errors["validation"] = "Use whole numbers for the selection limits."
        elif lo is not None and hi is not None and lo > hi:
            errors["validation"] = "The minimum is larger than the maximum."
        return {k: v for k, v in {"min": lo, "max": hi, "message": message.strip()}.items() if v not in (None, "")}

    kinds = ("email", "url", "number", "length", "regex") if qtype == T.SHORT_TEXT else ("length", "regex")
    if qtype not in (T.SHORT_TEXT, T.PARAGRAPH):
        errors["validation"] = "This question type has no validation rules."
        return {}
    kind = raw.get("kind")
    if kind in (None, ""):
        return {}
    if kind not in kinds:
        errors["validation"] = f"Use one of: {', '.join(kinds)}."
        return {}
    out = {"kind": kind}
    if message.strip():
        out["message"] = message.strip()
    if kind in ("number", "length"):
        lo, hi = raw.get("min"), raw.get("max")
        num = (int, float)
        ok = all(v is None or (isinstance(v, num) and not isinstance(v, bool)) for v in (lo, hi))
        if kind == "length":
            ok = ok and all(v is None or _int(v, 0, PARAGRAPH_MAX) for v in (lo, hi))
        if not ok:
            errors["validation"] = "Use numbers for the limits."
        elif lo is not None and hi is not None and lo > hi:
            errors["validation"] = "The minimum is larger than the maximum."
        else:
            out.update({k: v for k, v in {"min": lo, "max": hi}.items() if v is not None})
            if kind == "number" and raw.get("integer") is True:
                out["integer"] = True
    elif kind == "regex":
        problem = check_pattern(raw.get("pattern"))
        if problem:
            errors["validation"] = problem
        else:
            out["pattern"] = raw["pattern"]
    return out


def _options(qtype, raw, errors):
    raw = raw if isinstance(raw, dict) else {}
    if qtype in CHOICE_TYPES:
        return {"choices": _items(raw.get("choices"), "options", errors, MAX_CHOICES)}
    if qtype == T.LINEAR_SCALE:
        lo, hi = raw.get("min", 1), raw.get("max", 5)
        if not (_int(lo, 0, 1) and _int(hi, 2, 10)):
            errors["options"] = "The scale starts at 0 or 1 and ends between 2 and 10."
            return {}
        out = {"min": lo, "max": hi}
        for key in ("min_label", "max_label"):
            label = raw.get(key, "")
            if not isinstance(label, str) or len(label) > 100:
                errors["options"] = "Scale labels are at most 100 characters."
            elif label.strip():
                out[key] = label.strip()
        return out
    if qtype == T.GRID:
        rows = _items(raw.get("rows"), "options", errors, MAX_GRID_ITEMS)
        cols = _items(raw.get("columns"), "options", errors, MAX_GRID_ITEMS)
        return {"rows": rows, "columns": cols, "multiple": raw.get("multiple") is True}
    if qtype == T.FILE_UPLOAD:
        max_files = raw.get("max_files", 1)
        max_mb = raw.get("max_size_mb", 10)
        types = raw.get("types") or []
        if not _int(max_files, 1, 5):
            errors["options"] = "Allow between 1 and 5 files."
        elif not _int(max_mb, 1, 10):
            errors["options"] = "The size limit is between 1 and 10 MB."
        elif not isinstance(types, list) or any(t not in FILE_KINDS for t in types):
            errors["options"] = f"File types are: {', '.join(FILE_KINDS)}."
        return {"max_files": max_files, "max_size_mb": max_mb, "types": sorted(set(types)) if isinstance(types, list) else []}
    return {}


def _show_if(raw, earlier, errors):
    """A question's visibility rule, or None. A rule whose question was deleted, moved below it or
    changed type is dropped (not an error), so saving never gets stuck on it."""
    if raw in (None, {}):
        return None
    if not isinstance(raw, dict) or raw.get("op") not in CONDITION_OPS or not isinstance(raw.get("value"), str):
        errors["logic"] = "A visibility rule needs a question, a comparison and a value."
        return None
    value = raw["value"].strip()
    if not value or len(value) > 300:
        errors["logic"] = "Enter the value the rule compares with (at most 300 characters)."
        return None
    source = earlier.get(_uuid(raw.get("question")))
    if source is None or source[0] not in CONDITION_SOURCES:
        return None
    if source[0] in CHOICE_TYPES and value not in source[1]:
        return None  # the option it pointed at was removed
    return {"question": _uuid(raw["question"]), "op": raw["op"], "value": value}


def clean_document(doc):
    """Validate a builder document. Returns cleaned data or raises ValidationError with paths."""
    if not isinstance(doc, dict):
        raise serializers.ValidationError({"detail": "Expected an object."})
    errors = {}
    title = _text(doc.get("title"), "title", 200, errors, required=True)
    description = _text(doc.get("description"), "description", 5000, errors)
    sections_raw = doc.get("sections")
    if not isinstance(sections_raw, list) or not (1 <= len(sections_raw) <= MAX_SECTIONS):
        errors["sections"] = f"A form has between 1 and {MAX_SECTIONS} sections."
        raise serializers.ValidationError(errors)

    section_ids = []
    for s in sections_raw:
        sid = _uuid(s.get("id")) if isinstance(s, dict) else None
        if not sid or sid in section_ids:
            raise serializers.ValidationError({"sections": "Every section needs its own id."})
        section_ids.append(sid)
    targets = set(section_ids) | {"submit"}

    sections, question_ids, total = [], set(), 0
    earlier = {}  # question id -> (type, choice ids) of questions placed before the current one
    for si, s in enumerate(sections_raw):
        serr = {}
        go_to = s.get("go_to") or ""
        if go_to and go_to not in targets:
            serr["go_to"] = "Pick a section of this form."
        section = {
            "id": section_ids[si],
            "title": _text(s.get("title"), "title", 300, serr),
            "description": _text(s.get("description"), "description", 5000, serr),
            "go_to": go_to,
            "questions": [],
        }
        questions_raw = s.get("questions") or []
        if not isinstance(questions_raw, list):
            serr["questions"] = "Expected a list."
            questions_raw = []
        total += len(questions_raw)
        for qi, q in enumerate(questions_raw):
            qerr = {}
            q = q if isinstance(q, dict) else {}
            qid = _uuid(q.get("id"))
            if not qid or qid in question_ids:
                qerr["id"] = "Every question needs its own id."
            question_ids.add(qid)
            qtype = q.get("type")
            if qtype not in T.values:
                qerr["type"] = "Unknown question type."
                serr[f"questions.{qi}"] = qerr
                continue
            options = _options(qtype, q.get("options"), qerr)
            logic = {}
            raw_logic = q.get("logic") or {}
            routes = raw_logic.get("routes") if isinstance(raw_logic, dict) else None
            if routes:
                choice_ids = {c["id"] for c in options.get("choices", [])}
                if qtype not in ROUTABLE_TYPES or not isinstance(routes, dict):
                    qerr["logic"] = "Only multiple choice and dropdown questions can route to sections."
                elif any(k not in choice_ids or v not in targets for k, v in routes.items()):
                    qerr["logic"] = "A route points at an option or section that no longer exists."
                else:
                    logic = {"routes": {k: v for k, v in routes.items() if v}}
            show_if = _show_if(raw_logic.get("show_if") if isinstance(raw_logic, dict) else None, earlier, qerr)
            if show_if:
                logic["show_if"] = show_if
            if qid:
                earlier[qid] = (qtype, {c["id"] for c in options.get("choices", [])})
            if q.get("required") is not None and not isinstance(q.get("required"), bool):
                qerr["required"] = "Expected true or false."
            section["questions"].append(
                {
                    "id": qid,
                    "type": qtype,
                    "label": _text(q.get("label"), "label", 500, qerr),
                    "help_text": _text(q.get("help_text"), "help_text", 2000, qerr),
                    "required": q.get("required") is True,
                    "options": options,
                    "validation": _validation(qtype, q.get("validation"), qerr),
                    "logic": logic,
                }
            )
            if qerr:
                serr[f"questions.{qi}"] = qerr
        if serr:
            errors[f"sections.{si}"] = serr
        sections.append(section)
    if total > MAX_QUESTIONS:
        errors["sections"] = f"A form has at most {MAX_QUESTIONS} questions."
    if errors:
        raise serializers.ValidationError(errors)
    return {"title": title, "description": description, "sections": sections}
