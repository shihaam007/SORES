"""
Self-service checkout for a person's own plan (Plus / Pro / Scale).

Flow: pick a plan (onboarding or /plan) -> subscription `pending_payment` (nothing unlocked) ->
/checkout: choose a method -> Payment `pending` with our own unique reference -> WaafiPay's hosted page
-> the server confirms (HPP_GETTRANINFO or a signed webhook) -> Payment `paid` -> subscription `active`.
Bank / cash transfers stay `pending` until a Super Admin confirms them (admin/payments approve).

Never trusted: the browser, the amount it shows, or the gateway's redirect back. Amounts come from
billing/catalog.py (or the Plan row), and a payment counts only when the gateway confirms the same
amount and currency.
"""

import re
import secrets
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action
from core.registry import get_setting

from . import catalog, gateways, verification
from .models import Payment, Plan, Subscription
from .services import (
    S, _meta, create_subscription, is_awaiting_payment, period_price, set_status,
)

P = Payment.Status

# Checkout methods, in the order people see them. kind: wallet / card go through WaafiPay; manual
# is a bank or cash transfer a Super Admin confirms by hand.
METHODS = {
    "evc_plus": {"provider": Payment.Provider.WAAFI_EVC, "kind": "wallet"},
    "zaad": {"provider": Payment.Provider.ZAAD, "kind": "wallet"},
    "sahal": {"provider": Payment.Provider.SAHAL, "kind": "wallet"},
    "card": {"provider": Payment.Provider.CARD, "kind": "card"},
    "bank": {"provider": Payment.Provider.CASH, "kind": "manual"},
}
MAX_SEATS = 1000
# A started online payment is reused (same page) for this long instead of opening a second one.
REUSE_FOR = timedelta(minutes=15)
# How often a status check may ask the gateway again for the same payment.
CHECK_EVERY = timedelta(seconds=5)


# ------------------------------------------------------------------ methods
def disabled_methods():
    return {m.strip() for m in (get_setting("disabled_payment_methods") or "").split(",") if m.strip()}


def method_states(gateway=None):
    """[{key, kind, enabled (admin switch), available, reason}] — reason: disabled | not_configured."""
    gw = gateway or gateways.waafipay()
    off = disabled_methods()
    out = []
    for key, m in METHODS.items():
        reason = ""
        if key in off:
            reason = "disabled"
        elif m["kind"] == "wallet" and not gw.configured:
            reason = "not_configured"
        elif m["kind"] == "card" and not gw.cards_enabled:
            reason = "not_configured"
        out.append({"key": key, "kind": m["kind"], "enabled": key not in off, "available": not reason, "reason": reason})
    return out


def set_disabled_methods(keys, *, actor, request=None):
    from core.models import SystemSetting
    from core.registry import clear_cache

    unknown = set(keys) - set(METHODS)
    if unknown:
        raise ValidationError({"disabled": f"Unknown method(s): {', '.join(sorted(unknown))}."})
    before = disabled_methods()
    value = ",".join(k for k in METHODS if k in keys)
    SystemSetting.objects.update_or_create(key="disabled_payment_methods", defaults={"value": value})
    clear_cache()
    log_action(actor, "payment_methods.changed", None, request=request,
               disabled=sorted(keys), enabled=sorted(before - set(keys)), turned_off=sorted(set(keys) - before))


def normalize_phone(raw):
    """A wallet number in full international form without + (what WaafiPay wants), e.g. 252611234567."""
    digits = re.sub(r"[\s\-()]", "", raw or "")
    if digits.startswith("+"):
        digits = digits[1:]
    elif digits.startswith("00"):
        digits = digits[2:]
    elif digits.startswith("0") and len(digits) == 10:
        digits = "252" + digits[1:]
    if re.fullmatch(r"\d{9}", digits):
        digits = "252" + digits
    if not re.fullmatch(r"25[23]\d{8,9}", digits):
        raise ValidationError({"phone": "Enter your mobile money number, e.g. 61 234 5678 or 252612345678."})
    return digits


def mask(phone):
    return f"{phone[:5]}****{phone[-3:]}" if len(phone) > 8 else phone


# ------------------------------------------------------------------ prices
def plan_parts(plan):
    """(catalog key, account type) of a catalog plan, else (None, None)."""
    key = catalog.tier_of_slug(plan.slug)
    if key in catalog.PLANS:
        return key, plan.slug.rsplit("-", 1)[-1]
    return None, None


def amount_due(sub):
    """What this subscription costs for one billing period, from the server's own prices."""
    period = sub.billing_period or sub.plan.interval
    key, account_type = plan_parts(sub.plan)
    if key:
        unit = Decimal(str(catalog.amount(key, account_type, period)))
        seats = sub.seats if catalog.PLANS[key]["per_user"] else 1
        return unit * seats
    price = period_price(sub.plan, period)
    if price is None or price <= 0:
        raise ValidationError({"detail": "This plan cannot be paid online. Please contact the SORES team."})
    return Decimal(price)


def _awaiting(user, *, lock=False):
    qs = Subscription.objects.filter(user=user).exclude(status=S.CANCELLED).select_related("plan")
    if lock:
        qs = qs.select_for_update()
    sub = qs.first()
    return sub if sub is not None and is_awaiting_payment(sub) else None


# ------------------------------------------------------------------ summary
def payment_out(p):
    if p is None:
        return None
    method = next((k for k, m in METHODS.items() if m["provider"] == p.provider), p.provider)
    return {
        "id": str(p.id),
        "reference": p.merchant_reference or p.reference,
        "method": method,
        "status": p.status,
        "amount": str(p.amount),
        "currency": p.currency,
        "failure_reason": p.failure_reason,
        "payer_account": p.payer_account,
        "online": bool(p.gateway),
        "created_at": p.created_at.isoformat(),
        "paid_at": p.paid_at.isoformat() if p.paid_at else None,
    }


def summary(user):
    """GET billing/checkout: the plan waiting for payment, its price and the ways to pay."""
    sub = _awaiting(user)
    if sub is None:
        return None
    key, account_type = plan_parts(sub.plan)
    period = sub.billing_period or sub.plan.interval
    per_user = bool(key and catalog.PLANS[key]["per_user"])
    unit = list_monthly = None
    if key:
        prices = catalog.PLANS[key]["prices"][account_type]
        unit = str(prices["monthly"] if period == "month" else prices["annual"])
        list_monthly = str(prices["monthly"])
    v = verification.get(user)
    latest = sub.payments.order_by("-created_at").first()
    return {
        "subscription": str(sub.id),
        "plan": {"key": key or "", "name": sub.plan.name, "slug": sub.plan.slug, "per_user": per_user},
        "account_type": account_type or sub.plan.segment,
        "pricing": "academic" if (account_type or sub.plan.segment) == "academic" else "standard",
        # Academic prices: the plan opens only when paid and verified (billing/verification.py).
        "verification": {"required": verification.required_for(sub), **(verification.out(v) or {"status": ""})},
        # Monthly list price (what monthly billing costs), for the annual saving in the breakdown.
        "list_monthly": list_monthly,
        "billing_period": period,
        "seats": sub.seats if per_user else 1,
        "max_seats": MAX_SEATS if per_user else 1,
        # Monthly price per user (yearly: the monthly equivalent); total = what is charged now.
        "unit_monthly": unit,
        "total": f"{amount_due(sub):.2f}",
        "currency": sub.plan.currency or "USD",
        "methods": method_states(),
        "payment_instructions": get_setting("payment_instructions"),
        "latest_payment": payment_out(latest),
    }


# ------------------------------------------------------------------ choose a plan
# Pricing the person asks for -> the catalog's price list. Academic prices need a verified academic status.
PRICING = {"academic": "academic", "standard": "industry"}


def pricing_of(user):
    return "standard" if user.account_type == "industry" else "academic"


def choose(user, key, period, *, seats=1, pricing=None, request=None):
    """
    POST billing/checkout/start: a plan from billing/catalog.py ("free", or plus / pro / scale) with
    academic or standard pricing. Free: active at once. Paid: pending_payment until paid (and, for
    academic prices, verified) — nothing is unlocked before that.
    Allowed when the person has no plan, is still waiting to pay, or is on Free (upgrading).
    """
    from accounts.models import User

    # Students, lecturers and researchers buy their own (personal) plan, also while they belong to a university
    # and whichever workspace is open; an institution's plan is bought on /university/billing.
    if user.role not in (User.Role.STUDENT, User.Role.RESEARCHER, User.Role.LECTURER):
        raise ValidationError({"detail": "Your plan is managed by your university or the SORES team."})
    pricing = pricing or pricing_of(user)
    if pricing not in PRICING:
        raise ValidationError({"pricing": "Choose academic or industry pricing."})
    account_type = PRICING[pricing]
    if key != catalog.FREE_SLUG:
        if key not in catalog.PLANS or not catalog.is_available(key, account_type):
            raise ValidationError({"plan": f"{catalog.PLANS.get(key, {}).get('name', 'This plan')} is not offered "
                                           f"with {pricing} pricing."})
        if period not in ("month", "year"):
            raise ValidationError({"billing_period": "Choose monthly or annual billing."})
    per_user = key in catalog.PLANS and catalog.PLANS[key]["per_user"]
    seats = seats if per_user else 1
    if not (1 <= seats <= MAX_SEATS):
        raise ValidationError({"seats": f"Choose between 1 and {MAX_SEATS} users."})

    with transaction.atomic():
        current = Subscription.objects.select_for_update().filter(user=user).exclude(status=S.CANCELLED).first()
        if current is not None:
            on_free = current.status == S.ACTIVE and current.plan.is_free
            if key == catalog.FREE_SLUG and on_free:
                return current
            if not (is_awaiting_payment(current) or on_free):
                raise ValidationError({"detail": "You already have a paid plan. Contact the SORES team to change it."})
            if current.payments.filter(status=P.PAID).exists():
                raise ValidationError({"detail": "Your payment for this plan is already confirmed. Contact the SORES "
                                                 "team to change it."})
            _cancel_open_payments(current, reason="Replaced by another plan choice before payment.")
            set_status(current, S.CANCELLED, actor=user, request=request,
                       reason="Upgrading from Free." if on_free else "Changed plan before payment.")

        if key == catalog.FREE_SLUG:
            return create_subscription(actor=user, plan=catalog.free_plan(Plan), user=user, request=request)

        plan = catalog.ensure_plan(Plan, key, account_type)
        if user.account_type != account_type:
            user.account_type = account_type
            user.save(update_fields=["account_type"])
        now = timezone.now()
        sub = Subscription.objects.create(
            plan=plan, user=user, status=S.PENDING_PAYMENT, billing_period=period, seats=seats,
            started_at=now, current_period_start=now, current_period_end=None,
        )
        log_action(user, "subscription.requested", sub, request=request, **_meta(sub),
                   amount=str(amount_due(sub)), currency="USD", billing_period=period, seats=seats, source="checkout")
    return sub


def _cancel_open_payments(sub, *, reason):
    """Open online payments of a plan that is being replaced: closed so they can no longer activate it."""
    sub.payments.filter(status=P.PENDING).update(status=P.CANCELLED, failure_reason=reason[:300])


# ------------------------------------------------------------------ pay
def _new_reference():
    # 10-30 characters, letters / digits / dash (WaafiPay's referenceId rules); unique in the table too.
    return f"SR-{timezone.now():%y%m%d}-{secrets.token_hex(5).upper()}"


def pay(user, method, *, phone="", reference="", seats=None, request=None, gateway=None):
    """
    POST billing/checkout/pay. Online methods return the gateway's page to open; bank / cash returns
    `awaiting_confirmation`. Repeated clicks reuse the payment already started (no double charge).
    """
    if method not in METHODS:
        raise ValidationError({"method": "Choose how you will pay."})
    gw = gateway or gateways.waafipay()
    state = next(m for m in method_states(gw) if m["key"] == method)
    if not state["available"]:
        raise ValidationError({"method": "This payment method is not available right now. Choose another one."})
    kind = METHODS[method]["kind"]
    phone = normalize_phone(phone) if kind == "wallet" else ""

    with transaction.atomic():
        sub = _awaiting(user, lock=True)
        if sub is None:
            raise ValidationError({"detail": "There is no plan waiting for payment. Choose a plan first."})
        if verification.required_for(sub) and verification.status_of(user) not in ("pending", "verified"):
            raise ValidationError({"detail": "Academic prices need academic verification first.",
                                   "code": "verification_required"})
        key, _ = plan_parts(sub.plan)
        if seats is not None and key and catalog.PLANS[key]["per_user"]:
            if not (1 <= seats <= MAX_SEATS):
                raise ValidationError({"seats": f"Choose between 1 and {MAX_SEATS} users."})
            if seats != sub.seats:
                sub.seats = seats
                sub.save(update_fields=["seats", "updated_at"])
        amount = amount_due(sub)
        if sub.payments.filter(status=P.PAID).exists():
            raise ValidationError({"detail": "This plan is already paid. It opens as soon as the payment is confirmed."})

        open_payments = sub.payments.select_for_update().filter(status=P.PENDING).order_by("-created_at")
        recent = open_payments.first()
        if recent is not None:
            same = (recent.provider == METHODS[method]["provider"] and recent.amount == amount
                    and (not phone or recent.payer_account == mask(phone)))
            if kind == "manual" and same:
                return {"status": "awaiting_confirmation", "payment": payment_out(recent)}
            if kind != "manual" and same and recent.checkout_url and timezone.now() - recent.created_at < REUSE_FOR:
                return {"status": "redirect", "redirect_url": recent.checkout_url, "payment": payment_out(recent)}
            # A different choice: the older attempts are closed (a late confirmation still counts, see apply_result).
            _cancel_open_payments(sub, reason="Replaced by a new payment attempt.")

        payment = Payment.objects.create(
            subscription=sub, provider=METHODS[method]["provider"], amount=amount, currency=sub.plan.currency or "USD",
            status=P.PENDING, recorded_by=user, payer_account=mask(phone) if phone else "",
            reference=(reference or "").strip()[:120] if kind == "manual" else "",
            gateway="" if kind == "manual" else gw.name, merchant_reference=_new_reference(),
            note="Bank / cash transfer — waits for the SORES team." if kind == "manual" else "Online checkout.",
        )
        log_action(user, "payment.started", payment, request=request, **_meta(sub), method=method,
                   amount=str(amount), currency=payment.currency, reference=payment.merchant_reference)

    if kind == "manual":
        return {"status": "awaiting_confirmation", "payment": payment_out(payment)}

    ref = payment.merchant_reference
    try:
        started = gw.start(
            reference=ref, amount=amount, currency=payment.currency, method=method, phone=phone,
            description=f"SORES {sub.plan.name} ({sub.billing_period or sub.plan.interval})",
            success_url=f"{settings.PUBLIC_API_URL}/billing/return/{gw.name}/{ref}?outcome=success",
            failure_url=f"{settings.PUBLIC_API_URL}/billing/return/{gw.name}/{ref}?outcome=failure",
        )
    except gateways.GatewayError as exc:
        payment.status, payment.failure_reason = P.FAILED, str(exc)[:300]
        payment.save(update_fields=["status", "failure_reason", "updated_at"])
        log_action(user, "payment.failed", payment, request=request, **_meta(sub), reason=str(exc), stage="start")
        raise ValidationError({"detail": str(exc)}) from exc
    payment.checkout_url = started.redirect_url[:500]
    payment.save(update_fields=["checkout_url", "updated_at"])
    return {"status": "redirect", "redirect_url": payment.checkout_url, "payment": payment_out(payment)}


def cancel(user, *, request=None):
    """The person stopped at checkout: open payments are closed; the plan stays unpaid (nothing unlocked)."""
    with transaction.atomic():
        sub = _awaiting(user, lock=True)
        if sub is None:
            return None
        n = sub.payments.filter(status=P.PENDING).update(status=P.CANCELLED, failure_reason="Cancelled at checkout.")
        if n:
            log_action(user, "payment.cancelled", sub, request=request, **_meta(sub), count=n)
    return sub


# ------------------------------------------------------------------ confirm (server side only)
def _same_money(payment, result):
    try:
        amount_ok = result.amount == "" or Decimal(result.amount) >= payment.amount
    except InvalidOperation:
        amount_ok = False
    currency_ok = not result.currency or result.currency.upper() == payment.currency.upper()
    return amount_ok and currency_ok


def apply_result(payment_id, result, *, source, request=None):
    """
    Record what the gateway confirmed. Idempotent: a paid payment never changes again, and one gateway
    transaction can pay for one payment only. Paid -> the waiting subscription opens (activate).
    """
    from .services import activate_if_awaiting

    with transaction.atomic():
        payment = Payment.objects.select_for_update().select_related("subscription__plan", "subscription__user").get(
            pk=payment_id
        )
        now = timezone.now()
        payment.checked_at = now
        if result.gateway_status:
            payment.gateway_status = result.gateway_status[:40]
        fields = ["checked_at", "gateway_status", "updated_at"]
        sub = payment.subscription

        if payment.status in (P.PAID, P.REFUNDED) or result.status == gateways.PENDING:
            payment.save(update_fields=fields)
            return payment

        if result.status == gateways.PAID:
            if not _same_money(payment, result):
                payment.status = P.FAILED
                payment.failure_reason = (f"The confirmed amount ({result.amount} {result.currency}) does not match "
                                          f"{payment.amount} {payment.currency}. The SORES team will check it.")
                payment.save(update_fields=[*fields, "status", "failure_reason"])
                log_action(None, "payment.mismatch", payment, **_meta(sub), source=source,
                           expected=str(payment.amount), got=result.amount, currency=result.currency)
                return payment
            if result.transaction_id and Payment.objects.filter(
                gateway=payment.gateway, gateway_transaction_id=result.transaction_id
            ).exclude(pk=payment.pk).exists():
                log_action(None, "payment.duplicate_transaction", payment, **_meta(sub), source=source,
                           transaction_id=result.transaction_id)
                payment.save(update_fields=fields)
                return payment
            was = payment.status
            payment.status, payment.paid_at, payment.verified_at = P.PAID, now, now
            payment.gateway_transaction_id = result.transaction_id[:64]
            payment.failure_reason = ""
            payment.save(update_fields=[*fields, "status", "paid_at", "verified_at", "gateway_transaction_id",
                                        "failure_reason"])
            log_action(None, "payment.paid", payment, **_meta(sub), source=source, amount=str(payment.amount),
                       currency=payment.currency, reference=payment.merchant_reference,
                       transaction_id=payment.gateway_transaction_id, **({"was": was} if was != P.PENDING else {}))
            if activate_if_awaiting(payment, actor=None, request=request) is None and sub.status != S.ACTIVE:
                # Paid for a plan that was replaced or closed meanwhile: the SORES team refunds or moves it.
                log_action(None, "payment.needs_review", payment, **_meta(sub), reason="Paid for a plan that is no "
                           "longer waiting for payment.")
            return payment

        # failed / cancelled: only an open payment changes; the plan stays unpaid and can be retried.
        if payment.status == P.PENDING:
            payment.status = P.CANCELLED if result.status == gateways.CANCELLED else P.FAILED
            payment.failure_reason = (result.message or ("Cancelled." if payment.status == P.CANCELLED
                                                         else "The payment was declined."))[:300]
            payment.save(update_fields=[*fields, "status", "failure_reason"])
            log_action(None, f"payment.{payment.status}", payment, **_meta(sub), source=source,
                       gateway_status=payment.gateway_status)
        else:
            payment.save(update_fields=fields)
        return payment


def refresh(payment, *, gateway=None, force=False):
    """Ask the gateway for an open online payment's status (at most every CHECK_EVERY)."""
    if payment.status != P.PENDING or not payment.gateway or not payment.merchant_reference:
        return payment
    if not force and payment.checked_at and timezone.now() - payment.checked_at < CHECK_EVERY:
        return payment
    gw = gateway or gateways.waafipay()
    try:
        result = gw.lookup(payment.merchant_reference)
    except gateways.GatewayError:
        return payment
    return apply_result(payment.pk, result, source="lookup")
