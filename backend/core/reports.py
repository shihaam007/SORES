"""
Warbixinnada isticmaalka. Hal function ayaa u adeegta Super Admin (platform-ka oo dhan)
iyo Institution Admin (`institution_id` -> jaamacaddiisa oo keliya; xog kale lagama soo saaro).
"""

from datetime import date, datetime, time, timedelta

from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.models import LoginAttempt, User
from institutions.models import Institution, Membership
from research.models import PublicationRequest, ResearchProject
from support.models import SupportTicket

MAX_DAYS = 366


def parse_range(params):
    """?from=YYYY-MM-DD&to=YYYY-MM-DD (default 30-kii maalmood ee u dambeeyay)."""
    today = timezone.localdate()
    try:
        end = date.fromisoformat(params.get("to")) if params.get("to") else today
        start = date.fromisoformat(params.get("from")) if params.get("from") else end - timedelta(days=29)
    except ValueError:
        raise ValidationError({"detail": "Dates must look like 2026-01-31."}) from None
    if start > end:
        raise ValidationError({"detail": "`from` must be before `to`."})
    if (end - start).days + 1 > MAX_DAYS:
        raise ValidationError({"detail": f"Choose at most {MAX_DAYS} days."})
    return start, end


def _bounds(start, end):
    tz = timezone.get_current_timezone()
    return datetime.combine(start, time.min, tz), datetime.combine(end + timedelta(days=1), time.min, tz)


def _daily(qs, field, start, end, distinct="id"):
    rows = {
        r["day"]: r["n"]
        for r in qs.annotate(day=TruncDate(field)).values("day").annotate(n=Count(distinct, distinct=True))
    }
    days = (end - start).days + 1
    return [{"date": str(d), "count": rows.get(d, 0)} for d in (start + timedelta(days=i) for i in range(days))]


def usage_report(start, end, institution_id=None):
    lo, hi = _bounds(start, end)
    in_range = Q(created_at__gte=lo, created_at__lt=hi)

    users = User.objects.exclude(status=User.Status.DELETED)
    members = Membership.objects.filter(status=Membership.Status.ACTIVE)
    projects = ResearchProject.objects.all()
    requests = PublicationRequest.objects.all()
    tickets = SupportTicket.objects.all()
    logins = LoginAttempt.objects.filter(result=LoginAttempt.Result.SUCCESS, user__isnull=False)

    if institution_id is not None:
        member_ids = members.filter(institution_id=institution_id).values("user_id")
        users = users.filter(pk__in=member_ids)
        projects = projects.filter(institution_id=institution_id)
        requests = requests.filter(institution_id=institution_id)
        tickets = tickets.filter(institution_id=institution_id)
        logins = logins.filter(user_id__in=member_ids)
        new_users = members.filter(institution_id=institution_id).filter(in_range)  # ku biiray jaamacadda
    else:
        new_users = users.filter(in_range)

    logins_r = logins.filter(in_range)
    by_role = {r: 0 for r in User.Role.values}
    by_role.update({r["role"]: r["n"] for r in users.values("role").annotate(n=Count("id"))})
    req_r = requests.filter(in_range)
    decided_r = requests.filter(decided_at__gte=lo, decided_at__lt=hi)

    return {
        "range": {"from": str(start), "to": str(end)},
        "users": {
            "total": users.count(),
            "by_role": by_role,
            "new": new_users.count(),
            "active": logins_r.values("user_id").distinct().count(),
        },
        "logins": {"successful": logins_r.count()},
        "research": {
            "total_projects": projects.count(),
            "new_projects": projects.filter(in_range).count(),
            "published_total": projects.filter(visibility=ResearchProject.Visibility.PUBLISHED).count(),
            "publication_requests": req_r.count(),
            "approved": decided_r.filter(status=PublicationRequest.Status.APPROVED).count(),
            "rejected": decided_r.filter(status=PublicationRequest.Status.REJECTED).count(),
            "pending_now": requests.filter(status__in=["pending_supervisor", "pending_approval"]).count(),
        },
        "support": {
            "opened": tickets.filter(in_range).count(),
            "resolved": tickets.filter(resolved_at__gte=lo, resolved_at__lt=hi).count(),
            "open_now": tickets.exclude(status__in=["resolved", "closed"]).count(),
        },
        "daily": {
            "new_users": _daily(new_users, "created_at", start, end),
            "active_users": _daily(logins_r, "created_at", start, end, distinct="user_id"),
            "new_projects": _daily(projects.filter(in_range), "created_at", start, end),
        },
    }


def institutions_report(start, end):
    """Super Admin: hal saf jaamacad kasta (approved)."""
    lo, hi = _bounds(start, end)
    active_m = Q(memberships__status=Membership.Status.ACTIVE)
    rows = (
        Institution.objects.filter(status=Institution.Status.APPROVED)
        .annotate(
            students=Count("memberships", filter=active_m & Q(memberships__role="student"), distinct=True),
            lecturers=Count("memberships", filter=active_m & Q(memberships__role="lecturer"), distinct=True),
            projects=Count("research_projects", distinct=True),
            published=Count("research_projects", filter=Q(research_projects__visibility="published"), distinct=True),
            new_projects=Count(
                "research_projects",
                filter=Q(research_projects__created_at__gte=lo, research_projects__created_at__lt=hi),
                distinct=True,
            ),
            pending_requests=Count(
                "publication_requests",
                filter=Q(publication_requests__status__in=["pending_supervisor", "pending_approval"]),
                distinct=True,
            ),
            open_tickets=Count("support_tickets", filter=~Q(support_tickets__status__in=["resolved", "closed"]), distinct=True),
        )
        .order_by("name")
    )
    active_users = {
        r["user__memberships__institution"]: r["n"]
        for r in LoginAttempt.objects.filter(
            result=LoginAttempt.Result.SUCCESS, created_at__gte=lo, created_at__lt=hi,
            user__memberships__status=Membership.Status.ACTIVE,
        )
        .values("user__memberships__institution")
        .annotate(n=Count("user_id", distinct=True))
    }
    return {
        "range": {"from": str(start), "to": str(end)},
        "institutions": [
            {
                "id": str(i.id), "name": i.name, "students": i.students, "lecturers": i.lecturers,
                "projects": i.projects, "new_projects": i.new_projects, "published": i.published,
                "pending_requests": i.pending_requests, "open_tickets": i.open_tickets,
                "active_users": active_users.get(i.id, 0),
            }
            for i in rows
        ],
    }
