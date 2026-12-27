"""
Buying the AI Thesis Agent ($30, once) through the normal SORES checkout (research.md R2).

The same methods, gateway (WaafiPay), webhook, references and admin approval as plans
(billing/checkout.py). The difference: the payment is a product payment (`product=thesis_agent`,
`user` = buyer, no subscription), and when it is confirmed billing/products.py calls
thesis.access.grant_from_payment. The price comes from settings, never from the browser.
"""

from django.conf import settings
from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action
from billing import checkout as billing_checkout
from billing import gateways
from billing.models import Payment
from core.registry import get_setting

from . import access

P = Payment.Status
PRODUCT = Payment.Product.THESIS_AGENT


def _payments(user):
    return Payment.objects.filter(product=PRODUCT, user=user)


def _meta(user):
    return {"owner_type": "user", "owner": user.email, "product": PRODUCT}


def summary(user):
    """GET thesis/checkout: price, ways to pay, the latest attempt (asked again at the gateway while open)."""
    amount, currency = access.price()
    latest = _payments(user).order_by("-created_at").first()
    if latest is not None and latest.status == P.PENDING:
        latest = billing_checkout.refresh(latest)
    return {
        "product": PRODUCT,
        "price": f"{amount:.2f}",
        "currency": currency,
        "access": access.state(user),
        "methods": billing_checkout.method_states(),
        "payment_instructions": get_setting("payment_instructions"),
        "latest_payment": billing_checkout.payment_out(latest),
    }


def pay(user, method, *, phone="", reference="", request=None, gateway=None):
    """
    POST thesis/checkout/pay -> {"status": "redirect", redirect_url, payment} or
    {"status": "awaiting_confirmation", payment}. Repeated clicks reuse the open attempt.
    """
    if access.has_access(user):
        raise ValidationError({"detail": "The AI Thesis Agent is already unlocked for you.", "code": "already_unlocked"})
    methods = billing_checkout.METHODS
    if method not in methods:
        raise ValidationError({"method": "Choose how you will pay."})
    gw = gateway or gateways.waafipay()
    state = next(m for m in billing_checkout.method_states(gw) if m["key"] == method)
    if not state["available"]:
        raise ValidationError({"method": "This payment method is not available right now. Choose another one."})
    kind = methods[method]["kind"]
    phone = billing_checkout.normalize_phone(phone) if kind == "wallet" else ""
    amount, currency = access.price()

    with transaction.atomic():
        type(user).objects.select_for_update().filter(pk=user.pk).first()  # one checkout at a time per person
        mine = _payments(user)
        if mine.filter(status=P.PAID).exists():
            raise ValidationError({"detail": "This purchase is already paid. It opens as soon as it is confirmed."})
        recent = mine.select_for_update().filter(status=P.PENDING).order_by("-created_at").first()
        if recent is not None:
            same = (recent.provider == methods[method]["provider"] and recent.amount == amount
                    and (not phone or recent.payer_account == billing_checkout.mask(phone)))
            if kind == "manual" and same:
                return {"status": "awaiting_confirmation", "payment": billing_checkout.payment_out(recent)}
            if (kind != "manual" and same and recent.checkout_url
                    and timezone.now() - recent.created_at < billing_checkout.REUSE_FOR):
                return {"status": "redirect", "redirect_url": recent.checkout_url,
                        "payment": billing_checkout.payment_out(recent)}
            mine.filter(status=P.PENDING).update(status=P.CANCELLED, failure_reason="Replaced by a new payment attempt.")

        payment = Payment.objects.create(
            product=PRODUCT, user=user, subscription=None, provider=methods[method]["provider"], amount=amount,
            currency=currency, status=P.PENDING, recorded_by=user,
            payer_account=billing_checkout.mask(phone) if phone else "",
            reference=(reference or "").strip()[:120] if kind == "manual" else "",
            gateway="" if kind == "manual" else gw.name, merchant_reference=billing_checkout._new_reference(),
            note=("AI Thesis Agent — bank / cash transfer, waits for the SORES team." if kind == "manual"
                  else "AI Thesis Agent — online checkout."),
        )
        log_action(user, "payment.started", payment, request=request, **_meta(user), method=method,
                   amount=str(amount), currency=currency, reference=payment.merchant_reference)

    if kind == "manual":
        return {"status": "awaiting_confirmation", "payment": billing_checkout.payment_out(payment)}

    ref = payment.merchant_reference
    try:
        started = gw.start(
            reference=ref, amount=amount, currency=currency, method=method, phone=phone,
            description="SORES AI Thesis Agent",
            success_url=f"{settings.PUBLIC_API_URL}/billing/return/{gw.name}/{ref}?outcome=success",
            failure_url=f"{settings.PUBLIC_API_URL}/billing/return/{gw.name}/{ref}?outcome=failure",
        )
    except gateways.GatewayError as exc:
        payment.status, payment.failure_reason = P.FAILED, str(exc)[:300]
        payment.save(update_fields=["status", "failure_reason", "updated_at"])
        log_action(user, "payment.failed", payment, request=request, **_meta(user), reason=str(exc), stage="start")
        raise ValidationError({"detail": str(exc)}) from exc
    payment.checkout_url = started.redirect_url[:500]
    payment.save(update_fields=["checkout_url", "updated_at"])
    return {"status": "redirect", "redirect_url": payment.checkout_url, "payment": billing_checkout.payment_out(payment)}


def status_of(user, payment_id):
    """GET thesis/checkout/status/<id>: the buyer's own payment (asks the gateway while open) and access."""
    payment = _payments(user).filter(pk=payment_id).first()
    if payment is None:
        raise Http404
    payment = billing_checkout.refresh(payment)
    return {"payment": billing_checkout.payment_out(payment), "access": access.state(user)}


def status_by_reference(user, reference):
    """The gateway's return page knows only our reference."""
    payment = _payments(user).filter(merchant_reference=reference).first()
    if payment is None:
        raise Http404
    return status_of(user, payment.pk)
