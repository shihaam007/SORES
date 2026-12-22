"""
Permanent deletion of a user account (Super Admin, second step after "Delete").

"Delete" (status = deleted) can still be undone with Restore and keeps the email taken. "Delete permanently"
anonymizes the account instead of removing the row:

* the email is replaced by deleted-<id>@deleted.invalid, so the original address can register again
  and becomes a brand-new user (new id, role, profile, plan);
* the password is made unusable and every session is removed, so no old token or login works;
* name, phone, organization, bio, research interests and the profile photo are erased;
* university memberships end and the current subscription is cancelled;
* research, forms, repositories, payments, tickets and the audit log stay, linked to the old id only.

Login attempts recorded for the old address are moved to the anonymized address, so they stay in the
security log but can never lock out the new account that reuses the email.
"""

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .audit import log_action
from .models import LoginAttempt, User, UserSession

ANON_DOMAIN = "deleted.invalid"
ANON_NAME = "Deleted user"


def anonymized_email(user):
    return f"deleted-{user.pk.hex}@{ANON_DOMAIN}"


def permanently_delete(target, *, by, reason, request=None):
    if target.anonymized_at:
        raise ValidationError({"detail": "This account has already been permanently deleted."})
    if target.status != User.Status.DELETED:
        raise ValidationError({"detail": "Delete the account first; only a deleted account can be deleted permanently."})

    from billing.models import Subscription
    from billing.services import set_status
    from institutions.models import Membership

    original, now = target.email, timezone.now()
    anon = anonymized_email(target)
    with transaction.atomic():
        sessions = UserSession.objects.filter(user=target).delete()[0]
        LoginAttempt.objects.filter(Q(user=target) | Q(email__iexact=original)).update(email=anon)
        memberships = Membership.objects.filter(user=target, status=Membership.Status.ACTIVE).update(
            status=Membership.Status.REMOVED
        )
        for sub in Subscription.objects.filter(user=target).exclude(status=Subscription.Status.CANCELLED):
            set_status(sub, Subscription.Status.CANCELLED, actor=by, reason="Account permanently deleted.", request=request)

        if target.avatar:
            # Remove the photo file only once the database change is saved.
            storage, name = target.avatar.storage, target.avatar.name
            transaction.on_commit(lambda: storage.delete(name))
            target.avatar = ""
        target.email = anon
        target.full_name = ANON_NAME
        target.phone = target.organization = target.research_interests = target.bio = ""
        target.set_unusable_password()
        target.is_active = target.is_staff = target.is_superuser = False
        target.status_reason = reason
        target.status_changed_at = now
        target.status_changed_by = by
        target.anonymized_at = now
        target.save()

        log_action(
            by, "user.permanently_deleted", target, request=request,
            email=original, reason=reason, deleted_at=now.isoformat(),
            sessions_removed=sessions, memberships_ended=memberships,
        )
    return target
