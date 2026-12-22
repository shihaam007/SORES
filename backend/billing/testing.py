"""Test helper: give someone a paid, running catalog plan (free / plus / pro / scale)."""

from django.utils import timezone

from . import catalog
from .models import Plan, Subscription


def give_plan(user, tier, account_type="academic", **row_changes):
    """An active subscription on the catalog plan `tier`; row_changes edit that Plan row (e.g. limits)."""
    plan = catalog.free_plan(Plan) if tier == "free" else catalog.ensure_plan(Plan, tier, account_type)
    for k, v in row_changes.items():
        setattr(plan, k, v)
    if row_changes:
        plan.save()
    Subscription.objects.filter(user=user).exclude(status="cancelled").update(status="cancelled")
    now = timezone.now()
    return Subscription.objects.create(plan=plan, user=user, status="active", started_at=now, current_period_start=now)
