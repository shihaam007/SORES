"""
The SORES plan catalog: plan names, prices, default limits and features, and the comparison table.

Every price below is a placeholder in USD. `annual` is the monthly equivalent when billed yearly;
the yearly total is annual x 12. The onboarding page, /pricing and the server-side checks all read
this file. `manage.py sync_plans` copies it into the Plan table (prices, limits and feature flags) and
retires the plans it replaced. After that, a Super Admin may change a plan's limits in the admin
dashboard: enforcement (billing/entitlements.py) reads the Plan row and falls back to these defaults.

Account type (academic / industry), user role (student, lecturer, ...) and plan (free, plus, pro,
scale) are separate things: the catalog only decides which plans an account type may choose.
"""

from decimal import Decimal

FREE_SLUG = "free"
DEFAULT_PLAN = "pro"
ACCOUNT_TYPES = ("academic", "industry")
PERIODS = ("month", "year")
TIERS = ("free", "plus", "pro", "scale")

# Order = display order. Prices per account type; a plan missing an account type is not offered to it.
PLANS = {
    "plus": {
        "name": "Plus",
        "description": "For individual researchers starting their first projects and surveys.",
        "per_user": False,
        "recommended": False,
        "prices": {
            "academic": {"monthly": Decimal("15"), "annual": Decimal("10")},
        },
    },
    "pro": {
        "name": "Pro",
        "description": "For advanced researchers who run several projects and larger surveys.",
        "per_user": False,
        "recommended": True,
        "prices": {
            "academic": {"monthly": Decimal("45"), "annual": Decimal("30")},
            "industry": {"monthly": Decimal("60"), "annual": Decimal("40")},
        },
    },
    "scale": {
        "name": "Scale",
        "description": "For universities and research teams. Priced per user.",
        "per_user": True,
        "recommended": False,
        "prices": {
            "academic": {"monthly": Decimal("100"), "annual": Decimal("70")},
            "industry": {"monthly": Decimal("200"), "annual": Decimal("150")},
        },
    },
}
FREE = {"name": "Free", "description": "Basic research tools to get started, free forever."}

# ---------------------------------------------------------------- limits and features (enforced)
# None = unlimited. Enforced by billing/entitlements.py:
#   max_projects             research projects a person may own           (research/views.py)
#   max_forms                surveys a person may own: no limit on any plan; a Super Admin can still
#                            set one on a Plan row                        (forms/views.py)
#   max_responses_per_month  valid survey responses per calendar month, across all of a person's
#                            surveys; extra responses are kept as "held"  (forms/public_views.py)
#   max_collaborators        collaborators per survey                     (forms/views.py)
LIMITS = {
    "free": {"max_projects": 2, "max_forms": None, "max_responses_per_month": 500, "max_collaborators": 0},
    "plus": {"max_projects": 2, "max_forms": None, "max_responses_per_month": 500, "max_collaborators": 0},
    "pro": {"max_projects": 10, "max_forms": None, "max_responses_per_month": 5000, "max_collaborators": 5},
    "scale": {"max_projects": None, "max_forms": None, "max_responses_per_month": None, "max_collaborators": None},
}
#   ai_assistant       the AI Research Assistant (/chat)                       (assistant/views.py)
#   csv_export         CSV export of survey responses                          (forms/views.py)
#   excel_export       Excel (.xlsx) export of survey responses                (forms/views.py)
# Supervisor review is not a plan switch: a supervisor must be a lecturer of the researcher's own
# university (research/serializers.py), so it comes with a university workspace.
FEATURES = {
    "free": {"ai_assistant": False, "csv_export": False, "excel_export": False},
    "plus": {"ai_assistant": False, "csv_export": False, "excel_export": False},
    "pro": {"ai_assistant": True, "csv_export": True, "excel_export": True},
    "scale": {"ai_assistant": True, "csv_export": True, "excel_export": True},
}

# ---------------------------------------------------------------- "Compare all features"
# kind: limit    -> the plan's number from LIMITS (None = unlimited)
#       feature  -> on/off from FEATURES (enforced)
#       included -> available on every plan today
#       soon     -> planned, not built yet: shown as "Coming soon", never as available
#       university -> part of a university workspace (Scale), set up with the SORES team
# `tiers` = the plans it belongs to (for soon / university rows).
_ALL = list(TIERS)
COMPARE = [
    {"group": "research", "rows": [
        {"key": "max_projects", "kind": "limit"},
        {"key": "research_management", "kind": "included"},
        {"key": "supervisor_review", "kind": "university", "tiers": ["scale"]},
        {"key": "discovery", "kind": "soon", "tiers": _ALL},
        {"key": "references", "kind": "soon", "tiers": _ALL},
        {"key": "reports", "kind": "soon", "tiers": ["plus", "pro", "scale"]},
        {"key": "advanced_reports", "kind": "soon", "tiers": ["pro", "scale"]},
    ]},
    {"group": "surveys", "rows": [
        {"key": "max_forms", "kind": "limit"},
        {"key": "max_responses_per_month", "kind": "limit"},
        {"key": "summary_charts", "kind": "included"},
        {"key": "advanced_analytics", "kind": "soon", "tiers": ["pro", "scale"]},
        {"key": "csv_export", "kind": "feature"},
        {"key": "pdf_word_export", "kind": "soon", "tiers": ["plus", "pro", "scale"]},
        {"key": "excel_export", "kind": "feature"},
    ]},
    {"group": "ai", "rows": [
        {"key": "ai_assistant", "kind": "feature"},
        {"key": "max_collaborators", "kind": "limit"},
    ]},
    {"group": "teams", "rows": [
        {"key": key, "kind": "university", "tiers": ["scale"]}
        for key in (
            "workspace", "team_management", "rbac", "admin_dashboard", "approval_workflows",
            "repository", "usage_quota", "institution_analytics", "audit_logs", "member_management",
            "dedicated_support",
        )
    ]},
]

LABELS = {"academic": "Academic", "industry": "Industry"}


def plan_slug(key, account_type):
    """Plan.slug of a catalog plan for one account type, e.g. pro-industry."""
    return f"{key}-{account_type}"


def tier_of_slug(slug):
    """free / plus / pro / scale for a catalog plan slug, else None (older or university plans)."""
    if slug == FREE_SLUG:
        return "free"
    key = (slug or "").rsplit("-", 1)[0]
    return key if key in PLANS and slug.rsplit("-", 1)[-1] in ACCOUNT_TYPES else None


def is_available(key, account_type):
    return key in PLANS and account_type in PLANS[key]["prices"]


def plans_for(account_type):
    return [key for key in PLANS if is_available(key, account_type)]


def fallback_plan(key, account_type):
    """The plan to keep selected after the account type changes (Plus is academic only -> Pro)."""
    return key if is_available(key, account_type) else DEFAULT_PLAN


def amount(key, account_type, period):
    """What one user pays for one billing period: the monthly price, or the yearly total."""
    prices = PLANS[key]["prices"][account_type]
    return prices["monthly"] if period == "month" else prices["annual"] * 12


def row_limits(tier, row=None):
    """Limits of a tier: the Plan row's values (set by a Super Admin) over the catalog defaults."""
    stored = (row.limits or {}) if row is not None else {}
    return {k: stored.get(k, v) for k, v in LIMITS[tier].items()}


def row_features(tier, row=None):
    stored = (row.features or {}) if row is not None else {}
    return {k: bool(stored.get(k, v)) for k, v in FEATURES[tier].items()}


def public_payload(Plan=None):  # noqa: N803
    """The catalog for the browser (display only: the server never trusts prices sent back)."""
    rows = {p.slug: p for p in Plan.objects.filter(slug__in=_all_slugs())} if Plan is not None else {}
    free_row = rows.get(FREE_SLUG)
    out = {}
    for account_type in ACCOUNT_TYPES:
        items = []
        for key in plans_for(account_type):
            plan, prices = PLANS[key], PLANS[key]["prices"][account_type]
            row = rows.get(plan_slug(key, account_type))
            items.append({
                "key": key,
                "slug": plan_slug(key, account_type),
                "name": plan["name"],
                "description": plan["description"],
                "per_user": plan["per_user"],
                "recommended": plan["recommended"],
                "currency": "USD",
                "monthly": str(prices["monthly"]),
                "annual_monthly": str(prices["annual"]),
                "annual_total": str(prices["annual"] * 12),
                "limits": row_limits(key, row),
                "features": row_features(key, row),
            })
        out[account_type] = items
    free = {
        "key": "free", "slug": FREE_SLUG, "name": FREE["name"], "description": FREE["description"],
        "per_user": False, "recommended": False, "currency": "USD",
        "monthly": "0", "annual_monthly": "0", "annual_total": "0",
        "limits": row_limits("free", free_row), "features": row_features("free", free_row),
    }
    return {"plans": out, "free": free, "compare": COMPARE, "default_plan": DEFAULT_PLAN, "free_slug": FREE_SLUG}


def _all_slugs():
    return [FREE_SLUG, *(plan_slug(k, a) for k in PLANS for a in PLANS[k]["prices"])]


# Plans the catalog replaced. Deactivated by sync_plans, never deleted: current subscribers keep them.
RETIRED = ["student-pro", "researcher"]


def _merge_missing(stored, defaults):
    """Fill only the keys a Super Admin has not set: runtime calls never undo admin changes."""
    merged = dict(stored or {})
    for k, v in defaults.items():
        merged.setdefault(k, v)
    return merged


def free_plan(Plan):  # noqa: N803 - the Plan model class
    plan, created = Plan.objects.get_or_create(
        slug=FREE_SLUG,
        defaults={"name": "Free", "audience": "individual", "segment": "academic", "price": Decimal("0"),
                  "interval": "month", "currency": "USD", "is_active": True,
                  "description": FREE["description"], "limits": LIMITS["free"], "features": FEATURES["free"]},
    )
    if not created:
        limits, features = _merge_missing(plan.limits, LIMITS["free"]), _merge_missing(plan.features, FEATURES["free"])
        if (limits, features) != (plan.limits, plan.features):
            plan.limits, plan.features = limits, features
            plan.save(update_fields=["limits", "features", "updated_at"])
    return plan


def ensure_plan(Plan, key, account_type, *, reset_limits=False):  # noqa: N803
    """The Plan row of one catalog plan, created or brought in line with this file (prices always;
    limits and features only where unset, unless reset_limits)."""
    plan, prices = PLANS[key], PLANS[key]["prices"][account_type]
    existing = Plan.objects.filter(slug=plan_slug(key, account_type)).first()
    limits = LIMITS[key] if reset_limits or existing is None else _merge_missing(existing.limits, LIMITS[key])
    features = FEATURES[key] if reset_limits or existing is None else _merge_missing(existing.features, FEATURES[key])
    row, _ = Plan.objects.update_or_create(
        slug=plan_slug(key, account_type),
        defaults={
            "name": f"{plan['name']} ({LABELS[account_type]})",
            "description": plan["description"],
            "audience": "individual",
            "segment": account_type,
            "price": prices["monthly"],
            "yearly_price": prices["annual"] * 12,
            "interval": "month",
            "currency": "USD",
            "is_active": True,
            "limits": limits,
            "features": features,
        },
    )
    return row


def sync(Plan):  # noqa: N803
    """Make the Plan table match the catalog (manage.py sync_plans): prices, limits and features."""
    free = free_plan(Plan)
    free.limits, free.features = dict(LIMITS["free"]), dict(FEATURES["free"])
    free.description = FREE["description"]
    free.save(update_fields=["limits", "features", "description", "updated_at"])
    for key in PLANS:
        for account_type in PLANS[key]["prices"]:
            ensure_plan(Plan, key, account_type, reset_limits=True)
    Plan.objects.filter(slug__in=RETIRED).update(is_active=False)
