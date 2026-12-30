"""
Website analytics for the Super Admin: per service, how many accounts opened it (Visitors) and how many
actually used it (Users). Users come from the records each service already keeps (forms, scripts, theses...)
plus "use" rows for services that keep none (chat, paper search, library files). Visitors come from the
small "visit" rows the app sends when a page of the service is opened. Nothing else is stored.
"""

import logging
from datetime import datetime, time, timedelta

from django.db import transaction
from django.db.models import Count, Max
from django.utils import timezone

from accounts.models import User

from .models import ServiceActivity

log = logging.getLogger(__name__)

# The services of the user sidebar, in sidebar order.
SERVICES = ("assistant", "search", "forms", "scripts", "thesis", "saved", "research", "reviews", "library")
RANGES = {"7": 7, "30": 30, "all": None}


def record(user, service, kind=ServiceActivity.Kind.USE):
    """Note that `user` opened/used `service` today. Never raises: analytics must not break a page."""
    if service not in SERVICES or not getattr(user, "is_authenticated", False):
        return
    try:
        with transaction.atomic():
            ServiceActivity.objects.bulk_create(
                [ServiceActivity(user=user, service=service, kind=kind, day=timezone.localdate())],
                ignore_conflicts=True,
            )
    except Exception:  # noqa: BLE001 — tracking is best effort
        log.warning("analytics: could not record %s %s", service, kind, exc_info=True)


def _since(days):
    if days is None:
        return None
    start = timezone.localdate() - timedelta(days=days - 1)
    return start, datetime.combine(start, time.min, timezone.get_current_timezone())


def _stats(qs, field, user_field, lo):
    """{user id: (number of records, latest `field`)} for the records since `lo` (None = all time)."""
    if lo is not None:
        qs = qs.filter(**{f"{field}__gte": lo})
    rows = qs.exclude(**{f"{user_field}__isnull": True}).order_by().values(user_field).annotate(n=Count("id"), last=Max(field))
    return {r[user_field]: (r["n"], r["last"]) for r in rows}


def _record_stats(service, lo):
    """Accounts that created something in `service` since `lo`, from the records the service already keeps."""
    from forms.models import Form
    from research.models import LiteratureReview, PublicationRequest, ResearchProject, SavedPaper, Script
    from thesis.models import Thesis

    if service == "reviews":
        reqs = PublicationRequest.objects.all()
        merged = _stats(reqs, "supervisor_at", "supervisor_by_id", lo)
        for uid, (n, last) in _stats(reqs, "decided_at", "decided_by_id", lo).items():
            m = merged.get(uid)
            merged[uid] = (n + m[0], max((x for x in (last, m[1]) if x), default=None)) if m else (n, last)
        return merged
    sources = {
        "assistant": (LiteratureReview, "owner_id"),
        "forms": (Form, "owner_id"),
        "scripts": (Script, "owner_id"),
        "thesis": (Thesis, "owner_id"),
        "saved": (SavedPaper, "user_id"),
        "research": (ResearchProject, "owner_id"),
    }
    if service not in sources:
        return {}  # search, library: only "use" rows
    model, user_field = sources[service]
    return _stats(model.objects.all(), "created_at", user_field, lo)


def _service_users(service, start, lo):
    """{user id: {"count": n or None, "last": date}}: the accounts behind the Users number of `service`.

    count = records created, known only when all of the account's use comes from records; a "use" row
    says only that the account used the service on that day, so then the count is unknown (None).
    """
    use = ServiceActivity.objects.filter(service=service, kind=ServiceActivity.Kind.USE)
    if start is not None:
        use = use.filter(day__gte=start)
    use_last = {r["user_id"]: r["last"] for r in use.order_by().values("user_id").annotate(last=Max("day"))}
    out = {}
    for uid, (n, last) in _record_stats(service, lo).items():
        out[uid] = {"count": n, "last": timezone.localtime(last).date() if last else None}
    for uid, day in use_last.items():
        prev = out.get(uid)
        last = max(day, prev["last"]) if prev and prev["last"] else day
        out[uid] = {"count": None, "last": last}
    return out


def _range(range_key):
    since = _since(RANGES[range_key])
    return since if since else (None, None)


def analytics(range_key):
    start, lo = _range(range_key)

    visits = ServiceActivity.objects.filter(kind=ServiceActivity.Kind.VISIT)
    if start is not None:
        visits = visits.filter(day__gte=start)
    visitors = {}
    for service, user_id in visits.order_by().values_list("service", "user_id").distinct():
        visitors.setdefault(service, set()).add(user_id)

    first = ServiceActivity.objects.filter(kind=ServiceActivity.Kind.VISIT).order_by("day").values_list("day", flat=True).first()
    return {
        "range": range_key,
        "from": str(start) if start else None,
        "total_accounts": User.objects.exclude(status=User.Status.DELETED).count(),
        "tracking_since": str(first) if first else None,
        "services": [
            {"key": s, "visitors": len(visitors.get(s, set())), "users": len(_service_users(s, start, lo))}
            for s in SERVICES
        ],
    }


def service_users(service, range_key):
    """The people counted in a service's Users number, newest use first (same data, same range)."""
    start, lo = _range(range_key)
    stats = _service_users(service, start, lo)
    people = {u.pk: u for u in User.objects.filter(pk__in=stats).only("id", "full_name", "email")}
    rows = [
        {
            "id": str(uid),
            "name": (people[uid].full_name or "").strip() if uid in people else "",
            "email": people[uid].email if uid in people else "",
            "last_used": str(st["last"]) if st["last"] else None,
            "count": st["count"],
        }
        for uid, st in stats.items()
    ]
    rows.sort(key=lambda r: ((r["name"] or r["email"]).lower()))
    rows.sort(key=lambda r: r["last_used"] or "", reverse=True)
    return {"service": service, "range": range_key, "count": len(rows), "users": rows}
