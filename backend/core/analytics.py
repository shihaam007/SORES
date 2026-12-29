"""
Website analytics for the Super Admin: per service, how many accounts opened it (Visitors) and how many
actually used it (Users). Users come from the records each service already keeps (forms, scripts, theses...)
plus "use" rows for services that keep none (chat, paper search, library files). Visitors come from the
small "visit" rows the app sends when a page of the service is opened. Nothing else is stored.
"""

import logging
from datetime import datetime, time, timedelta

from django.db import transaction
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


def _ids(qs, field, user_field, lo):
    if lo is not None:
        qs = qs.filter(**{f"{field}__gte": lo})
    return set(qs.exclude(**{f"{user_field}__isnull": True}).order_by().values_list(user_field, flat=True).distinct())


def _record_users(service, lo):
    """Accounts that created something in `service` since `lo` (None = all time), from existing records."""
    from forms.models import Form
    from research.models import LiteratureReview, PublicationRequest, ResearchProject, SavedPaper, Script
    from thesis.models import Thesis

    if service == "assistant":
        return _ids(LiteratureReview.objects.all(), "created_at", "owner_id", lo)
    if service == "forms":
        return _ids(Form.objects.all(), "created_at", "owner_id", lo)
    if service == "scripts":
        return _ids(Script.objects.all(), "created_at", "owner_id", lo)
    if service == "thesis":
        return _ids(Thesis.objects.all(), "created_at", "owner_id", lo)
    if service == "saved":
        return _ids(SavedPaper.objects.all(), "created_at", "user_id", lo)
    if service == "research":
        return _ids(ResearchProject.objects.all(), "created_at", "owner_id", lo)
    if service == "reviews":
        reqs = PublicationRequest.objects.all()
        return _ids(reqs, "supervisor_at", "supervisor_by_id", lo) | _ids(reqs, "decided_at", "decided_by_id", lo)
    return set()  # search, library: only "use" rows


def analytics(range_key):
    days = RANGES[range_key]
    since = _since(days)
    start, lo = since if since else (None, None)

    activity = ServiceActivity.objects.all()
    if start is not None:
        activity = activity.filter(day__gte=start)
    rows = {}
    for service, kind, user_id in activity.values_list("service", "kind", "user_id").distinct():
        rows.setdefault((service, kind), set()).add(user_id)

    first = ServiceActivity.objects.filter(kind=ServiceActivity.Kind.VISIT).order_by("day").values_list("day", flat=True).first()
    return {
        "range": range_key,
        "from": str(start) if start else None,
        "total_accounts": User.objects.exclude(status=User.Status.DELETED).count(),
        "tracking_since": str(first) if first else None,
        "services": [
            {
                "key": s,
                "visitors": len(rows.get((s, ServiceActivity.Kind.VISIT), set())),
                "users": len(_record_users(s, lo) | rows.get((s, ServiceActivity.Kind.USE), set())),
            }
            for s in SERVICES
        ],
    }
