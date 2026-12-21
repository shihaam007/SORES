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

from billing.services import current_subscription
from core.registry import get_setting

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


def _plan_limits(user):
    sub = current_subscription("user", user)
    return sub.plan.limits or {} if sub else None


def max_forms(user):
    """How many forms `user` may own (None = no limit)."""
    limits = _plan_limits(user)
    return limits.get("max_forms") if limits else None


def response_quota(form):
    """How many responses a form keeps as valid before new ones are held (None = no limit).

    The owner's plan decides (`max_responses_per_form`, null = unlimited); without a plan,
    or when the plan does not set it, the System Setting `default_form_response_quota` applies.
    """
    limits = _plan_limits(form.owner)
    if limits is not None and "max_responses_per_form" in limits:
        return limits["max_responses_per_form"]
    return get_setting("default_form_response_quota")


def release_held(form):
    """Move held responses to valid, oldest first, while the quota has room (e.g. after an upgrade)."""
    held = form.responses.filter(status=FormResponse.Status.HELD)
    if not held.exists():
        return
    quota = response_quota(form)
    if quota is None:
        held.update(status=FormResponse.Status.VALID)
        return
    room = quota - form.responses.filter(status=FormResponse.Status.VALID).count()
    if room > 0:
        ids = list(held.order_by("submitted_at").values_list("id", flat=True)[:room])
        FormResponse.objects.filter(id__in=ids).update(status=FormResponse.Status.VALID)
