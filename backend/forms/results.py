"""Representations sent to the frontend, the Summary tab's statistics, and the CSV / Excel exports."""

import csv
import io
from collections import Counter, defaultdict
from datetime import timedelta

from django.db.models import Count
from django.db.models.functions import TruncDate
from django.utils import timezone

from .access import monthly_quota, response_quota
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
    return {
        "id": str(resp.id),
        "status": resp.status,
        "respondent_email": resp.respondent_email,
        "respondent": {"id": str(user.id), "full_name": user.full_name} if user else None,
        "submitted_at": resp.submitted_at,
        "updated_at": resp.updated_at,
        "answers": answers,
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
    return {"total": total, "held": held, "quota": quota, "month_used": month_used, "timeline": timeline, "questions": out}


# ---------------------------------------------------------------------------- CSV export

FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value):
    """Spreadsheet apps run cells that start with = + - @ as formulas; prefix them so they stay text."""
    text = "" if value is None else str(value)
    return "'" + text if text.startswith(FORMULA_START) else text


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

    header = ["Submitted at"] + (["Email"] if with_email else [])
    columns = []  # (question, grid_row_id or None)
    for q in questions:
        label = q.label or "Untitled question"
        if q.type == T.GRID:
            for rid, rlabel in _labels(q, "rows").items():
                header.append(f"{label} [{rlabel}]")
                columns.append((q, rid))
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
        for q, rid in columns:
            if rid is not None:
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


__all__ = ["Form", "form_out", "response_out", "summary", "export_csv", "export_xlsx", "safe_cell", "form_public"]
