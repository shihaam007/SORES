"""
Joining a university as a student or lecturer (self-service), and the admin's decision.

1. ask_code(user, email)       the email must be on the domain of a registered, approved university;
                               a 6-digit code is sent to it (accounts/email_codes.py)
2. confirm(user, email, code)  proves ownership -> Membership `pending` (role from the person's sign-up choice)
3. decide(m, approve=...)      the university admin approves (-> active; a lecturer gets the supervisor role)
                               or rejects with a reason

Email ownership alone never grants anything: a lecturer is a lecturer only after the university approves.
Members keep their own personal plan (Free or one they buy); being in a university does not change it.
"""

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts import email_codes
from accounts.audit import log_action
from accounts.models import User

from .models import Institution, Membership

FREE_MAIL = {
    "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "aol.com",
    "proton.me", "protonmail.com", "mail.com", "yandex.com", "gmx.com", "msn.com",
}
# Who can ask to join (institution admins and the SORES team cannot).
JOINERS = (User.Role.STUDENT, User.Role.RESEARCHER, User.Role.LECTURER)
OPEN = (Membership.Status.PENDING, Membership.Status.ACTIVE)


def domain_of(email):
    return email.rsplit("@", 1)[-1].strip().lower() if "@" in email else ""


def institution_for(email):
    """The approved university whose domain the address is on (also sub-domains: cs.simad.edu.so)."""
    d = domain_of(email)
    if not d or d in FREE_MAIL:
        return None
    for inst in Institution.objects.filter(kind=Institution.Kind.UNIVERSITY, status=Institution.Status.APPROVED).exclude(domain=""):
        dom = inst.domain.strip().lower().lstrip("@")
        if d == dom or d.endswith("." + dom):
            return inst
    return None


def requested_role(user):
    return Membership.Role.LECTURER if user.signup_type == User.SignupType.LECTURER else Membership.Role.STUDENT


def current(user):
    """The person's affiliation: an open one (pending / active) first, else the latest decision."""
    qs = Membership.objects.filter(user=user).exclude(role=Membership.Role.ADMIN).select_related("institution", "department")
    return qs.filter(status__in=OPEN).order_by("-updated_at").first() or qs.order_by("-updated_at").first()


def out(m):
    if m is None:
        return None
    return {
        "id": str(m.id),
        "institution": {"id": str(m.institution_id), "name": m.institution.name, "kind": m.institution.kind},
        "role": m.role,
        "status": m.status,
        "department": m.department.name if m.department_id else None,
        "verified_email": m.verified_email,
        "note": m.note,
        "decided_at": m.decided_at.isoformat() if m.decided_at else None,
        "created_at": m.created_at.isoformat(),
    }


def _check_can_join(user, inst):
    if user.role not in JOINERS:
        raise PermissionDenied("This account cannot join a university this way.")
    other = Membership.objects.filter(user=user, status__in=OPEN).exclude(institution=inst)
    if other.exists():
        raise ValidationError({"email": "You already belong to (or asked to join) another institution."})
    if Membership.objects.filter(user=user, institution=inst, status=Membership.Status.ACTIVE).exists():
        raise ValidationError({"email": "You are already a member of this university."})


def ask_code(user, email, *, request=None):
    email = (email or "").strip().lower()
    if "@" not in email:
        raise ValidationError({"email": "Enter your university email address."})
    if domain_of(email) in FREE_MAIL:
        raise ValidationError({"email": "Use your university email, not a personal one."})
    inst = institution_for(email)
    if inst is None:
        raise ValidationError({"email": "No registered university on SORES uses this email address yet."})
    _check_can_join(user, inst)
    email_codes.send(user, email, subject=f"Your SORES code for {inst.name}",
                     intro=f"Use this code to confirm that {email} is your address at {inst.name}.")
    log_action(user, "affiliation.code_sent", inst, request=request, email=email)
    return inst


def confirm(user, email, code, *, request=None):
    from notifications.models import Notification
    from notifications.services import notify

    email = (email or "").strip().lower()
    inst = institution_for(email)
    if inst is None:
        raise ValidationError({"email": "No registered university on SORES uses this email address."})
    _check_can_join(user, inst)
    email_codes.confirm(user, email, code)
    role = requested_role(user)
    with transaction.atomic():
        m, _ = Membership.objects.update_or_create(
            user=user, institution=inst,
            defaults={"role": role, "status": Membership.Status.PENDING, "verified_email": email,
                      "decided_by": None, "decided_at": None, "note": ""},
        )
        log_action(user, "affiliation.requested", inst, request=request, email=email, role=role)
    admins = User.objects.filter(memberships__institution=inst, memberships__role=Membership.Role.ADMIN,
                                 memberships__status=Membership.Status.ACTIVE)
    notify(list(admins), f"New {role} request", f"{user.full_name or user.email} ({email}) asked to join {inst.name}.",
           kind=Notification.Kind.ACCOUNT, link="/university/members?status=pending")
    return m


def member_limit(inst):
    """Most members (not counting admins) the institution's plan allows; None = no limit."""
    from billing.university import current_for

    sub = current_for(inst)
    if sub is None:
        return None
    value = (sub.plan.limits or {}).get("max_members")
    return int(value) if value is not None else None


def check_member_room(inst):
    limit = member_limit(inst)
    if limit is None:
        return
    used = Membership.objects.filter(institution=inst, status=Membership.Status.ACTIVE).exclude(role=Membership.Role.ADMIN).count()
    if used >= limit:
        raise ValidationError({"detail": f"Your plan allows {limit} members. Upgrade to add more."})


USER_ROLE = {
    Membership.Role.LECTURER: User.Role.LECTURER,
    Membership.Role.STUDENT: User.Role.STUDENT,
    Membership.Role.MEMBER: User.Role.RESEARCHER,
}


def roles_for(inst):
    if inst.kind == Institution.Kind.ORGANIZATION:
        return [Membership.Role.MEMBER]
    return [Membership.Role.STUDENT, Membership.Role.LECTURER]


def decide(m, *, approve, actor, role=None, department=None, reason="", request=None):
    from notifications.models import Notification
    from notifications.services import notify

    if m.status != Membership.Status.PENDING:
        raise ValidationError({"detail": "This request is not waiting for a decision."})
    inst = m.institution
    with transaction.atomic():
        if approve:
            check_member_room(inst)
            role = role or m.role
            if role not in roles_for(inst):
                raise ValidationError({"role": "This role is not available here."})
            if department is not None and department.institution_id != inst.id:
                raise ValidationError({"department": "Unknown department."})
            m.role, m.department, m.status = role, department, Membership.Status.ACTIVE
            user = m.user
            if user.role in JOINERS and user.role != USER_ROLE[role]:
                user.role = USER_ROLE[role]
                user.save(update_fields=["role", "updated_at"])
        else:
            if not reason.strip():
                raise ValidationError({"reason": "Give a reason."})
            m.status, m.note = Membership.Status.REJECTED, reason.strip()[:500]
        m.decided_by, m.decided_at = actor, timezone.now()
        m.save()
        log_action(actor, "affiliation.approved" if approve else "affiliation.rejected", inst, request=request,
                   email=m.user.email, role=m.role, reason=reason)
    if approve:
        notify(m.user, f"Welcome to {inst.name}", f"Your request was approved. You are a {m.get_role_display().lower()} at {inst.name}.",
               kind=Notification.Kind.ACCOUNT, link="/dashboard")
    else:
        notify(m.user, f"{inst.name} did not approve your request", reason, kind=Notification.Kind.ACCOUNT, link="/affiliation")
    return m


def leave_pending(user, *, request=None):
    """Withdraw a pending request (to ask another university, for example)."""
    m = Membership.objects.filter(user=user, status=Membership.Status.PENDING).exclude(role=Membership.Role.ADMIN).first()
    if m is None:
        raise ValidationError({"detail": "You have no pending request."})
    m.status = Membership.Status.REMOVED
    m.save(update_fields=["status", "updated_at"])
    log_action(user, "affiliation.withdrawn", m.institution, request=request)
    return m


def pending_q():
    return Q(status=Membership.Status.PENDING) & ~Q(role=Membership.Role.ADMIN)
