"""Dir ogeysiisyo. Module kasta (research, support, ...) wuxuu isticmaalaa `notify()`."""

from django.db import transaction

from accounts.models import User

from .models import Broadcast, Notification

BATCH = 1000


def notify(recipients, title, body="", *, kind=Notification.Kind.SYSTEM, link=""):
    """Hal qof ama liis. Kuwa aan firfircoonayn waa laga boodaa."""
    if isinstance(recipients, User):
        recipients = [recipients]
    rows = [
        Notification(recipient=u, kind=kind, title=title[:150], body=body[:2000], link=link[:300])
        for u in recipients
        if u is not None and u.is_active
    ]
    Notification.objects.bulk_create(rows, batch_size=BATCH)
    return len(rows)


def broadcast_recipients(audience, *, role="", institution=None, user_ids=()):
    from institutions.models import Membership

    users = User.objects.filter(status=User.Status.ACTIVE)
    if audience == Broadcast.Audience.ALL:
        return users
    if audience == Broadcast.Audience.ROLE:
        return users.filter(role=role)
    if audience == Broadcast.Audience.INSTITUTION:
        qs = users.filter(memberships__institution=institution, memberships__status=Membership.Status.ACTIVE)
        if role:
            qs = qs.filter(memberships__role=role)
        return qs.distinct()
    return users.filter(pk__in=user_ids)


@transaction.atomic
def send_broadcast(*, sent_by, title, body, link="", audience, role="", institution=None, user_ids=()):
    b = Broadcast.objects.create(
        title=title, body=body, link=link, audience=audience, role=role, institution=institution, sent_by=sent_by
    )
    ids = broadcast_recipients(audience, role=role, institution=institution, user_ids=user_ids).values_list("pk", flat=True)
    rows = [
        Notification(recipient_id=pk, kind=Notification.Kind.ANNOUNCEMENT, title=title, body=body, link=link, broadcast=b)
        for pk in ids.iterator()
    ]
    Notification.objects.bulk_create(rows, batch_size=BATCH)
    b.recipients_count = len(rows)
    b.save(update_fields=["recipients_count", "updated_at"])
    return b
