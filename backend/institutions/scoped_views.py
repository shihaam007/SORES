"""
Institution Admin: /api/v1/institution/* — JAAMACADDIISA OO KELIYA.

Jaamacadda waxaa laga helaa xubinnimada admin-ka (permission-ka IsInstitutionAdminWithInstitution),
marnaba URL-ka ama body-ga. Sidaas darteed jaamacad kale xogteeda lama gaari karo:
xubin jaamacad kale ka tirsan -> 404.

GET/PATCH institution                    profile-ka (xiriirka oo keliya; magaca/domain-ka Super Admin)
GET/POST  institution/members            ?role=student|lecturer|member|admin&status=active|pending|rejected&search=
PATCH     institution/members/{id}       {role?, department?}
DELETE    institution/members/{id}       ka saar jaamacadda
POST      institution/members/{id}/approve {role?, department?}   join request -> active
POST      institution/members/{id}/reject  {reason}
GET/POST  institution/departments        · PATCH/DELETE institution/departments/{id}
"""

import secrets

from django.utils import timezone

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

from rest_framework.decorators import action

from . import affiliation
from .models import Department, Institution, Membership
from .serializers import InstitutionSerializer, MemberSerializer
from .views import institution_queryset

MEMBER_ROLES = [Membership.Role.STUDENT, Membership.Role.LECTURER, Membership.Role.MEMBER]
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
    role = serializers.ChoiceField(choices=MEMBER_ROLES, required=False)
    department = serializers.UUIDField(required=False, allow_null=True)


class DecisionSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=MEMBER_ROLES, required=False)
    department = serializers.UUIDField(required=False, allow_null=True)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class DepartmentSerializer(serializers.ModelSerializer):
    members_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Department
        fields = ["id", "name", "members_count", "created_at"]
        read_only_fields = ["id", "members_count", "created_at"]

    def validate_name(self, value):
        value = value.strip()
        if len(value) < 2:
            raise serializers.ValidationError("Enter a name.")
        return value


def _department(institution_id, value):
    if value is None:
        return None
    d = Department.objects.filter(pk=value, institution_id=institution_id).first()
    if d is None:
        raise ValidationError({"department": "Unknown department."})
    return d


class InstitutionMemberViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet
):
    permission_classes = [IsInstitutionAdminWithInstitution, HasPerm.of(P.INSTITUTION_MEMBERS)]
    serializer_class = MemberSerializer
    pagination_class = AdminPagination
    filter_backends = [filters.SearchFilter]
    search_fields = ["user__email", "user__full_name", "department__name"]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return Membership.objects.none()
        status_ = self.request.query_params.get("status") if self.action == "list" else None
        if self.action in ("approve", "reject"):
            statuses = [Membership.Status.PENDING]
        elif status_ in (Membership.Status.PENDING, Membership.Status.REJECTED):
            statuses = [status_]
        else:
            statuses = [Membership.Status.ACTIVE]
        qs = (
            Membership.objects.filter(institution_id=self.institution_id, status__in=statuses)
            .select_related("user", "department")
            .order_by("-created_at")
        )
        dept = self.request.query_params.get("department")
        if self.action == "list" and dept:
            qs = qs.filter(department_id=dept)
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
        inst = Institution.objects.get(pk=self.institution_id)
        if role not in affiliation.roles_for(inst):
            raise ValidationError({"role": "This role is not available here."})
        affiliation.check_member_room(inst)
        temp_password = None
        with transaction.atomic():
            user = User.objects.select_for_update().filter(email=email).first()
            if user is None:
                full_name = body.validated_data.get("full_name")
                if not full_name:
                    raise ValidationError({"full_name": "Required for a new account."})
                temp_password = secrets.token_urlsafe(12)
                user = User.objects.create_user(email, temp_password, full_name=full_name,
                                                role=affiliation.USER_ROLE[role])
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
                if user.role != affiliation.USER_ROLE[role]:
                    user.role = affiliation.USER_ROLE[role]
                    user.save(update_fields=["role", "updated_at"])
            m, _ = Membership.objects.update_or_create(
                user=user, institution_id=self.institution_id,
                defaults={"role": role, "status": Membership.Status.ACTIVE, "decided_by": request.user,
                          "decided_at": timezone.now(), "note": ""},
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
        v = body.validated_data
        if "department" in v:
            m.department = _department(self.institution_id, v["department"])
            m.save(update_fields=["department", "updated_at"])
            log_action(request.user, "institution.member_department", m.institution, request=request,
                       email=m.user.email, department=m.department.name if m.department else None)
        role = v.get("role")
        if role and role != m.role:
            if role not in affiliation.roles_for(m.institution):
                raise ValidationError({"role": "This role is not available here."})
            previous = m.role
            with transaction.atomic():
                m.role = role
                m.save(update_fields=["role", "updated_at"])
                # The account role follows only when this is their one institution (and never for an admin).
                if not Membership.objects.filter(user_id=m.user_id, status="active").exclude(pk=m.pk).exists():
                    User.objects.filter(pk=m.user_id).exclude(role="inst_admin").update(role=affiliation.USER_ROLE[role])
                log_action(request.user, "institution.member_role_changed", m.institution, request=request,
                           email=m.user.email, **{"from": previous, "to": role})
        m.refresh_from_db()
        return Response(MemberSerializer(m).data)

    @extend_schema(request=DecisionSerializer, responses=MemberSerializer)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        m = self.get_object()
        body = DecisionSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        v = body.validated_data
        dept = _department(self.institution_id, v.get("department")) if v.get("department") else None
        m = affiliation.decide(m, approve=True, actor=request.user, role=v.get("role"), department=dept, request=request)
        return Response(MemberSerializer(m).data)

    @extend_schema(request=DecisionSerializer, responses=MemberSerializer)
    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        m = self.get_object()
        body = DecisionSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        m = affiliation.decide(m, approve=False, actor=request.user, reason=body.validated_data["reason"], request=request)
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


class DepartmentViewSet(viewsets.ModelViewSet):
    """The institution admin's departments (their own institution only)."""

    permission_classes = [IsInstitutionAdminWithInstitution, HasPerm.of(P.INSTITUTION_MEMBERS)]
    serializer_class = DepartmentSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        from django.db.models import Count, Q

        if getattr(self, "swagger_fake_view", False):
            return Department.objects.none()
        return Department.objects.filter(institution_id=self.institution_id).annotate(
            members_count=Count("members", filter=Q(members__status=Membership.Status.ACTIVE)))

    def _unique(self, name, exclude=None):
        qs = Department.objects.filter(institution_id=self.institution_id, name__iexact=name)
        if exclude is not None:
            qs = qs.exclude(pk=exclude.pk)
        if qs.exists():
            raise ValidationError({"name": "A department with this name already exists."})

    def perform_create(self, serializer):
        self._unique(serializer.validated_data["name"])
        d = serializer.save(institution_id=self.institution_id)
        log_action(self.request.user, "institution.department_created", d.institution, request=self.request, name=d.name)

    def perform_update(self, serializer):
        self._unique(serializer.validated_data.get("name", serializer.instance.name), exclude=serializer.instance)
        d = serializer.save()
        log_action(self.request.user, "institution.department_renamed", d.institution, request=self.request, name=d.name)

    def perform_destroy(self, instance):
        log_action(self.request.user, "institution.department_deleted", instance.institution, request=self.request,
                   name=instance.name)
        instance.delete()
