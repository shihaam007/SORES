"""
One-time products paid through the normal checkout (gateway, webhook, admin approval), next to plans.

A product payment (`Payment.product != "plan"`) has no subscription: it names its buyer in
`Payment.user`, and when it is paid the product's own app unlocks it. Today there is one product,
the AI Thesis Agent (thesis/access.py). Plan payments never come through here.
"""

from .models import Payment

LABELS = {Payment.Product.THESIS_AGENT: "AI Thesis Agent"}


def label(payment):
    return LABELS.get(payment.product, payment.product)


def meta(payment):
    """Audit-log details for a product payment (what billing.services._meta gives for plans)."""
    buyer = payment.user
    return {"owner_type": "user", "owner": buyer.email if buyer else "", "product": payment.product}


def on_paid(payment, *, actor=None, request=None):
    """A product payment was confirmed (gateway, webhook or Super Admin): unlock what it bought."""
    if payment.status != Payment.Status.PAID:
        return None
    if payment.product == Payment.Product.THESIS_AGENT:
        from thesis.access import grant_from_payment

        return grant_from_payment(payment, actor=actor, request=request)
    return None
