"""
Permanent deletion of a user account (Super Admin, second step after "Delete").

"Delete" (status = deleted) can still be undone with Restore and keeps the email taken. "Delete permanently"
removes the account completely; nothing about the person is kept:

* the user row is deleted, with everything that belongs only to them: sessions, memberships, subscriptions
  and their payments, academic verification, notifications, research projects, repositories, forms,
  form sharing and support tickets they opened;
* their login attempts and the activity-log entries about the account are deleted too;
* the profile photo file is removed;
* things other people own keep working: answers they gave to someone else's form, tickets assigned to
  them and projects they supervised stay, without the link to them.

The email is free again at once: signing up with it makes a brand-new account. The only trace is one
activity-log entry, "user.permanently_deleted", saying which admin did it, when and why, without the
person's email, name or other details.
"""

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .audit import log_action
from .models import AuditLog, LoginAttempt, User


def permanently_delete(target, *, by, reason, request=None):
    if target.status != User.Status.DELETED:
        raise ValidationError({"detail": "Delete the account first; only a deleted account can be deleted permanently."})

    target_id, email, now = str(target.pk), target.email, timezone.now()
    with transaction.atomic():
        LoginAttempt.objects.filter(Q(user=target) | Q(email__iexact=email)).delete()
        AuditLog.objects.filter(target_type="user", target_id=target_id).delete()
        if target.avatar:
            # Remove the photo file only once the database change is saved.
            storage, name = target.avatar.storage, target.avatar.name
            transaction.on_commit(lambda: storage.delete(name))
        target.delete()
        log_action(by, "user.permanently_deleted", None, request=request, reason=reason, deleted_at=now.isoformat())
