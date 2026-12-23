"""
RBAC-ga SORES — hal meel oo keliya oo go'aamisa cidda wax samayn karta.

Laba lakab:
1. Ogolaansho (permission) door kasta leeyahay: `can(user, P.X)` / DRF `HasPerm(P.X)`.
2. Xadka xogta (scope): Institution Admin wuxuu arkaa oo keliya jaamacaddiisa
   (`managed_institution_id`), lecturer-ku kaliya cilmi-baarisyada uu kormeerayo, iwm.
   View kasta oo xog ilaalisan leh waa inuu queryset-kiisa ku xaddidaa helper-yadan.

Frontend-ku wuxuu helaa liiska ogolaanshaha (GET me -> permissions) si uu UI u qariyo,
laakiin go'aanka dhabta ah had iyo jeer waa backend-ka.
"""

from django.db.models import Q
from rest_framework.permissions import BasePermission

from .models import User


class P:
    # Platform (Super Admin)
    PLATFORM_ADMIN = "platform.admin"  # users, institutions, billing, activity logs
    SETTINGS_MANAGE = "settings.manage"
    SECURITY_VIEW = "security.view"
    REPORTS_PLATFORM = "reports.platform"
    SUPPORT_MANAGE = "support.manage"
    NOTIFY_ANYONE = "notifications.send_any"
    RESEARCH_APPROVE_ANY = "research.approve_any"

    # Jaamacad (Institution Admin) — had iyo jeer jaamacaddiisa oo keliya
    INSTITUTION_MANAGE = "institution.manage"
    INSTITUTION_MEMBERS = "institution.members"
    REPORTS_INSTITUTION = "reports.institution"
    NOTIFY_INSTITUTION = "notifications.send_institution"
    RESEARCH_APPROVE_INSTITUTION = "research.approve_institution"

    # Kormeere (Lecturer / Supervisor)
    RESEARCH_SUPERVISE = "research.supervise"

    # Qof kasta oo akoon firfircoon leh
    RESEARCH_OWN = "research.own"
    SUPPORT_USE = "support.use"
    NOTIFICATIONS_READ = "notifications.read"
    SESSIONS_OWN = "sessions.own"


_BASE = {P.RESEARCH_OWN, P.SUPPORT_USE, P.NOTIFICATIONS_READ, P.SESSIONS_OWN}

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    User.Role.STUDENT: frozenset(_BASE),
    User.Role.RESEARCHER: frozenset(_BASE),
    User.Role.LECTURER: frozenset(_BASE | {P.RESEARCH_SUPERVISE}),
    User.Role.INST_ADMIN: frozenset(
        _BASE
        | {
            P.INSTITUTION_MANAGE,
            P.INSTITUTION_MEMBERS,
            P.REPORTS_INSTITUTION,
            P.NOTIFY_INSTITUTION,
            P.RESEARCH_APPROVE_INSTITUTION,
        }
    ),
    # Super Admin: wax walba.
    User.Role.SUPER_ADMIN: frozenset(v for k, v in vars(P).items() if k.isupper()),
}


def permissions_for(user) -> frozenset[str]:
    if not (user and user.is_authenticated and user.is_active):
        return frozenset()
    return ROLE_PERMISSIONS.get(getattr(user, "workspace_role", user.role), frozenset())


def can(user, perm: str) -> bool:
    return perm in permissions_for(user)


def is_super_admin(user) -> bool:
    return bool(user and user.is_authenticated and user.role == User.Role.SUPER_ADMIN)


class HasPerm(BasePermission):
    """`permission_classes = [HasPerm.of(P.X)]` ama `[HasPerm.any_of(P.X, P.Y)]`."""

    required: tuple[str, ...] = ()

    def has_permission(self, request, view):
        granted = permissions_for(request.user)
        return any(p in granted for p in self.required)

    @classmethod
    def of(cls, *perms):
        """Ogolaansho ka mid ah `perms` mid uun ha haysto."""
        return type("HasPerm", (cls,), {"required": perms})


# ---------------------------------------------------------------- jaamacadda (scope)


def active_membership(user, *roles):
    """Xubinnimada firfircoon ee user-ka (jaamacad la ansixiyay). Codsi kasta wuxuu leeyahay hal goob shaqo."""
    from institutions.models import Institution, Membership

    if not (user and user.is_authenticated):
        return None
    qs = Membership.objects.filter(
        user=user, status=Membership.Status.ACTIVE, institution__in=usable_institutions()
    ).select_related("institution")
    if hasattr(user, "workspace_id"):
        qs = qs.filter(institution_id=user.workspace_id)
    if roles:
        qs = qs.filter(role__in=roles)
    return qs.order_by("created_at").first()


def usable_institutions():
    """
    Jaamacadaha xubnahoodu isticmaali karaan SORES hadda:
    - subscription-ku wuxuu bixiyaa Pro (tijaabo socota ama active aan dhammaan) — xitaa haddii
      diiwaangelinta wali la eegayo (`pending`); ama
    - jaamacad la ansixiyay oo aan subscription lahayn (Super Admin ayaa maamula; nidaamkii hore).
    La joojiyay / la diiday / lacag sugaysa ama dhammaatay -> maya.
    """
    from django.db.models import Exists, OuterRef

    from billing.models import Subscription
    from billing.university import entitled_q
    from institutions.models import Institution

    subs = Subscription.objects.filter(institution=OuterRef("pk"))
    return Institution.objects.filter(
        status__in=[Institution.Status.APPROVED, Institution.Status.PENDING]
    ).filter(
        Exists(subs.filter(entitled_q()))
        | (Q(status=Institution.Status.APPROVED) & ~Exists(subs.exclude(status=Subscription.Status.CANCELLED)))
    ).values("pk")


def billing_membership(user):
    """Maamulaha jaamacadda (xaalad kasta) — bogga lacag-bixinta waa u furan yahay xitaa marka Pro xiran yahay."""
    from institutions.models import Membership

    if not (user and user.is_authenticated and user.role == User.Role.INST_ADMIN):
        return None
    return (
        Membership.objects.filter(user=user, role=Membership.Role.ADMIN, status=Membership.Status.ACTIVE,
                                  **({"institution_id": user.workspace_id} if hasattr(user, "workspace_id") else {}))
        .select_related("institution").order_by("created_at").first()
    )


def managed_institution_id(user):
    """
    Jaamacadda uu Institution Admin maamulo, ama None.
    Doorka inst_admin + xubinnimo `admin` oo firfircoon labaduba waa lagama maarmaan:
    qof doorkiisa la beddelay (tusaale arday loo celiyay) mar dambe ma maamulo.
    """
    from institutions.models import Membership

    if not (user and user.is_authenticated and user.role == User.Role.INST_ADMIN):
        return None
    m = active_membership(user, Membership.Role.ADMIN)
    return m.institution_id if m else None


class IsInstitutionAdminWithInstitution(BasePermission):
    """Institution Admin oo leh jaamacad la ansixiyay. view.institution_id ayaa la dejiyaa."""

    message = "You are not the admin of an approved university."

    def has_permission(self, request, view):
        if not can(request.user, P.INSTITUTION_MANAGE) or is_super_admin(request.user):
            return False
        view.institution_id = managed_institution_id(request.user)
        return view.institution_id is not None
