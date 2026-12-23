"""
Academic verification: academic prices are for people at a university or research institution.

- A person asks for academic pricing with an institutional email and institution name (pending).
- A Super Admin verifies or rejects it. Nobody can set their own status.
- An academic-priced paid plan opens only when it is paid AND verified (services.activate_if_awaiting).
  If the payment was confirmed first, verifying opens the plan at once.
- Standard pricing (the catalog's "industry" prices) needs no verification.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action

from . import catalog
from .models import AcademicVerification, Payment, Subscription

V = AcademicVerification.Status

# Personal mailboxes are not institutional addresses.
FREE_MAIL = {
    "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "hotmail.com", "outlook.com", "live.com", "msn.com",
    "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com",
    "zoho.com", "hey.com",
}


def get(user):
    return AcademicVerification.objects.filter(user=user).first()


def status_of(user):
    """A member approved by a university (who proved a university email) counts as verified."""
    from institutions.models import Membership

    if Membership.objects.filter(user=user, status=Membership.Status.ACTIVE, institution__kind="university",
                                 role__in=[Membership.Role.STUDENT, Membership.Role.LECTURER]).exclude(verified_email="").exists():
        return V.VERIFIED
    v = get(user)
    return v.status if v else ""


def out(v):
    if v is None:
        return None
    return {
        "id": str(v.id),
        "institutional_email": v.institutional_email,
        "institution_name": v.institution_name,
        "status": v.status,
        "review_note": v.review_note,
        "submitted_at": v.submitted_at.isoformat(),
        "reviewed_at": v.reviewed_at.isoformat() if v.reviewed_at else None,
    }


def required_for(sub):
    """Does this subscription use academic prices (so it needs a verified person)?"""
    if sub is None or sub.institution_id or sub.plan.is_free:
        return False
    key = catalog.tier_of_slug(sub.plan.slug)
    return key in catalog.PLANS and sub.plan.slug.endswith("-academic")


def blocks_activation(sub):
    return required_for(sub) and status_of(sub.user) != V.VERIFIED


def _domain_match(email):
    from institutions.models import Institution

    domain = email.rsplit("@", 1)[-1].lower()
    for inst in Institution.objects.filter(status=Institution.Status.APPROVED).exclude(domain=""):
        d = inst.domain.lower().lstrip("@").strip()
        if domain == d or domain.endswith("." + d):
            return inst
    return None


def submit(user, *, institutional_email, institution_name, request=None):
    email = (institutional_email or "").strip().lower()
    name = (institution_name or "").strip()
    if "@" not in email:
        raise ValidationError({"institutional_email": "Enter your institutional email address."})
    if email.rsplit("@", 1)[-1] in FREE_MAIL:
        raise ValidationError({"institutional_email": "Use your university or institution email, not a personal one."})
    if len(name) < 2:
        raise ValidationError({"institution_name": "Enter the name of your university or institution."})
    with transaction.atomic():
        v = AcademicVerification.objects.select_for_update().filter(user=user).first()
        if v is not None and v.status == V.VERIFIED:
            raise ValidationError({"detail": "Your academic status is already verified."})
        if v is not None and v.status == V.PENDING and (v.institutional_email, v.institution_name) == (email, name):
            return v  # same request again: nothing changes
        if v is None:
            v = AcademicVerification(user=user)
        v.institutional_email, v.institution_name = email, name[:200]
        v.status, v.review_note, v.reviewed_by, v.reviewed_at = V.PENDING, "", None, None
        v.submitted_at = timezone.now()
        v.domain_match = _domain_match(email)
        v.save()
        log_action(user, "academic_verification.submitted", v, request=request, email=email, institution=name,
                   domain_match=v.domain_match.name if v.domain_match else "")
    return v


def review(v, *, verified, actor, note="", request=None):
    """Super Admin decision. Verifying opens a plan whose payment is already confirmed."""
    from notifications.models import Notification
    from notifications.services import notify

    from .services import activate_if_awaiting

    if not verified and not note.strip():
        raise ValidationError({"reason": "Say why the request is rejected (the person sees it)."})
    with transaction.atomic():
        v = AcademicVerification.objects.select_for_update().get(pk=v.pk)
        v.status = V.VERIFIED if verified else V.REJECTED
        v.review_note, v.reviewed_by, v.reviewed_at = note.strip()[:500], actor, timezone.now()
        v.save(update_fields=["status", "review_note", "reviewed_by", "reviewed_at", "updated_at"])
        log_action(actor, f"academic_verification.{v.status}", v, request=request, user=v.user.email,
                   institution=v.institution_name, note=v.review_note)
        opened = None
        if verified:
            sub = Subscription.objects.exclude(status=Subscription.Status.CANCELLED).filter(user=v.user).first()
            paid = sub.payments.filter(status=Payment.Status.PAID).order_by("-paid_at").first() if sub else None
            if paid is not None:
                opened = activate_if_awaiting(paid, actor=actor, request=request)
    if verified:
        notify(v.user, "Academic status verified",
               "Your plan opens as soon as its payment is confirmed." if opened is None else "Your plan is now active.",
               kind=Notification.Kind.ACCOUNT, link="/checkout" if opened is None else "/dashboard")
    else:
        notify(v.user, "Academic verification not approved", v.review_note, kind=Notification.Kind.ACCOUNT,
               link="/checkout/verify")
    return v
