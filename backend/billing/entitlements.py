"""
What a person's plan allows right now: limits and features, enforced on the server.

Rules, in order:
1. Super Admins, and the admins of a university or organization whose workspace is usable
   (accounts.rbac.managed_institution_id), have no plan limits: the institution pays for its workspace.
   Students, lecturers and organization members keep their OWN plan (Free, or one they buy): being in an
   institution links them to it but does not change what their personal plan allows.
2. A person's own plan counts only while it is paid and running (billing.university.is_entitled):
   a plan picked on /onboarding that waits for payment (pending_payment) unlocks nothing.
3. Everyone else -- Free, waiting for payment, expired, suspended or no plan at all -- gets the Free plan.

Limits and features come from the Plan row (a Super Admin may change them in the dashboard) over the
defaults in billing/catalog.py. Plans from before the catalog keep their own stored limits; anything
they do not set stays open, so earlier subscribers lose nothing.
"""

from dataclasses import dataclass, field

from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException

from . import catalog

LIMIT_KEYS = tuple(catalog.LIMITS["free"])
FEATURE_KEYS = tuple(catalog.FEATURES["free"])


@dataclass
class Entitlements:
    tier: str  # free | plus | pro | scale | legacy | university | staff
    plan_name: str
    limits: dict = field(default_factory=dict)
    features: dict = field(default_factory=dict)

    def limit(self, key):
        return self.limits.get(key)

    def has(self, feature):
        return bool(self.features.get(feature))

    def as_dict(self):
        return {"tier": self.tier, "plan": self.plan_name, "limits": self.limits, "features": self.features}


UNLIMITED = {k: None for k in LIMIT_KEYS}
EVERYTHING = {k: True for k in FEATURE_KEYS}


class PlanLimitReached(APIException):
    """403 with code plan_limit (or plan_feature): the frontend offers an upgrade."""

    status_code = status.HTTP_403_FORBIDDEN
    default_code = "plan_limit"

    def __init__(self, detail, code="plan_limit", **extra):
        super().__init__({"detail": detail, "code": code, **extra})


def for_user(user):
    from accounts.models import User
    from accounts.rbac import managed_institution_id

    from .models import Plan
    from .services import current_subscription
    from .university import is_entitled

    if getattr(user, "role", None) == User.Role.SUPER_ADMIN:
        return Entitlements("staff", "SORES team", dict(UNLIMITED), dict(EVERYTHING))
    inst_id = managed_institution_id(user)
    if inst_id is not None:
        # The institution admin works on the institution's plan (its limits and features, if it sets any).
        from institutions.models import Institution

        from .university import current_for

        inst = Institution.objects.get(pk=inst_id)
        team = current_for(inst)
        if team:
            plan = team.plan
            limits = {k: v for k, v in (plan.limits or {}).items() if k in UNLIMITED}
            return Entitlements("university", plan.name, {**UNLIMITED, **limits}, {**EVERYTHING, **(plan.features or {})})
        return Entitlements("university", inst.name, dict(UNLIMITED), dict(EVERYTHING))

    sub = current_subscription("user", user)
    if sub is not None and is_entitled(sub):
        tier = catalog.tier_of_slug(sub.plan.slug)
        if tier is not None:
            return Entitlements(tier, sub.plan.name, catalog.row_limits(tier, sub.plan), catalog.row_features(tier, sub.plan))
        stored_limits, stored_features = sub.plan.limits or {}, sub.plan.features or {}
        return Entitlements(
            "legacy", sub.plan.name,
            {k: stored_limits.get(k) for k in LIMIT_KEYS},
            {k: bool(stored_features.get(k, True)) for k in FEATURE_KEYS},
        )

    free = Plan.objects.filter(slug=catalog.FREE_SLUG).first()
    return Entitlements("free", "Free", catalog.row_limits("free", free), catalog.row_features("free", free))


def check_room(ent, key, used, *, noun):
    """Raise 403 plan_limit when `used` already reaches the plan's limit for `key`."""
    limit = ent.limit(key)
    if limit is not None and used >= limit:
        raise PlanLimitReached(
            f"Your {ent.plan_name} plan allows {limit} {noun}. Upgrade your plan to add more.",
            limit=key, max=limit, used=used,
        )


def require_feature(ent, feature, *, what):
    if not ent.has(feature):
        raise PlanLimitReached(f"{what} is not included in your {ent.plan_name} plan. Upgrade to Pro to use it.",
                               code="plan_feature", feature=feature)


def month_start(now=None):
    now = timezone.localtime(now or timezone.now())
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def responses_this_month(owner):
    from forms.models import FormResponse

    return FormResponse.objects.filter(
        form__owner=owner, form__institution_id=getattr(owner,"workspace_id",None), status=FormResponse.Status.VALID, submitted_at__gte=month_start()
    ).count()


def usage(user):
    """Used / allowed for every limit (for /me and the plan page)."""
    from forms.models import Form
    from research.models import ResearchProject

    ent = for_user(user)
    used = {
        "max_projects": ResearchProject.objects.filter(owner=user, institution_id=getattr(user,"workspace_id",None)).count(),
        "max_forms": Form.objects.filter(owner=user, institution_id=getattr(user,"workspace_id",None)).count(),
        "max_responses_per_month": responses_this_month(user),
    }
    return {**ent.as_dict(), "used": used}
