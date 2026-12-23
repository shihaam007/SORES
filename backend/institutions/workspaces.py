"""Resolve only memberships belonging to the authenticated account."""
from uuid import UUID

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.rbac import managed_institution_id, usable_institutions
from billing.university import current_for
from . import affiliation
from .models import Department, Institution, Membership


def resolve_workspace(user, selected):
    if user.role == User.Role.SUPER_ADMIN:
        return
    qs = Membership.objects.filter(user=user, status="active")
    member = None
    if selected and selected != "personal":
        member = next((m for m in qs if str(m.institution_id) == selected), None)
        if not member or (member.role != "admin" and not usable_institutions().filter(pk=member.institution_id).exists()):
            raise PermissionDenied("Workspace unavailable.")
    elif not selected:
        if user.role == "inst_admin":
            member = qs.filter(role="admin").first()
        else:
            member = qs.filter(institution__in=usable_institutions()).exclude(role="admin").order_by("created_at").first()
    user.workspace_id = member.institution_id if member else None
    user.workspace_locked = bool(member and member.role == "admin" and
                                 not usable_institutions().filter(pk=member.institution_id).exists())
    user.workspace_role = user.role
    if member:
        if member.role == "admin" and user.role != "inst_admin":
            raise PermissionDenied("Workspace unavailable.")
        user.workspace_role = "inst_admin" if member.role == "admin" else member.role
    elif user.role in ("inst_admin", "lecturer"):
        user.workspace_role = "researcher"


def ensure_seat(inst):
    """The institution plan's member limit (plan.limits.max_members; see institutions/affiliation.py)."""
    affiliation.check_member_room(inst)


class WorkspaceView(APIView):
    def get(self, request):
        memberships = Membership.objects.filter(user=request.user, status__in=["active","invited"]).select_related("institution")
        available = set(usable_institutions().values_list("pk",flat=True))
        rows = []
        for m in memberships:
            if m.institution_id not in available and m.role != "admin":
                continue
            sub = current_for(m.institution)
            rows.append(dict(id=m.institution_id, name=m.institution.name, kind=m.institution.kind,
                             role=m.role, status=m.status, department=m.department.name if m.department_id else "",
                             plan=sub.plan.name if sub else None))
        return Response({"current": getattr(request.user,"workspace_id",None), "items": rows})

    @transaction.atomic
    def post(self, request):
        action = request.data.get("action")
        if action == "invite":
            ident = managed_institution_id(request.user)
            if not ident:
                raise PermissionDenied()
            inst = Institution.objects.select_for_update().get(pk=ident)
            role = request.data.get("role")
            if role not in affiliation.roles_for(inst):
                raise ValidationError("Choose a member role.")
            email = str(request.data.get("email","")).strip()
            person = get_object_or_404(User.objects.exclude(role="super_admin"), email__iexact=email, status="active")
            ensure_seat(inst)
            m, created = Membership.objects.get_or_create(user=person, institution=inst, defaults={"status":"invited","role":role})
            if not created and m.status != "removed":
                raise ValidationError("Already joined or invited.")
            m.role, m.status = role, "invited"
            dept = str(request.data.get("department", "")).strip()[:150]
            m.department = Department.objects.get_or_create(institution=inst, name=dept)[0] if dept else None
            m.save()
            return Response({"status":m.status})
        if action not in ("accept","decline"):
            raise ValidationError("Choose an invitation action.")
        try:
            ident = UUID(str(request.data.get("id")))
        except ValueError:
            raise ValidationError("Invalid workspace.")
        inst = get_object_or_404(Institution.objects.select_for_update(),pk=ident)
        m = get_object_or_404(Membership.objects.select_for_update(),user=request.user,institution=inst,status="invited")
        if action == "accept":
            if not usable_institutions().filter(pk=ident).exists():
                raise PermissionDenied()
            ensure_seat(inst)
        m.status = "active" if action == "accept" else "removed"
        m.save(update_fields=["status","updated_at"])
        if action == "accept" and request.user.role not in (User.Role.INST_ADMIN, User.Role.SUPER_ADMIN) \
                and not Membership.objects.filter(user=request.user, status="active").exclude(pk=m.pk).exists():
            # Their one institution: the account role follows the membership role (as on approval).
            User.objects.filter(pk=request.user.pk).update(role=affiliation.USER_ROLE[m.role])
        return Response({"status":m.status})
