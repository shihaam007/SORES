"""
Sign-up no longer asks for a plan: new accounts start on the Free plan and go straight to the dashboard.
Accounts made before that and still waiting on /onboarding (the old plan step) are finished the same way:
a name from the email when none was given, and an active Free plan when they have no plan yet.
"""

from django.db import migrations
from django.utils import timezone


def finish(apps, schema_editor):
    from billing import catalog

    User = apps.get_model("accounts", "User")
    Plan = apps.get_model("billing", "Plan")
    Subscription = apps.get_model("billing", "Subscription")
    pending = User.objects.filter(onboarding_completed=False)
    if not pending.exists():
        return
    free = catalog.free_plan(Plan)
    now = timezone.now()
    for user in pending:
        if not (user.full_name or "").strip():
            user.full_name = user.email.split("@")[0][:150]
        user.onboarding_completed = True
        user.save(update_fields=["full_name", "onboarding_completed"])
        if not Subscription.objects.filter(user=user).exclude(status="cancelled").exists():
            Subscription.objects.create(plan=free, user=user, status="active", started_at=now,
                                        current_period_start=now, current_period_end=None)


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0010_user_anonymized_at"),
        ("billing", "0006_academic_verification"),
    ]

    operations = [migrations.RunPython(finish, migrations.RunPython.noop)]
