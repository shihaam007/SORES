"""Role-based permissions (RBAC) — eeg PDF-ka qaybta 02. Matrix-ka buuxa: accounts/rbac.py."""

from rest_framework.permissions import BasePermission

from .models import User


class HasRole(BasePermission):
    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and getattr(user, "workspace_role", user.role) in self.allowed_roles)


class IsLecturerOrAbove(HasRole):
    allowed_roles = (User.Role.LECTURER, User.Role.INST_ADMIN, User.Role.SUPER_ADMIN)


class IsInstitutionAdmin(HasRole):
    allowed_roles = (User.Role.INST_ADMIN, User.Role.SUPER_ADMIN)


class IsSuperAdmin(HasRole):
    allowed_roles = (User.Role.SUPER_ADMIN,)
