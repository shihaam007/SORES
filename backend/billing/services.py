"""Xeerarka subscription-ka (la wadaago billing iyo institutions admin)."""

from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action

from .models import Payment, Plan, Subscription

S = Subscription.Status

# bartilmaameedka -> xaaladaha laga ogol yahay inay ka yimaadaan
TRANSITIONS = {
    # PENDING_PAYMENT -> ACTIVE: a plan picked on /onboarding, once its payment is confirmed.
    S.ACTIVE: {S.SUSPENDED, S.EXPIRED, S.PENDING_PAYMENT},
    S.SUSPENDED: {S.ACTIVE, S.TRIAL},
    S.CANCELLED: {
        S.ACTIVE, S.SUSPENDED, S.EXPIRED, S.TRIAL, S.PENDING_PAYMENT, S.PENDING_VERIFICATION, S.REJECTED,
    },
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
    if institution is not None:
        from .university import plan_kind
        if plan_kind(plan) != institution.kind and not (plan.slug == "institution" and plan.price is None):
            raise ValidationError({"plan": "This plan belongs to a different workspace type."})
    if plan.audience != want:
        raise ValidationError({"plan": f"This plan is for {plan.audience} accounts only."})
    if not plan.is_active:
        raise ValidationError({"plan": "This plan is not active."})


def period_price(plan, period):
    """
    Qiimaha muddada (month | year): `price` waa qiimaha `plan.interval`; `yearly_price` waa ikhtiyaar
    (qiimo-dhimis sannadle ah) qorshayaasha bille ah. None = muddadaas lama bixiyo.
    """
    if period == plan.interval:
        return plan.price
    if period == Plan.Interval.YEAR:
        return plan.yearly_price
    return None


def default_period_end(plan, start, period=None):
    if plan.is_free or plan.price is None:
        return None
    period = period or plan.interval
    return start + timedelta(days=365 if period == Plan.Interval.YEAR else 30)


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


# ------------------------------------------------------------------ self-service (onboarding)
# Qorshe lacag leh: subscription-ku wuxuu ahaanayaa "suspended" sababtan ilaa admin-ku xaqiijiyo lacagta.
AWAITING_PAYMENT = "awaiting_payment"
# Hababka qofku dooran karo (Stripe/manual waa admin oo keliya).
SELF_SERVICE_PROVIDERS = (Payment.Provider.WAAFI_EVC, Payment.Provider.ZAAD, Payment.Provider.SAHAL, Payment.Provider.CASH)


def is_awaiting_payment(sub):
    """A person's paid plan that waits for payment: picked on /onboarding (pending_payment, nothing paid yet)
    or picked on /plan with a payment reference (suspended + awaiting_payment). Universities have their own flow."""
    if sub.user_id and sub.status == S.PENDING_PAYMENT:
        return True
    return sub.status == S.SUSPENDED and sub.status_reason == AWAITING_PAYMENT


def my_subscription_summary(user):
    sub = current_subscription("user", user)
    if sub is None:
        return None
    pending = sub.payments.filter(status=Payment.Status.PENDING).order_by("-created_at").first()
    return {
        "id": str(sub.id),
        "plan": {
            "id": str(sub.plan_id), "slug": sub.plan.slug, "name": sub.plan.name,
            "price": None if sub.plan.price is None else str(sub.plan.price),
            "yearly_price": None if sub.plan.yearly_price is None else str(sub.plan.yearly_price),
            "currency": sub.plan.currency, "interval": sub.plan.interval, "is_free": sub.plan.is_free,
        },
        "billing_period": sub.billing_period or sub.plan.interval,
        "status": sub.status,
        "awaiting_payment": is_awaiting_payment(sub),
        "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
        "pending_payment": (
            {"provider": pending.provider, "reference": pending.reference,
             "amount": str(pending.amount), "currency": pending.currency}
            if pending else None
        ),
    }


def choose_plan(user, plan, *, billing_period="", provider="", reference="", request=None):
    """
    Qofka (arday / cilmi-baare) wuxuu doortaa qorshihiisa marka uu is-diiwaangeliyo.
    Bilaash: isla markiiba firfircoon. Lacag leh: 'awaiting payment' + lacag pending — waxba
    lama furo ilaa admin-ku calaamadeeyo lacagta 'paid' (activate_if_awaiting).
    """
    from accounts.models import User

    # Students, lecturers and researchers buy their own plan (also while in a university).
    if user.role not in (User.Role.STUDENT, User.Role.RESEARCHER, User.Role.LECTURER):
        raise ValidationError({"detail": "Your plan is managed by your university or the SORES team."})
    check_audience(plan, user=user)
    if plan.price is None:
        raise ValidationError({"plan": "This plan has custom pricing. Please contact us."})
    billing_period = billing_period or plan.interval
    amount = period_price(plan, billing_period)
    if not plan.is_free and (amount is None or amount <= 0):
        raise ValidationError({"billing_period": "This billing option is not available for this plan."})

    with transaction.atomic():
        current = (
            Subscription.objects.select_for_update().filter(user=user).exclude(status=S.CANCELLED).first()
        )
        if current is not None:
            if not is_awaiting_payment(current):
                raise ValidationError({"detail": "You already have a plan. Contact support to change it."})
            # (A plan picked on /onboarding has no payment yet: paying for that same plan is the next step.)
            if current.status == S.SUSPENDED and current.plan_id == plan.id and (
                current.billing_period or plan.interval
            ) == billing_period:
                raise ValidationError({"plan": "You have already requested this plan."})
            # Wuxuu beddelay go'aankiisa intii uu sugayay: codsigii hore waa la joojiyaa.
            current.payments.filter(status=Payment.Status.PENDING).update(
                status=Payment.Status.FAILED, note="Replaced by another plan choice before payment."
            )
            set_status(current, S.CANCELLED, actor=user, reason="Changed plan before payment.", request=request)

        if plan.is_free:
            return create_subscription(actor=user, plan=plan, user=user, request=request)

        if provider not in SELF_SERVICE_PROVIDERS:
            raise ValidationError({"provider": "Choose how you will pay."})
        now = timezone.now()
        sub = Subscription.objects.create(
            plan=plan, user=user, status=S.SUSPENDED, status_reason=AWAITING_PAYMENT, billing_period=billing_period,
            started_at=now, current_period_start=now, current_period_end=None,
        )
        payment = Payment.objects.create(
            subscription=sub, provider=provider, amount=amount, currency=plan.currency,
            status=Payment.Status.PENDING, reference=reference.strip()[:120],
            note="Submitted by the user at sign-up.", recorded_by=user,
        )
        log_action(user, "subscription.requested", sub, request=request, **_meta(sub),
                   amount=str(payment.amount), currency=payment.currency, provider=provider)
    return sub


def activate_if_awaiting(payment, *, actor, request=None):
    """Lacag la xaqiijiyay (paid) -> fur subscription-kii sugayay, bilow muddadiisa, oo ogeysii qofka."""
    from . import verification

    sub = payment.subscription
    if payment.status != Payment.Status.PAID or not is_awaiting_payment(sub):
        return None
    if verification.blocks_activation(sub):
        # Academic prices: paid, but the academic status is not verified yet. Verifying opens it.
        log_action(actor, "subscription.awaiting_verification", sub, request=request, **_meta(sub))
        return None
    set_status(sub, S.ACTIVE, actor=actor, reason="Payment confirmed.", request=request)
    now = timezone.now()
    sub.current_period_start = now
    sub.current_period_end = default_period_end(sub.plan, now, sub.billing_period or None)
    sub.save(update_fields=["current_period_start", "current_period_end", "updated_at"])
    if sub.user_id:
        from notifications.models import Notification
        from notifications.services import notify

        notify(sub.user, f"Your {sub.plan.name} plan is active", "Thank you — your payment was confirmed.",
               kind=Notification.Kind.ACCOUNT, link="/account")
    return sub


def start_onboarding_plan(user, key, account_type, period, *, request=None):
    """
    The plan picked on /onboarding (key and price checked against billing/catalog.py, never the browser).
    Free (Skip): active at once. Paid: pending_payment -- nothing is unlocked (is_entitled is False) and no
    payment is taken; the person pays later on /plan and an admin confirms it (activate_if_awaiting).
    """
    from . import catalog

    with transaction.atomic():
        current = Subscription.objects.select_for_update().filter(user=user).exclude(status=S.CANCELLED).first()
        if current is not None:
            if not is_awaiting_payment(current):
                return current  # already has a plan (e.g. given by an admin): keep it
            current.payments.filter(status=Payment.Status.PENDING).update(
                status=Payment.Status.FAILED, note="Replaced by another plan choice before payment."
            )
            set_status(current, S.CANCELLED, actor=user, reason="Changed plan before payment.", request=request)

        if key == catalog.FREE_SLUG:
            return create_subscription(actor=user, plan=catalog.free_plan(Plan), user=user, request=request)

        plan = catalog.ensure_plan(Plan, key, account_type)
        now = timezone.now()
        sub = Subscription.objects.create(
            plan=plan, user=user, status=S.PENDING_PAYMENT, billing_period=period,
            started_at=now, current_period_start=now, current_period_end=None,
        )
        log_action(user, "subscription.requested", sub, request=request, **_meta(sub),
                   amount=str(catalog.amount(key, account_type, period)), currency="USD",
                   billing_period=period, source="onboarding")
    return sub
