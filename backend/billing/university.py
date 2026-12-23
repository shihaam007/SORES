"""
Subscription-ka jaamacadaha (University Pro): is-diiwaangelin, tijaabo 3 maalmood ah, lacag-bixin gacan ah
oo Super Admin xaqiijiyo, iyo dhicitaan (expiry). Waxay isticmaashaa isla Plan / Subscription / Payment-ka
qofka shakhsiga ah — subscription-ka jaamacaddu waa `institution=...` (user ma laha), sidaas darteed labaduba
way kala go'an yihiin.

Xaaladaha (Subscription.Status):
    trial                 3 maalmood oo bilaash ah (mar keliya jaamacad kasta)
    pending_payment       wali lacag lama soo gudbin
    pending_verification  lacag ayaa la soo gudbiyay, Super Admin ayaa xaqiijinaya
    active                lacagta waa la xaqiijiyay — Pro waa furan yahay
    rejected              lacagta ama diiwaangelinta waa la diiday (sababta: status_reason)
    suspended / expired / cancelled
Pro waxaa la helaa oo keliya `trial` (aan dhammaan) ama `active` (aan dhammaan) — eeg `entitled_q`.
"""

import re
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.audit import log_action

from .models import Payment, Plan, Subscription, TrialRecord
from .services import SELF_SERVICE_PROVIDERS, _meta, period_price

S = Subscription.Status
TRIAL_DAYS = 3  # go'aan ganacsi: tijaabadu waa 3 maalmood oo keliya
PERIOD_DAYS = {Plan.Interval.MONTH: 30, Plan.Interval.YEAR: 365}
# Lacag la soo gudbin karo marka subscription-ku ku jiro xaaladahan (active = cusboonaysiin).
CAN_PAY = {S.TRIAL, S.PENDING_PAYMENT, S.EXPIRED, S.REJECTED, S.ACTIVE}
REGISTRATION_REJECTED = "Registration rejected"
# Email-yada guud: domain-kooda looma isticmaalo aqoonsiga jaamacadda.
PUBLIC_EMAIL_DOMAINS = {
    "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com",
    "aol.com", "proton.me", "protonmail.com", "mail.com", "yandex.com", "gmx.com", "msn.com",
}


# ------------------------------------------------------------------ helpers
def entitled_q(prefix=""):
    """Q: subscription-ka bixiya Pro hadda (tijaabo socota ama active aan dhammaan)."""
    now = timezone.now()
    p = prefix
    return Q(**{f"{p}status": S.TRIAL, f"{p}trial_ends_at__gt": now}) | (
        Q(**{f"{p}status": S.ACTIVE})
        & (Q(**{f"{p}current_period_end__isnull": True}) | Q(**{f"{p}current_period_end__gt": now}))
    )


def is_entitled(sub):
    if sub is None:
        return False
    now = timezone.now()
    if sub.status == S.TRIAL:
        return bool(sub.trial_ends_at and sub.trial_ends_at > now)
    return sub.status == S.ACTIVE and (sub.current_period_end is None or sub.current_period_end > now)


def current_for(institution, *, lock=False):
    qs = Subscription.objects.filter(institution=institution).exclude(status=S.CANCELLED).select_related("plan")
    if lock:
        qs = qs.select_for_update()
    return qs.first()


def amount_for(plan, period):
    price = period_price(plan, period)
    if price is None or price <= 0:
        raise ValidationError({"billing_period": "This billing option is not available for this plan."})
    return price


def plan_kind(plan):
    """university | organization: which institutions a plan is for (custom "institution" quote plan: organizations)."""
    return "organization" if plan.segment == Plan.Segment.INDUSTRY or plan.slug == "institution" else "university"


def institution_plans(kind=None, *, include_free=False):
    """
    Qorshayaasha jaamacadaha ee la iibsan karo: firfircoon, lacag leh. kind = university | organization
    (segment academic | industry); include_free adds the Free institution plans (sign-up only).
    """
    if include_free or kind is not None:
        ensure_institution_plans()
    qs = Plan.objects.filter(audience=Plan.Audience.INSTITUTION, is_active=True, price__isnull=False)
    qs = qs.filter(price__gte=0) if include_free else qs.filter(price__gt=0)
    if kind is not None:
        qs = qs.filter(segment=KIND_SEGMENT[kind])
    return qs.order_by("price", "name")


# Institution kind -> Plan.segment of its plans.
KIND_SEGMENT = {"university": Plan.Segment.ACADEMIC, "organization": Plan.Segment.INDUSTRY}
# Plans every database has (manage.py sync_plans). Created once: later price changes made by a Super Admin stay.
INSTITUTION_DEFAULTS = [
    {"slug": "university-free", "name": "University Free", "segment": "academic", "price": Decimal("0"),
     "yearly_price": Decimal("0"), "limits": {"max_members": 10},
     "description": "Up to 10 students and lecturers, research tracking and supervision."},
    {"slug": "university-pro", "name": "University Pro", "segment": "academic", "price": Decimal("150"),
     "yearly_price": Decimal("1500"), "trial_enabled": True, "limits": {"max_members": None},
     "description": "Unlimited students and lecturers, departments, reports and the full research workspace."},
    {"slug": "organization-free", "name": "Organization Free", "segment": "industry", "price": Decimal("0"),
     "yearly_price": Decimal("0"), "limits": {"max_members": 10},
     "description": "Up to 10 members and a shared research workspace."},
    {"slug": "organization-pro", "name": "Organization Pro", "segment": "industry", "price": Decimal("300"),
     "yearly_price": Decimal("3000"), "limits": {"max_members": None},
     "description": "Unlimited members, departments, reports and the full research workspace."},
]


def ensure_institution_plans():
    for row in INSTITUTION_DEFAULTS:
        defaults = {k: v for k, v in row.items() if k != "slug"}
        Plan.objects.get_or_create(slug=row["slug"], defaults={**defaults, "audience": Plan.Audience.INSTITUTION,
                                                               "interval": Plan.Interval.MONTH, "currency": "USD"})


def plan_payload(plan):
    """Qorshe sida bogga qiimayaasha loo tuso (shakhsi iyo jaamacad): bil / sannad, qiimo-dhimis, tijaabo."""
    monthly = period_price(plan, Plan.Interval.MONTH)
    yearly = period_price(plan, Plan.Interval.YEAR)
    saving = None
    if monthly and yearly and monthly > 0:
        full = monthly * 12
        if yearly < full:
            saving = int(((full - yearly) / full * 100).quantize(Decimal("1")))
    return {
        "id": str(plan.id), "slug": plan.slug, "name": plan.name, "description": plan.description,
        "currency": plan.currency, "monthly_price": None if monthly is None else str(monthly), "yearly_price": None if yearly is None else str(yearly),
        "yearly_saving_percent": saving, "trial_enabled": plan.trial_enabled, "trial_days": TRIAL_DAYS,
        "audience": plan.audience, "segment": plan.segment, "is_free": plan.is_free, "custom": plan.price is None,
        "limits": plan.limits, "features": plan.features,
    }


def _norm_name(name):
    return re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()


def trial_keys(*, name, domain="", emails=()):
    """Aqoonsiyada jaamacadda ee tijaabada: magaca, domain-ka, iyo email-yada (domain-kooda haddii aan guud ahayn)."""
    keys = {(TrialRecord.Kind.NAME, _norm_name(name))}
    domains = {domain.strip().lower().lstrip("@")} if domain else set()
    for email in emails:
        email = (email or "").strip().lower()
        if not email:
            continue
        keys.add((TrialRecord.Kind.EMAIL, email))
        d = email.rsplit("@", 1)[-1]
        if d not in PUBLIC_EMAIL_DOMAINS:
            domains.add(d)
    keys |= {(TrialRecord.Kind.DOMAIN, d) for d in domains if d}
    return {(k, v[:254]) for k, v in keys if v}


def trial_used(keys):
    q = Q()
    for kind, value in keys:
        q |= Q(kind=kind, value=value)
    return bool(keys) and TrialRecord.objects.filter(q).exists()


def institution_trial_keys(inst):
    emails = [inst.contact_email]
    emails += list(inst.memberships.filter(role="admin").values_list("user__email", flat=True))
    return trial_keys(name=inst.name, domain=inst.domain, emails=emails)


def _record_trial(inst, keys):
    for kind, value in keys:
        TrialRecord.objects.get_or_create(kind=kind, value=value, defaults={"institution": inst})


def _start_trial(sub, now):
    sub.status, sub.status_reason = S.TRIAL, ""
    sub.trial_ends_at = now + timedelta(days=TRIAL_DAYS)
    sub.current_period_start, sub.current_period_end = now, sub.trial_ends_at


def _admins(inst):
    from accounts.models import User

    return list(User.objects.filter(memberships__institution=inst, memberships__role="admin",
                                    memberships__status="active"))


def _notify_super_admins(title, body, link):
    from accounts.models import User
    from notifications.models import Notification
    from notifications.services import notify

    notify(list(User.objects.filter(role=User.Role.SUPER_ADMIN, status=User.Status.ACTIVE)), title, body,
           kind=Notification.Kind.SYSTEM, link=link)


def _notify_admins(inst, title, body, link="/university/billing"):
    from notifications.models import Notification
    from notifications.services import notify

    notify(_admins(inst), title, body, kind=Notification.Kind.ACCOUNT, link=link)


def _check_provider(provider, reference):
    if provider not in SELF_SERVICE_PROVIDERS:
        raise ValidationError({"provider": "Choose how you paid."})
    reference = (reference or "").strip()
    if not reference:
        raise ValidationError({"reference": "Enter the transaction reference of your payment."})
    return reference[:120]


# ------------------------------------------------------------------ registration
def register_institution(data, *, request=None):
    """
    Is-diiwaangelinta jaamacadda (aan sugin ansixin): jaamacad `pending`, maamulaha jaamacadda
    (inst_admin) iyo subscription. `start_trial` -> 3 maalmood haddii aan horey loo isticmaalin;
    haddii kale lacagta (provider + reference) -> pending_verification; ama pending_payment.
    """
    from accounts.models import User
    from institutions.models import Institution, Membership

    plan, period = data["plan"], data["billing_period"]
    kind = data.get("kind", "university")
    custom = plan.price is None and kind == "organization"
    if plan_kind(plan) != kind or (custom and (data.get("start_trial") or data.get("provider") or data.get("reference"))):
        raise ValidationError({"plan": "Select a matching workspace plan. Custom plans require a quote."})
    if plan.audience != Plan.Audience.INSTITUTION or not plan.is_active or (not custom and not plan.price):
        raise ValidationError({"plan": "Choose a university plan."})
    amount = None if custom else amount_for(plan, period)
    admin_email = data["admin_email"].lower()
    keys = trial_keys(name=data["name"], domain=data.get("domain", ""), emails=[admin_email])
    start_trial = data.get("start_trial", False)
    if start_trial:
        if not plan.trial_enabled:
            raise ValidationError({"start_trial": "A free trial is not available for this plan."})
        if trial_used(keys):
            raise ValidationError({"start_trial": "A free trial has already been used for this university. "
                                                  "Choose Monthly or Yearly and submit your payment to continue."})
    reference = ""
    provider = data.get("provider", "")
    if not start_trial and provider:
        reference = _check_provider(provider, data.get("reference", ""))

    now = timezone.now()
    with transaction.atomic():
        inst = Institution.objects.create(
            kind=kind,
            name=data["name"], slug=Institution.unique_slug(data["name"]), domain=data.get("domain", ""),
            country=data.get("country", ""), city=data.get("city", ""), contact_phone=data.get("contact_phone", ""),
            message=data.get("message", ""), contact_name=data["admin_full_name"], contact_email=admin_email,
            status=Institution.Status.PENDING,
        )
        admin = User.objects.create_user(
            admin_email, data["admin_password"], full_name=data["admin_full_name"], role=User.Role.INST_ADMIN,
            locale=data.get("locale") or "en",
        )
        Membership.objects.create(user=admin, institution=inst, role=Membership.Role.ADMIN)
        sub = Subscription(plan=plan, institution=inst, billing_period=period, started_at=now,
                           current_period_start=now, current_period_end=None, status=S.PENDING_PAYMENT)
        if start_trial:
            _start_trial(sub, now)
        elif reference:
            sub.status = S.PENDING_VERIFICATION
        sub.save()
        if start_trial:
            _record_trial(inst, keys)
        if reference:
            Payment.objects.create(subscription=sub, provider=provider, amount=amount, currency=plan.currency,
                                   status=Payment.Status.PENDING, reference=reference, recorded_by=admin,
                                   note=f"Submitted at registration ({period}ly billing).")
        log_action(admin, "institution.registered", inst, request=request, name=inst.name,
                   admin_email=admin_email, plan=plan.name, billing_period=period, subscription_status=sub.status)
        _notify_super_admins(f"New {kind}: {inst.name}",
                             "An organization registered and is waiting for review.", "/admin/institutions")
        if reference:
            _notify_super_admins(f"Payment to verify: {inst.name}",
                                 f"{amount} {plan.currency} — reference {reference}.", "/admin/subscriptions")
    return inst, admin, sub


def signed_up_in_app(inst):
    """Registered from /onboarding (review first, then pay) rather than the older public form (may pay at once)."""
    from institutions.models import Membership

    return Membership.objects.filter(institution=inst, role=Membership.Role.ADMIN,
                                     user__signup_type__in=["university", "organization"]).exists()


def register_for_user(user, *, kind, plan, billing_period, name, domain="", country="", city="", contact_phone="",
                      message="", request=None):
    """
    Sign-up as a university or organization (from /onboarding): the person who signed up becomes its admin.
    The institution waits for SORES review (`pending`); its plan opens after approval -- Free at once, a paid
    plan once its payment is confirmed (pending_payment until then). No trial on this path.
    """
    from accounts.models import User
    from institutions.models import Institution, Membership

    if plan.audience != Plan.Audience.INSTITUTION or not plan.is_active or plan.price is None \
            or plan.segment != KIND_SEGMENT[kind]:
        raise ValidationError({"plan": "Choose one of the plans for this kind of account."})
    if user.role not in (User.Role.STUDENT, User.Role.RESEARCHER):
        raise ValidationError({"detail": "This account cannot register an institution."})
    domain = (domain or "").strip().lower().lstrip("@")
    if kind == Institution.Kind.UNIVERSITY:
        if not re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", domain or ""):
            raise ValidationError({"domain": "Enter the university's email domain, e.g. simad.edu.so."})
        if domain in PUBLIC_EMAIL_DOMAINS:
            raise ValidationError({"domain": "Use the university's own email domain."})
    if domain and Institution.objects.filter(domain__iexact=domain).exclude(
            status__in=[Institution.Status.REJECTED]).exists():
        raise ValidationError({"domain": "An institution with this domain is already registered on SORES."})
    if Membership.objects.filter(user=user, status__in=["active", "pending"]).exists():
        raise ValidationError({"detail": "Leave your current institution first."})
    now = timezone.now()
    with transaction.atomic():
        inst = Institution.objects.create(
            kind=kind, name=name.strip(), slug=Institution.unique_slug(name), domain=domain, country=country,
            city=city, contact_phone=contact_phone, message=message, contact_name=user.full_name,
            contact_email=user.email, status=Institution.Status.PENDING,
        )
        user.role = User.Role.INST_ADMIN
        user.signup_type = kind
        user.save(update_fields=["role", "signup_type", "updated_at"])
        Membership.objects.create(user=user, institution=inst, role=Membership.Role.ADMIN)
        sub = Subscription.objects.create(plan=plan, institution=inst, billing_period=billing_period, started_at=now,
                                          current_period_start=now, current_period_end=None, status=S.PENDING_PAYMENT)
        log_action(user, "institution.registered", inst, request=request, name=inst.name, kind=kind,
                   admin_email=user.email, plan=plan.name, billing_period=billing_period, subscription_status=sub.status)
        _notify_super_admins(f"New {kind}: {inst.name}", f"A {kind} registered and is waiting for review.",
                             "/admin/institutions")
    return inst, sub


# ------------------------------------------------------------------ university admin: pay
def submit_payment(inst, *, actor, billing_period, provider, reference, plan=None, request=None):
    reference = _check_provider(provider, reference)
    with transaction.atomic():
        sub = current_for(inst, lock=True)
        if sub is None:
            raise ValidationError({"detail": "Your university has no subscription. Contact the SORES team."})
        if sub.status not in CAN_PAY:
            raise ValidationError({"detail": f"A payment cannot be submitted while the subscription is {sub.status}."})
        if sub.payments.filter(status=Payment.Status.PENDING).exists():
            raise ValidationError({"detail": "A payment is already waiting for verification."})
        upgrade_to = None
        if plan is not None and plan.id != sub.plan_id:
            if plan_kind(plan) != inst.kind or plan.audience != Plan.Audience.INSTITUTION or not plan.is_active or not plan.price:
                raise ValidationError({"plan": "Choose a university plan."})
            if plan.segment != KIND_SEGMENT.get(inst.kind, plan.segment):
                raise ValidationError({"plan": "This plan is not offered for your institution."})
            if sub.status == S.ACTIVE and sub.plan.is_free:
                # Upgrade from Free: the free plan keeps running; the paid plan starts when the payment is confirmed.
                upgrade_to = plan
            elif sub.status == S.ACTIVE:
                raise ValidationError({"plan": "Contact the SORES team to change the plan of an active subscription."})
            else:
                sub.plan = plan
        elif sub.plan.is_free:
            raise ValidationError({"plan": "Choose the plan to upgrade to."})
        amount = amount_for(upgrade_to or sub.plan, billing_period)
        sub.billing_period = billing_period
        previous = sub.status
        # Tijaabo socota / active: way sii socdaan ilaa lacagta la xaqiijiyo.
        if not is_entitled(sub):
            sub.status, sub.status_reason = S.PENDING_VERIFICATION, ""
        sub.save(update_fields=["plan", "billing_period", "status", "status_reason", "updated_at"])
        payment = Payment.objects.create(
            subscription=sub, provider=provider, amount=amount, currency=(upgrade_to or sub.plan).currency,
            status=Payment.Status.PENDING, reference=reference, recorded_by=actor, plan=upgrade_to,
            note=f"Submitted by the university ({billing_period}ly billing).",
        )
        log_action(actor, "payment.submitted", payment, request=request, amount=str(amount),
                   currency=payment.currency, provider=provider, billing_period=billing_period,
                   **{"from": previous, "to": sub.status}, **_meta(sub))
        _notify_super_admins(f"Payment to verify: {inst.name}",
                             f"{amount} {payment.currency} — reference {reference}.", "/admin/subscriptions")
    return payment


# ------------------------------------------------------------------ super admin: verify
def approve_payment(payment, *, actor, request=None):
    """Lacag la xaqiijiyay -> subscription active, muddo cusub (bil / sannad)."""
    sub = payment.subscription
    if payment.status != Payment.Status.PENDING:
        raise ValidationError({"detail": f"Only pending payments can be approved (this one is {payment.status})."})
    if payment.gateway:
        raise ValidationError({"detail": "Online payments are confirmed by the payment gateway, not by hand. "
                                         "Use “Check with gateway”."})
    now = timezone.now()
    with transaction.atomic():
        payment.status, payment.paid_at = Payment.Status.PAID, now
        payment.save(update_fields=["status", "paid_at", "updated_at"])
        log_action(actor, "payment.approved", payment, request=request, amount=str(payment.amount),
                   currency=payment.currency, reference=payment.reference, **_meta(sub))
        if sub.institution_id:
            activate_from_payment(payment, actor=actor, request=request)
        else:
            from .services import activate_if_awaiting

            activate_if_awaiting(payment, actor=actor, request=request)
    return payment


def activate_from_payment(payment, *, actor, request=None):
    """Subscription-ka jaamacadda: active ka dib lacag `paid` ah. Cusboonaysiin: muddadu way ku sii dhexdaa."""
    sub = payment.subscription
    if sub.status == S.CANCELLED:
        return None
    period = sub.billing_period or sub.plan.interval
    now = timezone.now()
    upgraded = payment.plan_id is not None and payment.plan_id != sub.plan_id
    if upgraded:
        # Free -> paid: the new plan and a fresh paid period start now.
        sub.plan = payment.plan
        sub.save(update_fields=["plan", "updated_at"])
    start = (sub.current_period_end
             if not upgraded and sub.status == S.ACTIVE and sub.current_period_end and sub.current_period_end > now else now)
    previous = sub.status
    sub.status, sub.status_reason = S.ACTIVE, "Payment verified."
    sub.current_period_start = now if previous != S.ACTIVE or upgraded else sub.current_period_start
    sub.current_period_end = start + timedelta(days=PERIOD_DAYS.get(period, 30))
    sub.save(update_fields=["status", "status_reason", "current_period_start", "current_period_end", "updated_at"])
    log_action(actor, "subscription.activated", sub, request=request, reason="Payment verified.",
               billing_period=period, period_end=sub.current_period_end.isoformat(),
               **{"from": previous, "to": S.ACTIVE}, **_meta(sub))
    _notify_admins(sub.institution, f"{sub.plan.name} is active",
                   f"Your payment was verified. Your subscription runs until {sub.current_period_end:%d %b %Y}.")
    return sub


def reject_payment(payment, *, actor, reason, request=None):
    sub = payment.subscription
    if payment.status != Payment.Status.PENDING:
        raise ValidationError({"detail": f"Only pending payments can be rejected (this one is {payment.status})."})
    with transaction.atomic():
        payment.status, payment.note = Payment.Status.FAILED, reason
        payment.save(update_fields=["status", "note", "updated_at"])
        log_action(actor, "payment.rejected", payment, request=request, amount=str(payment.amount),
                   currency=payment.currency, reference=payment.reference, reason=reason, **_meta(sub))
        if sub.institution_id:
            on_payment_failed(payment, actor=actor, reason=reason, request=request)
    return payment


def on_payment_failed(payment, *, actor, reason, request=None):
    """Lacag la diiday: haddii tijaabo / active ay socoto way sii socotaa; haddii kale -> rejected."""
    sub = payment.subscription
    if sub.status != S.PENDING_VERIFICATION:
        return sub
    sub.status, sub.status_reason = S.REJECTED, reason
    sub.save(update_fields=["status", "status_reason", "updated_at"])
    log_action(actor, "subscription.rejected", sub, request=request, reason=reason,
               **{"from": S.PENDING_VERIFICATION, "to": S.REJECTED}, **_meta(sub))
    _notify_admins(sub.institution, "Payment not verified", reason or "Please check the details and submit again.")
    return sub


# ------------------------------------------------------------------ super admin: subscription actions
def admin_activate(sub, *, actor, reason="", request=None):
    """
    Dib u fur subscription la hakiyay — xaaladdii hore ayaa la soo celiyaa, Pro lama siiyo lacag la'aan:
    tijaabo (aan lacag la xaqiijin) -> trial haddii ay wali socoto; active -> active haddii muddadu socoto.
    """
    if sub.status != S.SUSPENDED:
        raise ValidationError({"detail": f"Only suspended subscriptions can be reactivated (this one is {sub.status})."})
    now = timezone.now()
    was_trial = sub.trial_ends_at is not None and not sub.payments.filter(status=Payment.Status.PAID).exists()
    if was_trial:
        if sub.trial_ends_at <= now:
            raise ValidationError({"detail": "The free trial has ended. Approve a payment to activate it."})
        target = S.TRIAL
    else:
        if sub.current_period_end is not None and sub.current_period_end <= now:
            raise ValidationError({"detail": "The paid period has ended. Approve a new payment to activate it."})
        target = S.ACTIVE
    sub.status, sub.status_reason = target, reason
    sub.save(update_fields=["status", "status_reason", "updated_at"])
    log_action(actor, "subscription.activated", sub, request=request, reason=reason,
               **{"from": S.SUSPENDED, "to": target}, **_meta(sub))
    return sub


def grant_trial(sub, *, actor, reason="", request=None):
    """Super Admin: sii tijaabo 3 maalmood (xitaa haddii horey loo isticmaalay) — waa la diiwaangeliyaa."""
    if sub.status not in (S.PENDING_PAYMENT, S.EXPIRED, S.REJECTED):
        raise ValidationError({"detail": f"A trial cannot be given to a {sub.status} subscription."})
    now = timezone.now()
    previous = sub.status
    _start_trial(sub, now)
    sub.status_reason = reason
    sub.save(update_fields=["status", "status_reason", "trial_ends_at", "current_period_start",
                            "current_period_end", "updated_at"])
    _record_trial(sub.institution, institution_trial_keys(sub.institution))
    log_action(actor, "subscription.trial_granted", sub, request=request, reason=reason,
               trial_ends_at=sub.trial_ends_at.isoformat(), **{"from": previous, "to": S.TRIAL}, **_meta(sub))
    _notify_admins(sub.institution, "Free trial started", f"Your {TRIAL_DAYS}-day trial is active.")
    return sub


def end_trial(sub, *, actor, reason="", request=None):
    if sub.status != S.TRIAL:
        raise ValidationError({"detail": "This subscription is not on a trial."})
    _expire_trial(sub, now=timezone.now(), actor=actor, reason=reason or "Trial ended by an admin.", request=request)
    return sub


def _expire_trial(sub, *, now, actor=None, reason="Trial ended.", request=None):
    pending = sub.payments.filter(status=Payment.Status.PENDING).exists()
    target = S.PENDING_VERIFICATION if pending else S.EXPIRED
    sub.status, sub.status_reason = target, reason
    sub.trial_ends_at = min(sub.trial_ends_at or now, now)
    sub.current_period_end = sub.trial_ends_at
    sub.save(update_fields=["status", "status_reason", "trial_ends_at", "current_period_end", "updated_at"])
    log_action(actor, "subscription.trial_ended", sub, request=request, reason=reason,
               **{"from": S.TRIAL, "to": target}, **_meta(sub))


def sync_expired():
    """Tijaabooyinka iyo subscription-ada jaamacadaha ee dhammaaday -> expired (ama pending_verification)."""
    now = timezone.now()
    changed = 0
    for sub in Subscription.objects.filter(status=S.TRIAL, trial_ends_at__lte=now).select_related("plan", "institution", "user"):
        _expire_trial(sub, now=now)
        changed += 1
    for sub in Subscription.objects.filter(
        status=S.ACTIVE, institution__isnull=False, current_period_end__lte=now
    ).select_related("plan", "institution"):
        sub.status, sub.status_reason = S.EXPIRED, "Billing period ended."
        sub.save(update_fields=["status", "status_reason", "updated_at"])
        log_action(None, "subscription.expired", sub, **{"from": S.ACTIVE, "to": S.EXPIRED}, **_meta(sub))
        changed += 1
    return changed


# ------------------------------------------------------------------ institution status sync
def on_institution_rejected(inst, *, actor, reason, request=None):
    """Diiwaangelinta la diiday: subscription-ka (aan la joojin) -> rejected; lacagaha sugaya -> failed."""
    sub = current_for(inst)
    if sub is None or sub.status in (S.REJECTED, S.CANCELLED):
        return
    previous = sub.status
    sub.payments.filter(status=Payment.Status.PENDING).update(status=Payment.Status.FAILED,
                                                              note=f"{REGISTRATION_REJECTED}: {reason}"[:500])
    sub.status, sub.status_reason = S.REJECTED, f"{REGISTRATION_REJECTED}: {reason}"
    sub.save(update_fields=["status", "status_reason", "updated_at"])
    log_action(actor, "subscription.rejected", sub, request=request, reason=reason,
               **{"from": previous, "to": S.REJECTED}, **_meta(sub))


def on_institution_approved(inst, *, actor, request=None):
    """
    Approved: a Free plan opens now; a paid plan waits for its payment (the admin is told to pay).
    Jaamacad markii hore la diiday oo hadda la ansixiyay: subscription-ka -> pending_payment.
    """
    sub = current_for(inst)
    if sub is not None and sub.status == S.PENDING_PAYMENT and sub.plan.is_free:
        sub.status, sub.current_period_end = S.ACTIVE, None
        sub.save(update_fields=["status", "current_period_end", "updated_at"])
        log_action(actor, "subscription.activated", sub, request=request, reason="Free plan, institution approved",
                   **{"from": S.PENDING_PAYMENT, "to": S.ACTIVE}, **_meta(sub))
        _notify_admins(inst, f"{inst.name} is approved", "Your workspace is open.", link="/university")
        return
    if sub is not None and sub.status == S.PENDING_PAYMENT:
        _notify_admins(inst, f"{inst.name} is approved", "Complete the payment to open your workspace.")
        return
    if sub is None or sub.status != S.REJECTED or not sub.status_reason.startswith(REGISTRATION_REJECTED):
        return
    sub.status, sub.status_reason = S.PENDING_PAYMENT, ""
    sub.save(update_fields=["status", "status_reason", "updated_at"])
    log_action(actor, "subscription.reopened", sub, request=request,
               **{"from": S.REJECTED, "to": S.PENDING_PAYMENT}, **_meta(sub))


# ------------------------------------------------------------------ summaries
def payment_payload(p):
    return {"id": str(p.id), "provider": p.provider, "amount": str(p.amount), "currency": p.currency,
            "status": p.status, "reference": p.reference, "note": p.note,
            "paid_at": p.paid_at.isoformat() if p.paid_at else None, "created_at": p.created_at.isoformat()}


def subscription_payload(sub):
    if sub is None:
        return None
    payments = list(sub.payments.order_by("-created_at")[:10])
    pending = next((p for p in payments if p.status == Payment.Status.PENDING), None)
    return {
        "id": str(sub.id), "status": sub.status, "status_reason": sub.status_reason, "entitled": is_entitled(sub),
        "plan": plan_payload(sub.plan), "billing_period": sub.billing_period or sub.plan.interval,
        "started_at": sub.started_at.isoformat(),
        "current_period_start": sub.current_period_start.isoformat(),
        "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
        "trial_ends_at": sub.trial_ends_at.isoformat() if sub.trial_ends_at else None,
        "pending_payment": payment_payload(pending) if pending else None,
        "payments": [payment_payload(p) for p in payments],
    }
