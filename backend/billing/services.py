"""Xeerarka subscription-ka (la wadaago billing iyo institutions admin)."""

from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action

from .models import Plan, Subscription

S = Subscription.Status

# bartilmaameedka -> xaaladaha laga ogol yahay inay ka yimaadaan
TRANSITIONS = {
    S.ACTIVE: {S.SUSPENDED, S.EXPIRED},
    S.SUSPENDED: {S.ACTIVE},
    S.CANCELLED: {S.ACTIVE, S.SUSPENDED, S.EXPIRED},
}
LOG_VERB = {S.ACTIVE: "activated", S.SUSPENDED: "suspended", S.CANCELLED: "cancelled"}


def owner_label(sub):
    return sub.institution.name if sub.institution_id else sub.user.email


def _meta(sub):
    return {
        "owner_type": "institution" if sub.institution_id else "user",
        "owner": owner_label(sub),
        "plan": sub.plan.name,
    }


def check_audience(plan, *, institution=None, user=None):
    want = Plan.Audience.INSTITUTION if institution is not None else Plan.Audience.INDIVIDUAL
    if plan.audience != want:
        raise ValidationError({"plan": f"This plan is for {plan.audience} accounts only."})
    if not plan.is_active:
        raise ValidationError({"plan": "This plan is not active."})


def default_period_end(plan, start):
    if plan.is_free or plan.price is None:
        return None
    return start + timedelta(days=365 if plan.interval == Plan.Interval.YEAR else 30)


def current_subscription(owner_field, owner):
    return Subscription.objects.filter(**{owner_field: owner}).exclude(status=S.CANCELLED).select_related("plan").first()


def create_subscription(*, actor, plan, user=None, institution=None, period_end=None, request=None):
    check_audience(plan, institution=institution, user=user)
    owner_field, owner = ("institution", institution) if institution is not None else ("user", user)
    if current_subscription(owner_field, owner):
        raise ValidationError({"detail": "This account already has a current subscription. Change its plan instead."})
    now = timezone.now()
    try:
        with transaction.atomic():
            sub = Subscription.objects.create(
                plan=plan, user=user, institution=institution, status=S.ACTIVE,
                started_at=now, current_period_start=now,
                current_period_end=period_end or default_period_end(plan, now),
            )
    except IntegrityError:
        raise ValidationError({"detail": "This account already has a current subscription."})
    log_action(actor, "subscription.created", sub, request=request, **_meta(sub))
    return sub


def set_status(sub, new_status, *, actor, reason="", request=None):
    if sub.status not in TRANSITIONS[new_status]:
        raise ValidationError({"detail": f"Cannot change a {sub.status} subscription to {new_status}."})
    previous = sub.status
    with transaction.atomic():
        sub.status = new_status
        sub.status_reason = reason
        if new_status == S.CANCELLED:
            sub.cancelled_at = timezone.now()
        sub.save(update_fields=["status", "status_reason", "cancelled_at", "updated_at"])
        log_action(
            actor, f"subscription.{LOG_VERB[new_status]}", sub, request=request,
            reason=reason, **{"from": previous, "to": new_status}, **_meta(sub),
        )
    return sub


def change_plan(sub, plan, *, actor, request=None):
    check_audience(plan, institution=sub.institution if sub.institution_id else None)
    if sub.plan_id == plan.id:
        raise ValidationError({"plan": "The subscription is already on this plan."})
    if sub.status == S.CANCELLED:
        raise ValidationError({"detail": "A cancelled subscription cannot be changed."})
    old = sub.plan.name
    sub.plan = plan
    sub.save(update_fields=["plan", "updated_at"])
    log_action(actor, "subscription.plan_changed", sub, request=request, **{"from": old, "to": plan.name}, **{
        k: v for k, v in _meta(sub).items() if k != "plan"
    })
    return sub
