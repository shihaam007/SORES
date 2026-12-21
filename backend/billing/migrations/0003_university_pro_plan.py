from decimal import Decimal

from django.db import migrations

FEATURES = {"auto_analysis_descriptive": True, "auto_analysis_crosstab": True, "auto_analysis_inferential": True,
            "ai_report": True, "groups": True, "repository": True}
LIMITS = {"max_forms": None, "max_responses_per_form": None, "ai_searches_per_month": None, "pdf_chats": None,
          "seats": None}


def create_plan(apps, schema_editor):
    """University Pro — qiimayaashan waa bilow oo keliya; Super Admin ayaa ka beddela dashboard-ka (admin/plans)."""
    Plan = apps.get_model("billing", "Plan")
    Plan.objects.get_or_create(
        slug="university-pro",
        defaults=dict(
            name="University Pro", audience="institution", price=Decimal("150.00"), yearly_price=Decimal("1500.00"),
            currency="USD", interval="month", trial_enabled=True, limits=LIMITS, features=FEATURES, is_active=True,
            description="Everything your university needs: unlimited research, AI and reports for all members.",
        ),
    )


class Migration(migrations.Migration):
    dependencies = [("billing", "0002_plan_trial_enabled_plan_yearly_price_and_more")]
    operations = [migrations.RunPython(create_plan, migrations.RunPython.noop)]
