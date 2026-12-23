"""
Institution Admin: /api/v1/institution/* — JAAMACADDIISA OO KELIYA.

Jaamacadda waxaa laga helaa xubinnimada admin-ka (permission-ka IsInstitutionAdminWithInstitution),
marnaba URL-ka ama body-ga. Sidaas darteed jaamacad kale xogteeda lama gaari karo:
xubin jaamacad kale ka tirsan -> 404.

GET/PATCH institution                    profile-ka (xiriirka oo keliya; magaca/domain-ka Super Admin)
GET/POST  institution/members            ?role=student|lecturer|admin&search=
PATCH     institution/members/{id}       {role: student|lecturer}
DELETE    institution/members/{id}       ka saar jaamacadda
"""

import secrets

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import filters, mixins, serializers, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import diff, log_action
from accounts.models import User
from accounts.pagination import AdminPagination
from accounts.rbac import HasPerm, IsInstitutionAdminWithInstitution, P

from .models import Membership
from .serializers import InstitutionSerializer, MemberSerializer
from .views import institution_queryset

MEMBER_ROLES = [Membership.Role.STUDENT, Membership.Role.LECTURER]
CONTACT_FIELDS = ["contact_name", "contact_email", "contact_phone", "country", "city"]


class InstitutionProfileUpdateSerializer(serializers.Serializer):
    contact_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    contact_email = serializers.EmailField(required=False, allow_blank=True)
    contact_phone = serializers.CharField(max_length=40, required=False, allow_blank=True)
    country = serializers.CharField(max_length=80, required=False, allow_blank=True)
    city = serializers.CharField(max_length=80, required=False, allow_blank=True)


class MyInstitutionView(APIView):
    permission_classes = [IsInstitutionAdminWithInstitution]

    def _inst(self):
        return institution_queryset().get(pk=self.institution_id)

    @extend_schema(responses=InstitutionSerializer)
    def get(self, request):
        return Response(InstitutionSerializer(self._inst()).data)

    @extend_schema(request=InstitutionProfileUpdateSerializer, responses=InstitutionSerializer)
    def patch(self, request):
        inst = self._inst()
        body = InstitutionProfileUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        before = {f: getattr(inst, f) for f in CONTACT_FIELDS}
        for k, v in body.validated_data.items():
            setattr(inst, k, v.strip() if isinstance(v, str) else v)
        inst.save()
        changes = diff(before, {f: getattr(inst, f) for f in CONTACT_FIELDS})
        if changes:
            log_action(request.user, "institution.updated", inst, request=request, name=inst.name,
                       changes=changes, by="institution_admin")
        return Response(InstitutionSerializer(self._inst()).data)


class AddMemberSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=False)
    role = serializers.ChoiceField(choices=MEMBER_ROLES)


class MemberRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=MEMBER_ROLES)


class InstitutionMemberViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet
):
    permission_classes = [IsInstitutionAdminWithInstitution, HasPerm.of(P.INSTITUTION_MEMBERS)]
    serializer_class = MemberSerializer
    pagination_class = AdminPagination
    filter_backends = [filters.SearchFilter]
    search_fields = ["user__email", "user__full_name", "department"]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return Membership.objects.none()
        qs = (
            Membership.objects.filter(institution_id=self.institution_id, status=Membership.Status.ACTIVE)
            .select_related("user")
            .order_by("-created_at")
        )
        role = self.request.query_params.get("role")
        if self.action == "list" and role in Membership.Role.values:
            qs = qs.filter(role=role)
        return qs

    def _editable(self):
        m = self.get_object()
        if m.role == Membership.Role.ADMIN or m.user_id == self.request.user.pk:
            raise ValidationError({"detail": "University admins are managed by SORES super admins."})
        return m

    @extend_schema(request=AddMemberSerializer, responses=MemberSerializer)
    def create(self, request):
        body = AddMemberSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        email, role = body.validated_data["email"].lower(), body.validated_data["role"]
        temp_password = None
        with transaction.atomic():
            from .workspaces import ensure_seat
            from .models import Institution
            ensure_seat(Institution.objects.select_for_update().get(pk=self.institution_id))
            user = User.objects.select_for_update().filter(email=email).first()
            if user is None:
                full_name = body.validated_data.get("full_name")
                if not full_name:
                    raise ValidationError({"full_name": "Required for a new account."})
                temp_password = secrets.token_urlsafe(12)
                user = User.objects.create_user(email, temp_password, full_name=full_name, role=role)
                previous_role = None
            else:
                if user.role in (User.Role.SUPER_ADMIN, User.Role.INST_ADMIN):
                    raise ValidationError({"email": "This account cannot be added as a member."})
                if user.status != User.Status.ACTIVE:
                    raise ValidationError({"email": f"This account is {user.status}."})
                other = Membership.objects.filter(user=user, status=Membership.Status.ACTIVE).exclude(
                    institution_id=self.institution_id
                )
                if other.exists():
                    # Ha muujin jaamacadda kale (xog jaamacad kale ah).
                    raise ValidationError({"email": "This user already belongs to another university."})
                if Membership.objects.filter(user=user, institution_id=self.institution_id,
                                             status=Membership.Status.ACTIVE).exists():
                    raise ValidationError({"email": "This user is already a member."})
                previous_role = user.role
                if user.role != role:
                    user.role = role
                    user.save(update_fields=["role", "updated_at"])
            m, _ = Membership.objects.update_or_create(
                user=user, institution_id=self.institution_id,
                defaults={"role": role, "status": Membership.Status.ACTIVE},
            )
            log_action(request.user, "institution.member_added", m.institution, request=request,
                       email=email, role=role, previous_role=previous_role, new_account=temp_password is not None)
        data = MemberSerializer(m).data
        if temp_password:
            data["temporary_password"] = temp_password  # la tusayo MAR KELIYA
        return Response(data, status=status.HTTP_201_CREATED)

    @extend_schema(request=MemberRoleSerializer, responses=MemberSerializer)
    def partial_update(self, request, pk=None):
        m = self._editable()
        body = MemberRoleSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        role = body.validated_data["role"]
        if role == m.role:
            raise ValidationError({"role": "The member already has this role."})
        previous = m.role
        with transaction.atomic():
            m.role = role
            m.save(update_fields=["role", "updated_at"])
            if not Membership.objects.filter(user_id=m.user_id, status="active").exclude(pk=m.pk).exists():
                User.objects.filter(pk=m.user_id).exclude(role="inst_admin").update(role=role)
            log_action(request.user, "institution.member_role_changed", m.institution, request=request,
                       email=m.user.email, **{"from": previous, "to": role})
        m.refresh_from_db()
        return Response(MemberSerializer(m).data)

    def destroy(self, request, pk=None):
        m = self._editable()
        with transaction.atomic():
            m.status = Membership.Status.REMOVED
            m.save(update_fields=["status", "updated_at"])
            # Ka bax jaamacadda -> cilmi-baare madax-bannaan (mar dambe ma kormeero, xog jaamacad ma arko).
            if not Membership.objects.filter(user_id=m.user_id, status="active").exclude(pk=m.pk).exists():
                User.objects.filter(pk=m.user_id).exclude(role="inst_admin").update(role=User.Role.RESEARCHER)
            log_action(request.user, "institution.member_removed", m.institution, request=request,
                       email=m.user.email, role=m.role)
        return Response(status=status.HTTP_204_NO_CONTENT)
