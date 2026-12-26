"""Who may do what with a form, and the plan limits that apply to it.

Roles: owner > editor > viewer.
    viewer  read the form, its settings and its responses (summary, table, export)
    editor  + build the questions, change settings and theme, open/close, delete responses
    owner   + delete the form, regenerate the link, manage collaborators
Anyone else gets 404, so form ids of other people are not revealed.
"""

from django.db.models import Q
from django.http import Http404
from rest_framework.exceptions import PermissionDenied

from billing import entitlements

from .models import Form, FormResponse

RANK = {"viewer": 1, "editor": 2, "owner": 3}


def accessible_forms(user):
    return Form.objects.filter(Q(owner=user) | Q(collaborators__user=user)).distinct()


def form_role(user, form):
    if not getattr(user, "is_authenticated", False):
        return None
    if form.owner_id == user.id:
        return "owner"
    share = form.collaborators.filter(user=user).only("role").first()
    return share.role if share else None


def get_form_for(user, pk, need="viewer"):
    """The form with id `pk` if `user` has at least the `need` role on it (else 404 / 403)."""
    form = Form.objects.filter(pk=pk).select_related("owner").first()
    role = form_role(user, form) if form else None
    if role is None:
        raise Http404
    if RANK[role] < RANK[need]:
        raise PermissionDenied("You can view this form but not change it." if role == "viewer" else "Only the form's owner can do this.")
    return form, role


def max_forms(user):
    """How many forms `user` may own (None = no limit). See billing/entitlements.py."""
    return entitlements.for_user(user).limit("max_forms")


def monthly_limit(owner):
    """The owner's monthly response limit (None = no limit). A Super Admin's per-person override comes first:
    unlimited_responses -> no limit; custom_responses_limit -> that number; otherwise the plan's limit."""
    if getattr(owner, "unlimited_responses", False):
        return None
    if getattr(owner, "custom_responses_limit", None) is not None:
        return owner.custom_responses_limit
    return entitlements.for_user(owner).limit("max_responses_per_month")


def monthly_quota(owner):
    """(limit, used): valid responses this calendar month across all of the owner's forms (limit None = no limit)."""
    return monthly_limit(owner), entitlements.responses_this_month(owner)


def response_quota(form):
    """The owner's monthly response limit, shared by all their forms (None = no limit).

    New responses past it are kept as "held" and released oldest-first once there is room again
    (next month, after an upgrade, or after a Super Admin raises the plan's limit).
    """
    return monthly_quota(form.owner)[0]


def release_held(form):
    """Move this form's held responses to valid, oldest first, while the owner's monthly limit has room."""
    held = form.responses.filter(status=FormResponse.Status.HELD)
    if not held.exists():
        return 0
    limit, used = monthly_quota(form.owner)
    if limit is None:
        return held.update(status=FormResponse.Status.VALID)
    room = limit - used
    if room <= 0:
        return 0
    ids = list(held.order_by("submitted_at").values_list("id", flat=True)[:room])
    return FormResponse.objects.filter(id__in=ids).update(status=FormResponse.Status.VALID)
