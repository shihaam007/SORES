"""
Who may use the AI Thesis Agent. Checked on the server for every thesis endpoint (spec FR-001-FR-006).

* Access comes from a confirmed $30 payment (billing/products.py -> grant_from_payment) or a Super
  Admin's grant. It does not depend on the person's plan and does not expire.
* A Super Admin can revoke it. The person then keeps read access to the theses they wrote
  ("read only"), but cannot start or change anything.
* Super Admins themselves always have access (they support students).
* A thesis is visible only to its owner: anyone else gets 404, so ids are not revealed.
"""

from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.exceptions import APIException

from accounts.audit import log_action

from .models import Thesis, ThesisAccess


def price():
    """(amount, currency) from settings only: the browser never decides what is charged."""
    return Decimal(str(settings.THESIS_AGENT_PRICE)).quantize(Decimal("0.01")), settings.THESIS_AGENT_CURRENCY


def _is_super_admin(user):
    from accounts.models import User

    return getattr(user, "role", None) == User.Role.SUPER_ADMIN


def _row(user):
    if not getattr(user, "is_authenticated", False):
        return None
    return ThesisAccess.objects.filter(user=user).first()


def has_access(user):
    if not getattr(user, "is_authenticated", False):
        return False
    if _is_super_admin(user):
        return True
    return ThesisAccess.objects.filter(user=user, active=True).exists()


def is_read_only(user):
    """Had access once and it was revoked: may read their theses, not change them."""
    if has_access(user):
        return False
    return ThesisAccess.objects.filter(user=user, active=False).exists()


def state(user):
    """GET thesis/access: what the sidebar and the locked page need."""
    amount, currency = price()
    row = _row(user)
    granted = has_access(user)
    if _is_super_admin(user):
        source = "staff"
    else:
        source = row.source if granted and row is not None else ""
    return {
        "has_access": granted,
        "read_only": not granted and row is not None,
        "source": source,
        "price": f"{amount:.2f}",
        "currency": currency,
    }


# ------------------------------------------------------------------ errors
class ThesisAccessRequired(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = "thesis_access_required"

    def __init__(self):
        amount, currency = price()
        super().__init__({"detail": "The AI Thesis Agent needs to be unlocked first.",
                          "code": "thesis_access_required", "price": f"{amount:.2f}", "currency": currency})


class ThesisReadOnly(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = "thesis_read_only"

    def __init__(self):
        super().__init__({"detail": "Your access to the AI Thesis Agent was removed. You can still read your "
                                    "theses, but not change them.", "code": "thesis_read_only"})


class HasThesisAccess(permissions.BasePermission):
    """Every thesis endpoint: reading needs access or read-only access; anything else needs access."""

    def has_permission(self, request, view):
        user = request.user
        if not getattr(user, "is_authenticated", False):
            return False  # DRF answers 401
        if has_access(user):
            return True
        if is_read_only(user):
            if request.method in permissions.SAFE_METHODS:
                return True
            raise ThesisReadOnly()
        raise ThesisAccessRequired()


# ------------------------------------------------------------------ owner scoping
def owned(user):
    return Thesis.objects.filter(owner=user)


def get_thesis(user, pk, *, lock=False):
    """The person's own thesis, else 404 (other people's ids are never confirmed)."""
    qs = owned(user)
    if lock:
        qs = qs.select_for_update()
    thesis = qs.filter(pk=pk).first()
    if thesis is None:
        raise Http404
    return thesis


# ------------------------------------------------------------------ grant / revoke
def grant(user, *, actor, reason="", request=None):
    """A Super Admin opens the agent for `user`, whatever they paid. Already active: nothing changes."""
    now = timezone.now()
    with transaction.atomic():
        row = ThesisAccess.objects.select_for_update().filter(user=user).first()
        if row is not None and row.active:
            return row
        if row is None:
            row = ThesisAccess(user=user)
        row.source, row.active = ThesisAccess.Source.GRANT, True
        row.granted_by, row.granted_at, row.reason = actor, now, (reason or "")[:500]
        row.revoked_by = row.revoked_at = None
        row.save()
        log_action(actor, "thesis.access.grant", user, request=request, reason=row.reason, email=user.email)
    _notify(user, "AI Thesis Agent is unlocked", "The SORES team opened the AI Thesis Agent for you.")
    return row


def revoke(user, *, actor, reason="", request=None):
    """Close the agent for `user`. Their theses stay, read-only. Returns the row, or None if they had none."""
    now = timezone.now()
    with transaction.atomic():
        row = ThesisAccess.objects.select_for_update().filter(user=user).first()
        if row is None or not row.active:
            return row
        row.active, row.revoked_by, row.revoked_at = False, actor, now
        row.reason = (reason or "")[:500]
        row.save(update_fields=["active", "revoked_by", "revoked_at", "reason", "updated_at"])
        log_action(actor, "thesis.access.revoke", user, request=request, reason=row.reason, email=user.email)
    return row


def grant_from_payment(payment, *, actor=None, request=None):
    """
    A confirmed Thesis Agent payment (billing/products.on_paid). Idempotent: the same payment unlocks once,
    and a person who already has access keeps it. Only a paid payment for the right price counts.
    """
    from billing.models import Payment

    if payment.status != Payment.Status.PAID or payment.product != Payment.Product.THESIS_AGENT or not payment.user_id:
        return None
    amount, currency = price()
    if payment.amount < amount or payment.currency.upper() != currency.upper():
        log_action(actor, "thesis.access.payment_mismatch", payment, request=request,
                   expected=f"{amount:.2f} {currency}", got=f"{payment.amount} {payment.currency}")
        return None
    user = payment.user
    now = timezone.now()
    with transaction.atomic():
        row = ThesisAccess.objects.select_for_update().filter(user=user).first()
        if row is not None and row.payment_id == payment.pk:
            return row  # the same confirmation again (webhook retry, status check)
        if row is not None and row.active:
            if row.payment_id is None:  # granted before, now also paid: remember the payment
                row.payment = payment
                row.save(update_fields=["payment", "updated_at"])
            return row
        if row is None:
            row = ThesisAccess(user=user)
        row.source, row.active, row.payment = ThesisAccess.Source.PURCHASE, True, payment
        row.granted_at, row.granted_by, row.reason = now, None, ""
        row.revoked_by = row.revoked_at = None
        row.save()
        log_action(actor, "thesis.access.purchase", user, request=request, payment=str(payment.pk),
                   amount=str(payment.amount), currency=payment.currency, email=user.email)
    _notify(user, "AI Thesis Agent is unlocked", "Thank you — your payment was confirmed. Start your thesis.")
    return row


def _notify(user, title, body):
    from notifications.models import Notification
    from notifications.services import notify

    notify(user, title, body, kind=Notification.Kind.ACCOUNT, link="/thesis")
