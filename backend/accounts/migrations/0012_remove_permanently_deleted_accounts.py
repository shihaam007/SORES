"""
"Delete permanently" now removes the account completely (accounts/deletion.py). Accounts deleted
permanently before that were only anonymized ("Deleted user", deleted-<id>@deleted.invalid) and still
showed in the admin's Deleted users list: they are removed the same way here, with their login attempts
and the activity-log entries about them. Cannot be undone.
"""

from django.db import migrations
from django.db.models import Q


def remove(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    AuditLog = apps.get_model("accounts", "AuditLog")
    LoginAttempt = apps.get_model("accounts", "LoginAttempt")
    for user in User.objects.filter(anonymized_at__isnull=False):
        LoginAttempt.objects.filter(Q(user=user) | Q(email__iexact=user.email)).delete()
        logs = AuditLog.objects.filter(target_type="user", target_id=str(user.pk))
        # Keep only who deleted it, when and why: the email in the old entry goes too.
        for log in logs.filter(action="user.permanently_deleted"):
            log.meta = {k: v for k, v in (log.meta or {}).items() if k in ("reason", "deleted_at")}
            log.target_type = log.target_id = ""
            log.save(update_fields=["meta", "target_type", "target_id"])
        logs.exclude(action="user.permanently_deleted").delete()
        if user.avatar:
            user.avatar.storage.delete(user.avatar.name)
        user.delete()


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0011_finish_unfinished_onboarding"),
        # Every app with data linked to a user, so the delete reaches all of it.
        ("billing", "0006_academic_verification"),
        ("institutions", "0003_institution_suspension_reason_and_more"),
        ("notifications", "0001_initial"),
        ("research", "0002_researchproject_attachment_and_more"),
        ("support", "0001_initial"),
        ("repositories", "0001_initial"),
        ("forms", "0001_initial"),
    ]

    operations = [migrations.RunPython(remove, migrations.RunPython.noop)]
