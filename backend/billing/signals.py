"""New accounts start on NEW_ACCOUNT_PLAN (settings; "free" by default, or a paid tier such as "pro").

Admins change any account's plan later in Admin -> Subscriptions. Super Admins are skipped (they have
everything already). A failure here never blocks sign-up: the account simply stays on Free.
"""

import logging

from django.conf import settings
from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone

log = logging.getLogger(__name__)


@receiver(post_save, sender=settings.AUTH_USER_MODEL, dispatch_uid="billing-new-account-plan")
def give_new_account_plan(sender, instance, created, raw=False, **kwargs):
    key = (getattr(settings, "NEW_ACCOUNT_PLAN", "") or "").strip().lower()
    if not created or raw or not key or key == "free":
        return
    from accounts.models import User

    from . import catalog
    from .models import Plan, Subscription

    if instance.role == User.Role.SUPER_ADMIN:
        return
    account_type = instance.account_type if instance.account_type in catalog.ACCOUNT_TYPES else "academic"
    if not catalog.is_available(key, account_type):
        log.warning("NEW_ACCOUNT_PLAN %r is not a plan for %s accounts", key, account_type)
        return
    try:
        with transaction.atomic():
            if Subscription.objects.filter(user=instance).exclude(status="cancelled").exists():
                return
            now = timezone.now()
            Subscription.objects.create(
                plan=catalog.ensure_plan(Plan, key, account_type), user=instance, status="active",
                started_at=now, current_period_start=now, current_period_end=None,  # no end: admins change it
            )
    except Exception:  # sign-up must never fail because of this
        log.exception("could not give the new account %s the %s plan", instance.pk, key)
