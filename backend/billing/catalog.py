"""
The SORES plan catalog: the one place that holds plan names, prices and feature lists.

Every price below is a placeholder in USD. `annual` is the monthly equivalent when billed yearly;
the yearly total is annual x 12. Change prices here only: the onboarding page, /pricing and the
server-side checks all read this file, and `manage.py sync_plans` copies it into the Plan table
(and retires the plans it replaced).

Account type (academic / industry), user role (student, lecturer, ...) and plan (plus, pro, scale)
are three separate things: the catalog only decides which plans an account type may choose.
"""

from decimal import Decimal

FREE_SLUG = "free"
DEFAULT_PLAN = "pro"
ACCOUNT_TYPES = ("academic", "industry")
PERIODS = ("month", "year")

# Order = display order. Prices per account type; a plan missing an account type is not offered to it.
PLANS = {
    "plus": {
        "name": "Plus",
        "description": "For getting started with AI-assisted research.",
        "features": ["Feature 1", "Feature 2", "Feature 3"],
        "per_user": False,
        "recommended": False,
        "prices": {
            "academic": {"monthly": Decimal("15"), "annual": Decimal("10")},
        },
    },
    "pro": {
        "name": "Pro",
        "description": "For researchers who work with literature every day.",
        "features": ["Everything in Plus", "Feature 4", "Feature 5"],
        "per_user": False,
        "recommended": True,
        "prices": {
            "academic": {"monthly": Decimal("45"), "annual": Decimal("30")},
            "industry": {"monthly": Decimal("60"), "annual": Decimal("40")},
        },
    },
    "scale": {
        "name": "Scale",
        "description": "For teams that research together. Priced per user.",
        "features": ["Everything in Pro", "Feature 6", "Feature 7"],
        "per_user": True,
        "recommended": False,
        "prices": {
            "academic": {"monthly": Decimal("100"), "annual": Decimal("70")},
            "industry": {"monthly": Decimal("200"), "annual": Decimal("150")},
        },
    },
}

LABELS = {"academic": "Academic", "industry": "Industry"}


def plan_slug(key, account_type):
    """Plan.slug of a catalog plan for one account type, e.g. pro-industry."""
    return f"{key}-{account_type}"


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


def public_payload():
    """The catalog for the browser (display only: the server never trusts prices sent back)."""
    out = {}
    for account_type in ACCOUNT_TYPES:
        rows = []
        for key in plans_for(account_type):
            plan, prices = PLANS[key], PLANS[key]["prices"][account_type]
            rows.append({
                "key": key,
                "slug": plan_slug(key, account_type),
                "name": plan["name"],
                "description": plan["description"],
                "features": list(plan["features"]),
                "per_user": plan["per_user"],
                "recommended": plan["recommended"],
                "currency": "USD",
                "monthly": str(prices["monthly"]),
                "annual_monthly": str(prices["annual"]),
                "annual_total": str(prices["annual"] * 12),
            })
        out[account_type] = rows
    return {"plans": out, "default_plan": DEFAULT_PLAN, "free_slug": FREE_SLUG}


# Plans the catalog replaced. Deactivated by sync_plans, never deleted: current subscribers keep them.
RETIRED = ["student-pro", "researcher"]


def free_plan(Plan):  # noqa: N803 - the Plan model class
    plan, _ = Plan.objects.get_or_create(
        slug=FREE_SLUG,
        defaults={"name": "Free", "audience": "individual", "segment": "academic", "price": Decimal("0"),
                  "interval": "month", "currency": "USD", "is_active": True},
    )
    return plan


def ensure_plan(Plan, key, account_type):  # noqa: N803
    """The Plan row of one catalog plan, created or brought in line with this file."""
    plan, prices = PLANS[key], PLANS[key]["prices"][account_type]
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
        },
    )
    return row


def sync(Plan):  # noqa: N803
    """Make the Plan table match the catalog (manage.py sync_plans)."""
    free_plan(Plan)
    for key in PLANS:
        for account_type in PLANS[key]["prices"]:
            ensure_plan(Plan, key, account_type)
    Plan.objects.filter(slug__in=RETIRED).update(is_active=False)
