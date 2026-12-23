"""
Macaamiisha (Super Admin → Clients): qof kasta oo si toos ah u isticmaala SORES (arday, cilmi-baare,
macallin aan jaamacad ku xirnayn) iyo jaamacad kasta — xogtooda oo dhan hal meel.

Liiska: GET admin/clients?kind=&segment=&status=&plan=&search=&page=
Faahfaahin: GET admin/clients/{individual|university}/{id}
"""

from collections import defaultdict
from decimal import Decimal

from django.db.models import Count, Exists, OuterRef, Q, Sum

from accounts.models import User
from institutions.models import Institution, Membership
from repositories.models import Repository
from research.models import PublicationRequest, ResearchProject
from support.models import SupportTicket

from .models import Payment, Subscription

S = Subscription.Status
CLIENT_ROLES = [User.Role.STUDENT, User.Role.RESEARCHER, User.Role.LECTURER]
KINDS = ("individual", "university", "organization")
SEGMENTS = ("academic", "industry")
OPEN_TICKETS = [SupportTicket.Status.OPEN, SupportTicket.Status.IN_PROGRESS, SupportTicket.Status.WAITING_USER]


def _iso(dt):
    return dt.isoformat() if dt else None


def _money(rows):
    """[{currency, total}] → {"USD": "12.00"}."""
    out = {}
    for r in rows:
        out[r["currency"]] = f"{(r['total'] or Decimal('0')):.2f}"
    return out


def individuals_qs():
    """Isticmaalayaasha macaamiisha ah: arday / cilmi-baare / macallin aan xubin ka ahayn jaamacad."""
    member = Membership.objects.filter(user=OuterRef("pk"), status=Membership.Status.ACTIVE)
    personal = Subscription.objects.filter(user=OuterRef("pk")).exclude(status=S.CANCELLED)
    return (
        User.objects.filter(Q(role__in=CLIENT_ROLES) | Exists(personal), is_superuser=False)
        .exclude(status=User.Status.DELETED)
        .filter(~Exists(member) | Exists(personal))
    )


def _status_q(status, field):
    current = Subscription.objects.filter(**{field: OuterRef("pk")}).exclude(status=S.CANCELLED)
    if status == "none":
        return ~Exists(current)
    return Exists(current.filter(status=status))


def _plan_q(slug, field):
    return Exists(Subscription.objects.filter(**{field: OuterRef("pk"), "plan__slug": slug}).exclude(status=S.CANCELLED))


def segment_of_user(user):
    """Academic ama Industry: qofka is-diiwaangeliyay "industry" waa Industry, inta kale waa Academic."""
    return "industry" if user.signup_type == User.SignupType.INDUSTRY else "academic"


def filtered(kind="", status="", plan="", search="", segment=""):
    users = individuals_qs() if kind in ("", "individual") else User.objects.none()
    unis = Institution.objects.all()
    if kind:
        unis = unis.filter(kind=kind)
    if segment:
        unis = unis.filter(kind="organization" if segment == "industry" else "university")
    if segment == "industry":
        users = users.filter(signup_type=User.SignupType.INDUSTRY)
    elif segment == "academic":
        users = users.exclude(signup_type=User.SignupType.INDUSTRY)
    if search:
        users = users.filter(
            Q(full_name__icontains=search) | Q(email__icontains=search) | Q(phone__icontains=search) | Q(organization__icontains=search)
        )
        unis = unis.filter(
            Q(name__icontains=search) | Q(domain__icontains=search) | Q(contact_email__icontains=search)
            | Q(contact_name__icontains=search) | Q(contact_phone__icontains=search) | Q(city__icontains=search)
            | Q(country__icontains=search)
            | Q(memberships__role=Membership.Role.ADMIN, memberships__user__email__icontains=search)
        ).distinct()
    if status:
        users = users.filter(_status_q(status, "user"))
        unis = unis.filter(_status_q(status, "institution"))
    if plan:
        users = users.filter(_plan_q(plan, "user"))
        unis = unis.filter(_plan_q(plan, "institution"))
    return users, unis


def summary():
    users = individuals_qs()
    unis = Institution.objects.all()
    subs = Subscription.objects.exclude(status=S.CANCELLED).filter(
        Q(user__in=users) | Q(institution__isnull=False)
    )
    by_status = defaultdict(int)
    for row in subs.values("status").annotate(n=Count("id")):
        by_status[row["status"]] = row["n"]
    revenue = Payment.objects.filter(status=Payment.Status.PAID).filter(
        Q(subscription__user__in=users) | Q(subscription__institution__isnull=False)
    ).values("currency").annotate(total=Sum("amount"))
    return {
        "total": users.count() + unis.count(),
        "individuals": users.count(),
        "universities": unis.filter(kind="university").count(),
        "institutions": unis.filter(kind="organization").count(),
        "active": by_status[S.ACTIVE],
        "trial": by_status[S.TRIAL],
        "awaiting_payment": Payment.objects.filter(status=Payment.Status.PENDING, subscription__in=subs).values("subscription").distinct().count(),
        "revenue": _money(revenue),
    }


def _current_subs(field, ids):
    out = {}
    for sub in (
        Subscription.objects.filter(**{f"{field}__in": ids}).exclude(status=S.CANCELLED)
        .select_related("plan").order_by("-created_at")
    ):
        out.setdefault(getattr(sub, f"{field}_id"), sub)
    return out


def _paid(field, ids):
    out = defaultdict(dict)
    for r in (
        Payment.objects.filter(status=Payment.Status.PAID, **{f"subscription__{field}__in": ids})
        .values(f"subscription__{field}", "currency").annotate(total=Sum("amount"))
    ):
        out[r[f"subscription__{field}"]][r["currency"]] = f"{r['total']:.2f}"
    return out


def _pending(field, ids):
    return set(
        Payment.objects.filter(status=Payment.Status.PENDING, **{f"subscription__{field}__in": ids})
        .exclude(subscription__status=S.CANCELLED).values_list(f"subscription__{field}", flat=True)
    )


def _counts(qs, key, ids):
    return {r[key]: r["n"] for r in qs.filter(**{f"{key}__in": ids}).values(key).annotate(n=Count("id"))}


def _sub_brief(sub):
    if sub is None:
        return None
    return {
        "id": str(sub.id),
        "status": sub.status,
        "plan": {"id": str(sub.plan_id), "name": sub.plan.name, "slug": sub.plan.slug, "is_free": sub.plan.is_free},
        "billing_period": sub.billing_period or sub.plan.interval,
        "started_at": _iso(sub.started_at),
        "current_period_start": _iso(sub.current_period_start),
        "current_period_end": _iso(sub.current_period_end),
        "trial_ends_at": _iso(sub.trial_ends_at),
    }


def page_rows(users, unis, page, page_size):
    """Liis isku-dhafan (ugu cusub marka hore), kadib xogta bogga oo keliya ayaa la buuxiyaa."""
    light = [("individual", pk, created) for pk, created in users.values_list("pk", "created_at")]
    light += list(unis.values_list("kind", "pk", "created_at"))
    light.sort(key=lambda r: r[2], reverse=True)
    count = len(light)
    chunk = light[(page - 1) * page_size : page * page_size]
    user_ids = [pk for kind, pk, _ in chunk if kind == "individual"]
    uni_ids = [pk for kind, pk, _ in chunk if kind != "individual"]

    people = {u.pk: u for u in User.objects.filter(pk__in=user_ids)}
    schools = {i.pk: i for i in Institution.objects.filter(pk__in=uni_ids)}
    u_subs, i_subs = _current_subs("user", user_ids), _current_subs("institution", uni_ids)
    u_paid, i_paid = _paid("user", user_ids), _paid("institution", uni_ids)
    u_pending, i_pending = _pending("user", user_ids), _pending("institution", uni_ids)
    u_research = _counts(ResearchProject.objects, "owner", user_ids)
    i_research = _counts(ResearchProject.objects, "institution", uni_ids)
    u_repos = _counts(Repository.objects, "owner", user_ids)
    members = _counts(Membership.objects.filter(status=Membership.Status.ACTIVE), "institution", uni_ids)
    admins = {}
    for m in (
        Membership.objects.filter(institution_id__in=uni_ids, role=Membership.Role.ADMIN, status=Membership.Status.ACTIVE)
        .select_related("user").order_by("created_at")
    ):
        admins.setdefault(m.institution_id, m.user)

    rows = []
    for kind, pk, _ in chunk:
        if kind == "individual":
            u = people[pk]
            rows.append({
                "kind": kind, "id": str(u.pk), "name": u.full_name, "email": u.email, "phone": u.phone,
                "segment": segment_of_user(u), "signup_type": u.signup_type,
                "location": u.organization, "account_status": u.status, "role": u.role,
                "subscription": _sub_brief(u_subs.get(pk)), "paid": u_paid.get(pk, {}),
                "pending_payment": pk in u_pending, "research": u_research.get(pk, 0),
                "repositories": u_repos.get(pk, 0), "members": None, "joined_at": _iso(u.date_joined),
                "last_login": _iso(u.last_login),
            })
        else:
            i = schools[pk]
            admin = admins.get(pk)
            rows.append({
                "kind": kind, "id": str(i.pk), "name": i.name, "segment": "industry" if i.kind == "organization" else "academic", "signup_type": "",
                "email": admin.email if admin else i.contact_email, "phone": i.contact_phone or (admin.phone if admin else ""),
                "location": ", ".join(x for x in (i.city, i.country) if x), "account_status": i.status, "role": None,
                "subscription": _sub_brief(i_subs.get(pk)), "paid": i_paid.get(pk, {}),
                "pending_payment": pk in i_pending, "research": i_research.get(pk, 0),
                "repositories": None, "members": members.get(pk, 0), "joined_at": _iso(i.created_at),
                "last_login": _iso(admin.last_login) if admin else None,
            })
    return count, rows


# ------------------------------------------------------------------ detail
def _person(u):
    return {
        "id": str(u.pk), "full_name": u.full_name, "email": u.email, "phone": u.phone, "role": u.role,
        "status": u.status, "last_login": _iso(u.last_login), "joined_at": _iso(u.date_joined),
    }


def _history(field, owner):
    from .serializers import PaymentSerializer, SubscriptionSerializer

    subs = (
        Subscription.objects.filter(**{field: owner}).select_related("plan", "user", "institution")
        .prefetch_related("payments").order_by("-created_at")
    )
    pays = Payment.objects.filter(**{f"subscription__{field}": owner}).select_related(
        "subscription__plan", "subscription__user", "subscription__institution", "recorded_by"
    ).order_by("-created_at")
    paid = pays.filter(status=Payment.Status.PAID).values("currency").annotate(total=Sum("amount"))
    return {
        "subscriptions": SubscriptionSerializer(subs, many=True).data,
        "payments": PaymentSerializer(pays, many=True).data,
        "paid_total": _money(paid),
    }


def _research(qs):
    projects = qs.select_related("owner").order_by("-created_at")
    reqs = PublicationRequest.objects.filter(project__in=qs)
    by_status = {r["status"]: r["n"] for r in reqs.values("status").annotate(n=Count("id"))}
    return {
        "total": projects.count(),
        "published": projects.filter(visibility=ResearchProject.Visibility.PUBLISHED).count(),
        "requests": by_status,
        "recent": [
            {"id": str(p.id), "title": p.title, "visibility": p.visibility, "owner": p.owner.full_name,
             "created_at": _iso(p.created_at)}
            for p in projects[:10]
        ],
    }


def _tickets(qs):
    return {
        "total": qs.count(),
        "open": qs.filter(status__in=OPEN_TICKETS).count(),
        "recent": [
            {"id": str(t.id), "subject": t.subject, "status": t.status, "created_at": _iso(t.created_at)}
            for t in qs.order_by("-created_at")[:5]
        ],
    }


def individual_detail(user):
    from accounts.models import UserSession
    from django.utils import timezone

    repos = Repository.objects.filter(owner=user).annotate(n=Count("research_projects")).order_by("-updated_at")
    return {
        "kind": "individual",
        "profile": {
            **_person(user),
            "signup_type": user.signup_type, "locale": user.locale, "organization": user.organization,
            "research_interests": user.research_interests, "bio": user.bio, "status_reason": user.status_reason,
        },
        **_history("user", user),
        "research": _research(ResearchProject.objects.filter(owner=user)),
        "repositories": [
            {"id": str(r.id), "name": r.name, "status": r.status, "research": r.n, "updated_at": _iso(r.updated_at)}
            for r in repos
        ],
        "support": _tickets(SupportTicket.objects.filter(requester=user)),
        "sessions": UserSession.objects.filter(user=user, revoked_at__isnull=True, expires_at__gt=timezone.now()).count(),
    }


def university_detail(inst):
    members = Membership.objects.filter(institution=inst).select_related("user").order_by("role", "user__full_name")
    by_role = defaultdict(int)
    for m in members:
        if m.status == Membership.Status.ACTIVE:
            by_role[m.role] += 1
    return {
        "kind": inst.kind,
        "profile": {
            "id": str(inst.pk), "name": inst.name, "domain": inst.domain, "country": inst.country, "city": inst.city,
            "contact_name": inst.contact_name, "contact_email": inst.contact_email, "contact_phone": inst.contact_phone,
            "message": inst.message, "status": inst.status, "verified": inst.verified,
            "rejection_reason": inst.rejection_reason, "suspension_reason": inst.suspension_reason,
            "decided_at": _iso(inst.decided_at), "joined_at": _iso(inst.created_at),
        },
        **_history("institution", inst),
        "members": {
            "by_role": dict(by_role),
            "list": [
                {**_person(m.user), "membership_role": m.role, "membership_status": m.status, "member_since": _iso(m.created_at)}
                for m in members[:200]
            ],
        },
        "research": _research(ResearchProject.objects.filter(institution=inst)),
        "support": _tickets(SupportTicket.objects.filter(institution=inst)),
    }
