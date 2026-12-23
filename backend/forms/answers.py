"""Server-side checks of a submission: the section path the respondent took, required answers,
validation rules, and uploaded files. The public page runs the same checks first, but only
these count.

Answer value shapes (stored in FormResponseAnswer.value_json):
    short_text, paragraph       "text"
    multiple_choice, dropdown   "choice_id"
    checkboxes                  ["choice_id", ...]
    linear_scale                3
    grid                        {"row_id": "col_id"}  or  {"row_id": ["col_id", ...]} when multiple
    date / time                 "2026-12-21" / "14:30"
    file_upload                 one row per file, value {"name": ..., "size": ...} plus the file
    gps                         {"lat": 2.04, "lng": 45.31, "accuracy": 12.5, "captured_at": "2026-12-24T09:30:00Z"}

Questions hidden by their visibility rule (logic.show_if, see schema.py) are skipped: never
required, and any answer sent for them is dropped.
"""

import math
import re
from datetime import date, datetime

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator, validate_email

from .files import check_answer_file, display_name
from .models import FormQuestion
from .schema import PARAGRAPH_MAX, SHORT_TEXT_MAX

T = FormQuestion.Type
REQUIRED = "This question is required."
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
MAX_FILES_PER_SUBMISSION = 20


def is_empty(value):
    return value is None or value == "" or value == [] or value == {}


def _check_text(q, value):
    if not isinstance(value, str):
        return None, "Enter text."
    value = value.strip()
    limit = SHORT_TEXT_MAX if q.type == T.SHORT_TEXT else PARAGRAPH_MAX
    if len(value) > limit:
        return None, f"Use at most {limit} characters."
    if not value:
        return "", None
    rule = q.validation_json or {}
    kind = rule.get("kind")
    custom = rule.get("message")
    if kind == "email":
        try:
            validate_email(value)
        except DjangoValidationError:
            return None, custom or "Enter a valid email address."
    elif kind == "url":
        try:
            URLValidator(schemes=["http", "https"])(value)
        except DjangoValidationError:
            return None, custom or "Enter a valid link (https://…)."
    elif kind == "number":
        try:
            number = float(value)
        except ValueError:
            return None, custom or "Enter a number."
        if number != number or number in (float("inf"), float("-inf")):
            return None, custom or "Enter a number."
        if rule.get("integer") and not number.is_integer():
            return None, custom or "Enter a whole number."
        if ("min" in rule and number < rule["min"]) or ("max" in rule and number > rule["max"]):
            return None, custom or _range_message(rule, "Enter a number")
    elif kind == "length":
        if ("min" in rule and len(value) < rule["min"]) or ("max" in rule and len(value) > rule["max"]):
            return None, custom or _range_message(rule, "Use a length", unit=" characters")
    elif kind == "regex":
        try:
            if not re.fullmatch(rule.get("pattern", ""), value):
                return None, custom or "The answer is not in the expected format."
        except re.error:
            pass  # patterns are checked when saved; a stale bad one must not block respondents
    return value, None


def _range_message(rule, prefix, unit=""):
    if "min" in rule and "max" in rule:
        return f"{prefix} between {rule['min']} and {rule['max']}{unit}."
    if "min" in rule:
        return f"{prefix} of at least {rule['min']}{unit}."
    return f"{prefix} of at most {rule['max']}{unit}."


def _choice_ids(q, key="choices"):
    return [c["id"] for c in (q.options_json or {}).get(key, [])]


def check_value(q, value):
    """(clean_value, error). clean_value is None/'' when unanswered."""
    if is_empty(value):
        return None, None
    if q.type in (T.SHORT_TEXT, T.PARAGRAPH):
        return _check_text(q, value)
    if q.type in (T.MULTIPLE_CHOICE, T.DROPDOWN):
        if not isinstance(value, str) or value not in _choice_ids(q):
            return None, "Pick one of the options."
        return value, None
    if q.type == T.CHECKBOXES:
        ids = _choice_ids(q)
        if not isinstance(value, list) or any(v not in ids for v in value) or len(set(value)) != len(value):
            return None, "Pick from the options."
        value = [i for i in ids if i in value]  # keep the builder's order
        rule = q.validation_json or {}
        lo, hi = rule.get("min"), rule.get("max")
        if (lo is not None and len(value) < lo) or (hi is not None and len(value) > hi):
            if lo is not None and lo == hi:
                default = f"Select exactly {lo}."
            elif lo is not None and hi is not None:
                default = f"Select between {lo} and {hi}."
            elif lo is not None:
                default = f"Select at least {lo}."
            else:
                default = f"Select at most {hi}."
            return None, rule.get("message") or default
        return value, None
    if q.type == T.LINEAR_SCALE:
        opts = q.options_json or {}
        lo, hi = opts.get("min", 1), opts.get("max", 5)
        if not isinstance(value, int) or isinstance(value, bool) or not lo <= value <= hi:
            return None, f"Pick a value from {lo} to {hi}."
        return value, None
    if q.type == T.GRID:
        rows, cols = _choice_ids(q, "rows"), _choice_ids(q, "columns")
        multiple = (q.options_json or {}).get("multiple", False)
        if not isinstance(value, dict) or any(k not in rows for k in value):
            return None, "Answer the grid rows."
        out = {}
        for row in rows:
            cell = value.get(row)
            if is_empty(cell):
                continue
            if multiple:
                if not isinstance(cell, list) or any(c not in cols for c in cell):
                    return None, "Pick from the columns."
                out[row] = [c for c in cols if c in cell]
            else:
                if cell not in cols:
                    return None, "Pick one column per row."
                out[row] = cell
        if q.required and len(out) < len(rows):
            return None, "Answer every row."
        return out or None, None
    if q.type == T.DATE:
        try:
            if not isinstance(value, str) or not DATE_RE.match(value):
                raise ValueError
            date.fromisoformat(value)
        except ValueError:
            return None, "Enter a valid date."
        return value, None
    if q.type == T.TIME:
        if not isinstance(value, str) or not TIME_RE.match(value):
            return None, "Enter a valid time."
        return value, None
    if q.type == T.GPS:
        return _check_gps(value)
    return None, "This answer cannot be read."


def _number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _check_gps(value):
    bad = None, "Capture the location again."
    if not isinstance(value, dict):
        return bad
    lat, lng, acc = value.get("lat"), value.get("lng"), value.get("accuracy")
    if not (_number(lat) and _number(lng) and -90 <= lat <= 90 and -180 <= lng <= 180):
        return bad
    if acc is not None and not (_number(acc) and 0 <= acc <= 1_000_000):
        return bad
    captured = value.get("captured_at")
    if captured is not None:
        try:
            if not isinstance(captured, str) or len(captured) > 40:
                raise ValueError
            datetime.fromisoformat(captured.replace("Z", "+00:00"))
        except ValueError:
            return bad
    out = {"lat": round(float(lat), 7), "lng": round(float(lng), 7)}
    if acc is not None:
        out["accuracy"] = round(float(acc), 1)
    if captured:
        out["captured_at"] = captured
    return out, None


def _norm(v):
    return str(v).strip().casefold()


def is_visible(q, answered):
    """Does the question's visibility rule hold? `answered` = {question id: clean value} so far.
    Same rule as isVisible() in frontend/src/lib/forms-logic.ts."""
    rule = (q.logic_json or {}).get("show_if")
    if not rule:
        return True
    value = answered.get(rule.get("question"))
    target, op = _norm(rule.get("value", "")), rule.get("op")
    if isinstance(value, list):
        items = [_norm(v) for v in value]
        equal = items == [target]
        includes = target in items
    elif is_empty(value):
        equal = includes = False
    else:
        equal = _norm(value) == target
        includes = target in _norm(value)
    if op == "equals":
        return equal
    if op == "not_equals":
        return not equal
    if op == "includes":
        return includes
    return True


def section_order(form):
    sections = list(form.sections.prefetch_related("questions").order_by("order_index"))
    for s in sections:
        s.qs = sorted(s.questions.all(), key=lambda q: q.order_index)
    return sections


def check_submission(sections, answers, uploads, kept_files=None):
    """Walk the respondent's path and check every answer on it.

    answers:     {question_id: raw value}           (from JSON)
    uploads:     {question_id: [UploadedFile, ...]}  (new files)
    kept_files:  {question_id: [FormResponseAnswer]} (files of the response being edited)
    Returns (values, files, errors): values {question: clean value}, files {question: (kept, new)}.
    """
    kept_files = kept_files or {}
    if not isinstance(answers, dict):
        return {}, {}, {"answers": "Expected an object."}
    if sum(len(v) for v in uploads.values()) > MAX_FILES_PER_SUBMISSION:
        return {}, {}, {"answers": f"Upload at most {MAX_FILES_PER_SUBMISSION} files."}

    by_id = {str(s.id): s for s in sections}
    index = {str(s.id): i for i, s in enumerate(sections)}
    values, files, errors = {}, {}, {}
    answered = {}  # question id -> clean value, for the visibility rules of later questions
    current = str(sections[0].id) if sections else None
    visited = set()
    while current and current not in visited:
        visited.add(current)
        section = by_id[current]
        target = None
        for q in section.qs:
            qid = str(q.id)
            if not is_visible(q, answered):
                continue  # hidden: not required, its answer is dropped
            if q.type == T.FILE_UPLOAD:
                error = _check_files(q, answers.get(qid), uploads.get(qid, []), kept_files.get(qid, []), files)
            else:
                clean, error = check_value(q, answers.get(qid))
                if error is None and is_empty(clean) and q.required:
                    error = REQUIRED
                if error is None and not is_empty(clean):
                    values[q] = clean
                    answered[qid] = clean
                    route = (q.logic_json or {}).get("routes", {}).get(clean) if isinstance(clean, str) else None
                    if route:
                        target = route
            if error:
                errors[qid] = error
        target = target or section.go_to or ""
        if target == "submit":
            break
        if target == "":
            nxt = index[current] + 1
            current = str(sections[nxt].id) if nxt < len(sections) else None
        else:
            current = target if target in by_id else None
    return values, files, errors


def _check_files(q, raw_keep, new_files, existing, files_out):
    opts = q.options_json or {}
    existing_by_id = {str(a.id): a for a in existing}
    keep_ids = raw_keep if isinstance(raw_keep, list) else []
    kept = [existing_by_id[i] for i in keep_ids if isinstance(i, str) and i in existing_by_id]
    total = len(kept) + len(new_files)
    if total == 0:
        return REQUIRED if q.required else None
    if total > opts.get("max_files", 1):
        return f"Upload at most {opts.get('max_files', 1)} file(s)."
    for f in new_files:
        try:
            check_answer_file(f, kinds=opts.get("types"), max_mb=opts.get("max_size_mb", 10))
        except Exception as exc:  # serializers.ValidationError
            detail = getattr(exc, "detail", None)
            return str(detail[0]) if isinstance(detail, list) and detail else f"{display_name(f.name)}: not accepted."
    files_out[q] = (kept, new_files)
    return None
