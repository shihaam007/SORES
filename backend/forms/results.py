"""Representations sent to the frontend, the Summary tab's statistics, and the CSV / Excel exports."""

import csv
import io
import json
import re
from collections import Counter, defaultdict
from datetime import timedelta

from django.db.models import Count
from django.db.models.functions import TruncDate
from django.utils import timezone

from .access import monthly_quota, response_quota
from .answers import is_empty, is_visible
from .models import Form, FormQuestion, FormResponse
from .schema import full_settings
from .xlsx import build_xlsx

T = FormQuestion.Type


def question_out(q):
    return {
        "id": str(q.id),
        "type": q.type,
        "label": q.label,
        "help_text": q.help_text,
        "required": q.required,
        "options": q.options_json or {},
        "validation": q.validation_json or {},
        "logic": q.logic_json or {},
    }


def sections_out(form):
    sections = form.sections.prefetch_related("questions").order_by("order_index")
    return [
        {
            "id": str(s.id),
            "title": s.title,
            "description": s.description,
            "go_to": s.go_to,
            "questions": [question_out(q) for q in sorted(s.questions.all(), key=lambda q: q.order_index)],
        }
        for s in sections
    ]


def theme_out(form, settings):
    base = f"/public/forms/{form.share_slug}"
    v = int(form.updated_at.timestamp()) if form.updated_at else 0  # cache-buster after a new upload
    return {
        "accent": settings["theme"]["accent"],
        "cover": "" if form.banner else settings["theme"].get("cover", ""),
        "banner_url": f"{base}/banner?v={v}" if form.banner else None,
        "logo_url": f"{base}/logo?v={v}" if form.logo else None,
    }


def counts(form):
    by_status = dict(form.responses.values_list("status").annotate(n=Count("id")).values_list("status", "n"))
    return by_status.get(FormResponse.Status.VALID, 0), by_status.get(FormResponse.Status.HELD, 0)


def form_out(form, role, *, full=True):
    settings = full_settings(form.settings_json)
    valid, held = counts(form)
    out = {
        "id": str(form.id),
        "title": form.title,
        "description": form.description,
        "status": form.status,
        "share_slug": form.share_slug,
        "role": role,
        "owner": {"id": str(form.owner_id), "full_name": form.owner.full_name, "email": form.owner.email},
        "response_count": valid,
        "held_count": held,
        "response_quota": response_quota(form),
        "created_at": form.created_at,
        "updated_at": form.updated_at,
        "published_at": form.published_at,
    }
    if full:
        out.update(
            {
                "revision": form.revision,
                "settings": settings,
                "theme": theme_out(form, settings),
                "sections": sections_out(form),
            }
        )
    return out


def response_out(resp, files_by_response=None):
    answers = {}
    for a in resp.answers.all():
        qid = str(a.question_id)
        if a.file:
            entry = {"id": str(a.id), **(a.value_json or {}), "url": a.file_url()}
            answers.setdefault(qid, []).append(entry)
        else:
            answers[qid] = a.value_json
    user = resp.respondent_user
    meta = resp.metadata_json or {}
    screening = {k: meta[k] for k in ("consent", "background") if k in meta}
    return {
        "id": str(resp.id),
        "status": resp.status,
        "respondent_email": resp.respondent_email,
        "respondent": {"id": str(user.id), "full_name": user.full_name} if user else None,
        "submitted_at": resp.submitted_at,
        "updated_at": resp.updated_at,
        "answers": answers,
        # The consent gate's answers; null for responses sent before the gate existed.
        "screening": screening or None,
    }


# ---------------------------------------------------------------------------- summary


def _labels(q, key="choices"):
    return {c["id"]: c["label"] for c in (q.options_json or {}).get(key, [])}


def top_values(texts, limit=10):
    """Most frequent short answers, so a typed "District" can be counted like a choice.

    Answers are grouped ignoring case and extra spaces ("hodan", " Hodan ") and shown with
    the spelling most people used.
    """
    groups = defaultdict(Counter)
    for t in texts:
        clean = " ".join(t.split())
        if clean:
            groups[clean.casefold()][clean] += 1
    ranked = sorted(groups.values(), key=lambda c: (-sum(c.values()), c.most_common(1)[0][0].casefold()))
    return [{"label": c.most_common(1)[0][0], "count": sum(c.values())} for c in ranked[:limit]]


def summary(form):
    questions = list(FormQuestion.objects.filter(form=form).select_related("section").order_by("section__order_index", "order_index"))
    valid = form.responses.filter(status=FormResponse.Status.VALID)
    total = valid.count()
    answers = defaultdict(list)
    file_responses = defaultdict(set)  # a file question may have several files per response
    for rid, qid, value, has_file in valid.values_list("id", "answers__question_id", "answers__value_json", "answers__file"):
        if qid is None:
            continue
        if has_file:
            file_responses[qid].add(rid)
        else:
            answers[qid].append(value)

    since = timezone.localdate() - timedelta(days=29)
    per_day = dict(
        valid.filter(submitted_at__date__gte=since)
        .annotate(day=TruncDate("submitted_at"))
        .values("day")
        .annotate(n=Count("id"))
        .values_list("day", "n")
    )
    timeline = [{"date": (since + timedelta(days=i)).isoformat(), "count": per_day.get(since + timedelta(days=i), 0)} for i in range(30)]

    out = []
    for q in questions:
        vals = answers.get(q.id, [])
        item = {"question_id": str(q.id), "type": q.type, "label": q.label}
        if q.type in (T.MULTIPLE_CHOICE, T.DROPDOWN, T.CHECKBOXES):
            c = Counter()
            responded = 0
            for v in vals:
                picked = v if isinstance(v, list) else [v]
                responded += 1
                c.update(p for p in picked if isinstance(p, str))
            labels = _labels(q)
            item["answered"] = responded
            item["choices"] = [{"id": cid, "label": label, "count": c.get(cid, 0)} for cid, label in labels.items()]
        elif q.type == T.LINEAR_SCALE:
            opts = q.options_json or {}
            nums = [v for v in vals if isinstance(v, int) and not isinstance(v, bool)]
            c = Counter(nums)
            item["answered"] = len(nums)
            item["average"] = round(sum(nums) / len(nums), 2) if nums else None
            item["choices"] = [{"id": str(n), "label": str(n), "count": c.get(n, 0)} for n in range(opts.get("min", 1), opts.get("max", 5) + 1)]
        elif q.type == T.GRID:
            rows, cols = _labels(q, "rows"), _labels(q, "columns")
            cells = Counter()
            for v in vals:
                if isinstance(v, dict):
                    for r, picked in v.items():
                        for col in picked if isinstance(picked, list) else [picked]:
                            cells[(r, col)] += 1
            item["answered"] = len(vals)
            item["columns"] = [{"id": k, "label": v} for k, v in cols.items()]
            item["rows"] = [{"id": rid, "label": rl, "counts": [cells.get((rid, cid), 0) for cid in cols]} for rid, rl in rows.items()]
        elif q.type == T.FILE_UPLOAD:
            item["answered"] = len(file_responses.get(q.id, ()))
        elif q.type == T.GPS:
            points = [v for v in vals if isinstance(v, dict) and "lat" in v and "lng" in v]
            item["answered"] = len(points)
            item["points"] = points[-20:][::-1]  # latest first
        else:
            texts = [v for v in vals if isinstance(v, str)]
            item["answered"] = len(texts)
            item["recent"] = texts[-20:][::-1]
            if q.type == T.SHORT_TEXT:
                item["top"] = top_values(texts)
        out.append(item)
    _, held = counts(form)
    quota, month_used = monthly_quota(form.owner)
    # quota = the owner's monthly limit across all their forms; month_used = valid responses this month.
    return {"total": total, "held": held, "quota": quota, "month_used": month_used, "views": form.views_count, "timeline": timeline, "questions": out}


# ---------------------------------------------------------------------------- CSV export

FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value):
    """Spreadsheet apps run cells that start with = + - @ as formulas; prefix them so they stay text."""
    text = "" if value is None else str(value)
    return "'" + text if text.startswith(FORMULA_START) else text


GPS_PARTS = (("lat", "latitude"), ("lng", "longitude"), ("accuracy", "accuracy (m)"), ("captured_at", "time"))


def _render(q, value, files):
    if q.type == T.FILE_UPLOAD:
        return "; ".join(f.get("name", "file") for f in files)
    if value is None:
        return ""
    if q.type in (T.MULTIPLE_CHOICE, T.DROPDOWN):
        return _labels(q).get(value, value)
    if q.type == T.CHECKBOXES:
        labels = _labels(q)
        return "; ".join(labels.get(v, str(v)) for v in value) if isinstance(value, list) else str(value)
    return value


def export_table(form):
    """Header and rows of every valid response, shared by the CSV and Excel exports."""
    questions = list(FormQuestion.objects.filter(form=form).select_related("section").order_by("section__order_index", "order_index"))
    settings = full_settings(form.settings_json)
    with_email = settings["collect_emails"] != "off" or form.responses.exclude(respondent_email="").exists()

    # Consent gate (added later): columns only once some response has the answers.
    with_screening = form.responses.filter(metadata_json__has_key="background").exists()
    yes_no = {"yes": "Yes", "no": "No"}

    header = ["Submitted at"] + (["Email"] if with_email else []) + (["Consent", "Background in topic"] if with_screening else [])
    columns = []  # (question, grid_row_id or None)
    for q in questions:
        label = q.label or "Untitled question"
        if q.type == T.GRID:
            for rid, rlabel in _labels(q, "rows").items():
                header.append(f"{label} [{rlabel}]")
                columns.append((q, rid))
        elif q.type == T.GPS:
            for key, part in GPS_PARTS:
                header.append(f"{label} [{part}]")
                columns.append((q, f"gps:{key}"))
        else:
            header.append(label)
            columns.append((q, None))

    rows = []
    responses = form.responses.filter(status=FormResponse.Status.VALID).order_by("submitted_at").prefetch_related("answers")
    for resp in responses:
        values, files = {}, defaultdict(list)
        for a in resp.answers.all():
            if a.file:
                files[a.question_id].append(a.value_json or {})
            else:
                values[a.question_id] = a.value_json
        row = [timezone.localtime(resp.submitted_at).strftime("%Y-%m-%d %H:%M:%S")]
        if with_email:
            row.append(resp.respondent_email)
        if with_screening:
            meta = resp.metadata_json or {}
            row += [yes_no.get(meta.get("consent"), ""), yes_no.get(meta.get("background"), "")]
        for q, rid in columns:
            if q.type == T.GPS:
                point = values.get(q.id) if isinstance(values.get(q.id), dict) else {}
                part = point.get(rid[4:])
                row.append("" if part is None else part)
            elif rid is not None:
                cell = (values.get(q.id) or {}).get(rid) if isinstance(values.get(q.id), dict) else None
                cols = _labels(q, "columns")
                if isinstance(cell, list):
                    row.append("; ".join(cols.get(c, c) for c in cell))
                else:
                    row.append(cols.get(cell, cell) if cell else "")
            else:
                row.append(_render(q, values.get(q.id), files.get(q.id, [])))
        rows.append(row)
    return header, rows


def export_csv(form):
    header, rows = export_table(form)
    buf = io.StringIO()
    buf.write("\ufeff")  # BOM: Excel opens UTF-8 (Somali/Arabic text) correctly
    writer = csv.writer(buf, quoting=csv.QUOTE_MINIMAL, lineterminator="\r\n")
    writer.writerow([safe_cell(h) for h in header])
    for row in rows:
        writer.writerow([safe_cell(c) for c in row])
    return buf.getvalue()


def export_xlsx(form):
    """A real Excel workbook; cells are inline text, so nothing is ever run as a formula."""
    header, rows = export_table(form)
    return build_xlsx(header, rows, title=form.title)


# ---------------------------------------------------------------------------- SPSS-ready export
#
# A CSV with short variable names (Q1, Q2_1 ...) and numbers instead of option text, plus a JSON
# codebook that says what every variable and code means (and SPSS syntax that applies it).
# Choice options are coded 1..N in the builder's order. Checkboxes become one 0/1 variable per
# option. Missing values: -99 = not answered, -98 = not asked (hidden by a visibility rule or on
# a section the respondent's answers skipped).

NO_ANSWER, NOT_ASKED = -99, -98
MISSING_LABELS = {str(NO_ANSWER): "No answer", str(NOT_ASKED): "Not asked (skipped by logic or branching)"}


def _asked(sections, values):
    """Ids of the questions the respondent was shown, walking their path like check_submission."""
    by_id = {str(s.id): s for s in sections}
    index = {str(s.id): i for i, s in enumerate(sections)}
    answered, shown = {}, set()
    current = str(sections[0].id) if sections else None
    visited = set()
    while current and current not in visited:
        visited.add(current)
        target = None
        for q in by_id[current].qs:
            if not is_visible(q, answered):
                continue
            shown.add(q.id)
            v = values.get(q.id)
            if not is_empty(v):
                answered[str(q.id)] = v
                route = (q.logic_json or {}).get("routes", {}).get(v) if isinstance(v, str) else None
                target = route or target
        target = target or by_id[current].go_to or ""
        if target == "submit":
            break
        if target == "":
            nxt = index[current] + 1
            current = str(sections[nxt].id) if nxt < len(sections) else None
        else:
            current = target if target in by_id else None
    return shown


def _spss_label(text, limit=250):
    return re.sub(r"\s+", " ", text or "").strip()[:limit]


def export_spss(form):
    """(csv_text, codebook dict) of every valid response."""
    from .answers import section_order

    sections = section_order(form)
    questions = [q for s in sections for q in s.qs]
    settings = full_settings(form.settings_json)
    with_email = settings["collect_emails"] != "off" or form.responses.exclude(respondent_email="").exists()

    variables = [
        {"name": "response_no", "label": "Response number", "type": "numeric", "measure": "scale"},
        {"name": "submitted_at", "label": "Submitted at (YYYY-MM-DD HH:MM:SS)", "type": "string", "measure": "nominal"},
    ]
    if with_email:
        variables.append({"name": "email", "label": "Respondent email", "type": "string", "measure": "nominal"})
    columns = []  # (variable, question, getter(value) -> cell)

    def add(var, q, get):
        var = {**var, "question_id": str(q.id), "missing_values": [NO_ANSWER, NOT_ASKED]}
        variables.append(var)
        columns.append((var, q, get))

    for n, q in enumerate(questions, start=1):
        name, label = f"Q{n}", _spss_label(q.label or "Untitled question")
        if q.type in (T.MULTIPLE_CHOICE, T.DROPDOWN):
            codes = {cid: i for i, cid in enumerate(_labels(q), start=1)}
            add({"name": name, "label": label, "type": "numeric", "measure": "nominal",
                 "values": {str(i): lab for i, lab in enumerate(_labels(q).values(), start=1)}},
                q, lambda v, codes=codes: codes.get(v, NO_ANSWER))
        elif q.type == T.CHECKBOXES:
            for i, (cid, clabel) in enumerate(_labels(q).items(), start=1):
                add({"name": f"{name}_{i}", "label": _spss_label(f"{label}: {clabel}"), "type": "numeric",
                     "measure": "nominal", "values": {"0": "Not selected", "1": "Selected"}},
                    q, lambda v, cid=cid: 1 if isinstance(v, list) and cid in v else 0)
        elif q.type == T.LINEAR_SCALE:
            opts = q.options_json or {}
            values = {str(opts.get("min", 1)): opts.get("min_label", ""), str(opts.get("max", 5)): opts.get("max_label", "")}
            add({"name": name, "label": label, "type": "numeric", "measure": "ordinal",
                 "values": {k: v for k, v in values.items() if v}}, q, lambda v: v)
        elif q.type == T.GRID:
            cols = _labels(q, "columns")
            codes = {cid: i for i, cid in enumerate(cols, start=1)}
            multiple = (q.options_json or {}).get("multiple", False)
            for i, (rid, rlabel) in enumerate(_labels(q, "rows").items(), start=1):
                if multiple:  # several columns per row: keep the column codes as text, e.g. "1;3"
                    add({"name": f"{name}_{i}", "label": _spss_label(f"{label} [{rlabel}]"), "type": "string", "measure": "nominal",
                         "values": {str(c): lab for c, lab in enumerate(cols.values(), start=1)}},
                        q, lambda v, rid=rid, codes=codes: ";".join(str(codes[c]) for c in (v or {}).get(rid, []) if c in codes) or NO_ANSWER)
                else:
                    add({"name": f"{name}_{i}", "label": _spss_label(f"{label} [{rlabel}]"), "type": "numeric", "measure": "nominal",
                         "values": {str(c): lab for c, lab in enumerate(cols.values(), start=1)}},
                        q, lambda v, rid=rid, codes=codes: codes.get((v or {}).get(rid), NO_ANSWER))
        elif q.type == T.GPS:
            for key, suffix, kind in (("lat", "lat", "numeric"), ("lng", "lng", "numeric"), ("accuracy", "acc", "numeric"), ("captured_at", "time", "string")):
                add({"name": f"{name}_{suffix}", "label": _spss_label(f"{label} ({dict(GPS_PARTS)[key]})"), "type": kind,
                     "measure": "scale" if kind == "numeric" else "nominal"},
                    q, lambda v, key=key: (v or {}).get(key, NO_ANSWER) if isinstance(v, dict) else NO_ANSWER)
        elif q.type == T.FILE_UPLOAD:
            add({"name": name, "label": _spss_label(f"{label} (number of files)"), "type": "numeric", "measure": "scale"},
                q, lambda v: v)  # filled with the file count below
        else:
            numeric = q.type == T.SHORT_TEXT and (q.validation_json or {}).get("kind") == "number"
            add({"name": name, "label": label, "type": "numeric" if numeric else "string",
                 "measure": "scale" if numeric else "nominal"},
                q, (lambda v: float(v) if _is_float(v) else NO_ANSWER) if numeric else (lambda v: v))

    rows = []
    responses = form.responses.filter(status=FormResponse.Status.VALID).order_by("submitted_at").prefetch_related("answers")
    for n, resp in enumerate(responses, start=1):
        values, file_counts = {}, Counter()
        for a in resp.answers.all():
            if a.file:
                file_counts[a.question_id] += 1
            else:
                values[a.question_id] = a.value_json
        asked = _asked(sections, {**values, **{qid: [1] * c for qid, c in file_counts.items()}})
        row = [n, timezone.localtime(resp.submitted_at).strftime("%Y-%m-%d %H:%M:%S")]
        if with_email:
            row.append(safe_cell(resp.respondent_email))
        for var, q, get in columns:
            v = file_counts.get(q.id) if q.type == T.FILE_UPLOAD else values.get(q.id)
            if is_empty(v):
                row.append(NO_ANSWER if q.id in asked else NOT_ASKED)
                continue
            cell = get(v)
            if isinstance(cell, float) and cell.is_integer():
                cell = int(cell)
            row.append(safe_cell(cell) if isinstance(cell, str) else cell)
        rows.append(row)

    buf = io.StringIO()
    buf.write("\ufeff")  # BOM: Excel and SPSS read UTF-8 (Somali/Arabic text) correctly
    writer = csv.writer(buf, quoting=csv.QUOTE_MINIMAL, lineterminator="\r\n")
    writer.writerow([v["name"] for v in variables])
    writer.writerows(rows)
    codebook = {
        "form": form.title,
        "generated_at": timezone.now().isoformat(timespec="seconds"),
        "responses": len(rows),
        "data_file": f"form-{form.id}-spss.csv",
        "missing_values": MISSING_LABELS,
        "variables": variables,
        "spss_syntax": _spss_syntax(variables),
    }
    return buf.getvalue(), codebook


def _is_float(v):
    try:
        float(v)
        return True
    except (TypeError, ValueError):
        return False


def _spss_syntax(variables):
    """SPSS commands that label the variables and codes once the CSV is opened."""
    quote = lambda s: "'" + str(s).replace("'", "''") + "'"
    lines = ["VARIABLE LABELS"]
    lines += [f"  {v['name']} {quote(v['label'])}" for v in variables]
    lines[-1] += "."
    labelled = [v for v in variables if v.get("values") and v["type"] == "numeric"]
    if labelled:
        lines.append("VALUE LABELS")
        for v in labelled:
            pairs = " ".join(f"{k} {quote(lab)}" for k, lab in v["values"].items())
            lines.append(f"  /{v['name']} {pairs} {NO_ANSWER} {quote(MISSING_LABELS[str(NO_ANSWER)])} {NOT_ASKED} {quote(MISSING_LABELS[str(NOT_ASKED)])}")
        lines[-1] += "."
    numeric = [v["name"] for v in variables if v.get("missing_values") and v["type"] == "numeric"]
    if numeric:
        lines.append(f"MISSING VALUES {' '.join(numeric)} ({NO_ANSWER}, {NOT_ASKED}).")
    measures = {}
    for v in variables:
        measures.setdefault(v["measure"].upper(), []).append(v["name"])
    lines.append("VARIABLE LEVEL " + " /".join(f"{' '.join(names)} ({m})" for m, names in measures.items()) + ".")
    return "\n".join(lines) + "\n"


def form_public(form, settings, *, preview):
    return {
        "title": form.title,
        "description": form.description,
        "status": form.status,
        "preview": preview,
        "theme": theme_out(form, settings),
        "settings": {
            k: settings[k]
            for k in ("collect_emails", "require_sign_in", "limit_one_response", "allow_edit", "show_progress", "shuffle_questions")
        },
        "sections": sections_out(form),
    }


__all__ = ["Form", "form_out", "response_out", "summary", "export_csv", "export_xlsx", "export_spss", "safe_cell", "form_public"]
