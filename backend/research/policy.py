"""
Xeerarka cilmi-baarista (RBAC + lahaanshaha). View kasta halkan ayuu ka eegaa.

Arag (read):
  Super Admin -> dhammaan · milkiilaha -> kuwiisa · kormeeraha -> kuwa uu kormeero
  Institution Admin -> kuwa jaamacaddiisa · qof kasta -> kuwa la daabacay (published)
Wax ka beddel / tirtir / codso: milkiilaha oo keliya.
Taageer (endorse): kormeeraha mashruuca oo keliya.
Ansixi / diid: Super Admin (dhammaan) ama Institution Admin-ka jaamacadda codsiga — marnaba kan iska leh.
"""

from django.db.models import Q

from accounts.models import User
from accounts.rbac import P, can, is_super_admin, managed_institution_id

from .models import PublicationRequest, ResearchProject


def visible_projects_q(user):
    if is_super_admin(user):
        return Q()
    q = Q(owner=user) | Q(visibility=ResearchProject.Visibility.PUBLISHED)
    if can(user, P.RESEARCH_SUPERVISE):
        q |= Q(supervisor=user)
    inst = managed_institution_id(user) if can(user, P.RESEARCH_APPROVE_INSTITUTION) else None
    if inst:
        q |= Q(institution_id=inst)
    if hasattr(user, "workspace_id"):
        q = (q & Q(institution_id=user.workspace_id)) | Q(visibility=ResearchProject.Visibility.PUBLISHED)
    return q


def visible_requests_q(user):
    """Codsiyada uu qofku arki karo (kuwiisa, kuwa uu kormeero, kuwa jaamacaddiisa)."""
    if is_super_admin(user):
        return Q()
    q = Q(requested_by=user) | Q(project__owner=user)
    if can(user, P.RESEARCH_SUPERVISE):
        q |= Q(project__supervisor=user)
    inst = managed_institution_id(user) if can(user, P.RESEARCH_APPROVE_INSTITUTION) else None
    if inst:
        q |= Q(institution_id=inst)
    return q & Q(institution_id=user.workspace_id) if hasattr(user,"workspace_id") else q


def is_owner(user, project):
    return project.owner_id == user.pk and getattr(user,"workspace_id",project.institution_id) == project.institution_id


def can_supervise(user, req: PublicationRequest):
    return (
        can(user, P.RESEARCH_SUPERVISE)
        and req.project.supervisor_id == user.pk
        and req.project.owner_id != user.pk
    )


def can_decide(user, req: PublicationRequest):
    if req.project.owner_id == user.pk:
        return False  # qofna ma ansixin karo shaqadiisa
    if can(user, P.RESEARCH_APPROVE_ANY):
        return True
    if can(user, P.RESEARCH_APPROVE_INSTITUTION) and req.institution_id:
        return managed_institution_id(user) == req.institution_id
    return False


def approvers_for(req: PublicationRequest):
    """Cidda la ogeysiinayo marka codsi sugayo ansixin."""
    from institutions.models import Membership

    q = Q(role=User.Role.SUPER_ADMIN)
    if req.institution_id:
        q |= Q(
            role=User.Role.INST_ADMIN,
            memberships__institution_id=req.institution_id,
            memberships__role=Membership.Role.ADMIN,
            memberships__status=Membership.Status.ACTIVE,
        )
    return User.objects.filter(q, status=User.Status.ACTIVE).exclude(pk=req.project.owner_id).distinct()
