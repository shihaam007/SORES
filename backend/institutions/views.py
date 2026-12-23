"""Maamulka jaamacadaha: /api/v1/admin/institutions/* iyo codsiga dadweynaha."""

import secrets

from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Prefetch, Q
from django.utils import timezone
from django_filters import rest_framework as df
from rest_framework import filters, generics, mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from accounts.audit import diff, log_action
from accounts.models import User
from accounts.pagination import AdminPagination
from accounts.permissions import IsSuperAdmin
from accounts.serializers import OptionalReasonSerializer, ReasonSerializer
from billing import services, university
from billing.models import Subscription, TrialRecord
from core.registry import get_setting

from .models import Institution, Membership
from .serializers import (
    EDITABLE,
    ApproveSerializer,
    InstitutionCreateSerializer,
    InstitutionSerializer,
    InstitutionUpdateSerializer,
    MemberSerializer,
    PublicInstitutionRegisterSerializer,
    UniversityAdminSerializer,
)
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView


def institution_queryset():
    """Jaamacadaha oo leh tirada xubnaha iyo subscription-ka (admin iyo institution admin labaduba)."""
    active = Q(memberships__status="active")
    return (
        Institution.objects.select_related("decided_by")
        .annotate(
            students_count=Count("memberships", filter=active & Q(memberships__role="student"), distinct=True),
            lecturers_count=Count("memberships", filter=active & Q(memberships__role="lecturer"), distinct=True),
            admins_count=Count("memberships", filter=active & Q(memberships__role="admin"), distinct=True),
            members_count=Count("memberships", filter=active & ~Q(memberships__role="admin"), distinct=True),
            pending_count=Count("memberships", filter=Q(memberships__status="pending"), distinct=True),
            trial_used=Exists(TrialRecord.objects.filter(institution=OuterRef("pk"))),
        )
        .prefetch_related(
            Prefetch("subscriptions", queryset=Subscription.objects.select_related("plan").order_by("-created_at"))
        )
    )


class PublicInstitutionPlansView(APIView):
    """GET public/institutions/plans — qorshayaasha jaamacadaha (bil / sannad, tijaabo) + hababka lacag-bixinta."""

    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        # ?kind=university|organization&include_free=1 (sign-up); without them: the paid university plans.
        # Organizations also see the custom (quote) plans.
        kind = request.query_params.get("kind")
        kind = kind if kind in university.KIND_SEGMENT else None
        free = request.query_params.get("include_free") == "1"
        plans = list(university.institution_plans(kind, include_free=free) if (kind or free) else university.institution_plans())
        if kind == "organization":
            from billing.models import Plan
            plans += list(Plan.objects.filter(audience="institution", is_active=True, price__isnull=True))
        return Response({
            "plans": [university.plan_payload(p) for p in plans if not kind or university.plan_kind(p) == kind],
            "payment_methods": [{"value": p.value, "label": p.label} for p in services.SELF_SERVICE_PROVIDERS],
            "payment_instructions": get_setting("payment_instructions"),
            "trial_days": university.TRIAL_DAYS,
        })


class PublicInstitutionRegisterView(generics.CreateAPIView):
    """
    POST public/institutions/register — jaamacaddu way is-diiwaangelisaa (aan sugin ansixin):
    jaamacad `pending` + maamulaha (inst_admin) + subscription (trial / pending_verification / pending_payment).
    Super Admin ayaa dib u eega diiwaangelinta oo xaqiijiya lacagta.
    """

    serializer_class = PublicInstitutionRegisterSerializer
    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "institution_register"

    def create(self, request, *args, **kwargs):
        if not get_setting("allow_institution_requests"):
            raise PermissionDenied("University requests are closed at the moment.")
        ser = self.get_serializer(data=request.data)
        ser.is_valid(raise_exception=True)
        inst, admin, sub = university.register_institution(ser.validated_data, request=request)
        return Response(
            {"id": str(inst.id), "name": inst.name, "status": inst.status, "admin_email": admin.email,
             "subscription": {"status": sub.status, "billing_period": sub.billing_period,
                              "trial_ends_at": sub.trial_ends_at.isoformat() if sub.trial_ends_at else None}},
            status=status.HTTP_201_CREATED,
        )


class InstitutionFilter(df.FilterSet):
    status = df.ChoiceFilter(choices=Institution.Status.choices)
    verified = df.BooleanFilter()
    subscription_status = df.ChoiceFilter(choices=Subscription.Status.choices, method="filter_sub")

    def filter_sub(self, qs, name, value):
        current = Subscription.objects.filter(institution=OuterRef("pk"), status=value)
        return qs.filter(Exists(current))

    class Meta:
        model = Institution
        fields = ["status", "verified", "subscription_status"]


class AdminInstitutionViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet
):
    """
    GET/POST admin/institutions · GET/PATCH admin/institutions/{id}
    POST .../approve {plan?} · .../reject {reason} · .../admins {email, full_name?}
    GET  .../members?role=student|lecturer|admin
    POST .../activate-subscription {reason?} · .../suspend-subscription {reason}
    POST .../suspend {reason} · .../activate — akoonka jaamacadda (xubnaha oo dhan way xirmaan)
    """

    permission_classes = [IsSuperAdmin]
    pagination_class = AdminPagination
    http_method_names = ["get", "post", "patch", "head", "options"]
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = InstitutionFilter
    search_fields = ["name", "domain", "contact_email", "contact_name"]
    ordering_fields = ["name", "created_at", "students_count", "lecturers_count"]
    ordering = ["-created_at"]

    def get_queryset(self):
        if self.action in ("list", "retrieve"):
            university.sync_expired()
        return institution_queryset()

    def get_serializer_class(self):
        return {"create": InstitutionCreateSerializer, "partial_update": InstitutionUpdateSerializer}.get(
            self.action, InstitutionSerializer
        )

    def _out(self, inst, code=status.HTTP_200_OK):
        return Response(InstitutionSerializer(self.get_queryset().get(pk=inst.pk)).data, status=code)

    # ---- ku dar jaamacad (si toos ah loo ansixiyay) ----
    def create(self, request, *args, **kwargs):
        ser = self.get_serializer(data=request.data)
        ser.is_valid(raise_exception=True)
        plan = ser.validated_data.pop("plan", None)
        with transaction.atomic():
            inst = Institution.objects.create(
                **ser.validated_data,
                slug=Institution.unique_slug(ser.validated_data["name"]),
                status=Institution.Status.APPROVED, decided_by=request.user, decided_at=timezone.now(),
            )
            log_action(request.user, "institution.created", inst, request=request, name=inst.name)
            if plan:
                services.create_subscription(actor=request.user, plan=plan, institution=inst, request=request)
        return self._out(inst, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        inst = self.get_object()
        ser = self.get_serializer(inst, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        fields = EDITABLE + ["verified"]
        before = {f: getattr(inst, f) for f in fields}
        ser.save()
        changes = diff(before, {f: getattr(inst, f) for f in fields})
        if changes:
            log_action(request.user, "institution.updated", inst, request=request, name=inst.name, changes=changes)
        return self._out(inst)

    # ---- codsiyada: aqbal / diid ----
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        inst = self.get_object()
        if inst.status == Institution.Status.APPROVED:
            raise ValidationError({"detail": "This university is already approved."})
        body = ApproveSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        plan = body.validated_data.get("plan")
        with transaction.atomic():
            previous = inst.status
            inst.status, inst.rejection_reason = Institution.Status.APPROVED, ""
            inst.decided_by, inst.decided_at = request.user, timezone.now()
            inst.save(update_fields=["status", "rejection_reason", "decided_by", "decided_at", "updated_at"])
            log_action(request.user, "institution.approved", inst, request=request, name=inst.name,
                       plan=plan.name if plan else None, **{"from": previous})
            university.on_institution_approved(inst, actor=request.user, request=request)
            if plan:
                services.create_subscription(actor=request.user, plan=plan, institution=inst, request=request)
        return self._out(inst)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        inst = self.get_object()
        if inst.status != Institution.Status.PENDING:
            raise ValidationError({"detail": "Only pending requests can be rejected."})
        body = ReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        reason = body.validated_data["reason"]
        with transaction.atomic():
            inst.status, inst.rejection_reason = Institution.Status.REJECTED, reason
            inst.decided_by, inst.decided_at = request.user, timezone.now()
            inst.save(update_fields=["status", "rejection_reason", "decided_by", "decided_at", "updated_at"])
            log_action(request.user, "institution.rejected", inst, request=request, name=inst.name, reason=reason)
            university.on_institution_rejected(inst, actor=request.user, reason=reason, request=request)
        university._notify_admins(inst, "University registration not approved", reason, link="/university/billing")
        return self._out(inst)

    # ---- akoonka jaamacadda: hakin / dib u fur ----
    @action(detail=True, methods=["post"])
    def suspend(self, request, pk=None):
        inst = self.get_object()
        if inst.status not in (Institution.Status.APPROVED, Institution.Status.PENDING):
            raise ValidationError({"detail": f"A {inst.status} university cannot be suspended."})
        body = ReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        reason = body.validated_data["reason"]
        previous = inst.status
        inst.status, inst.suspension_reason = Institution.Status.SUSPENDED, reason
        inst.save(update_fields=["status", "suspension_reason", "updated_at"])
        log_action(request.user, "institution.suspended", inst, request=request, name=inst.name, reason=reason,
                   **{"from": previous})
        university._notify_admins(inst, "University account suspended", reason, link="/university/billing")
        return self._out(inst)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        inst = self.get_object()
        if inst.status != Institution.Status.SUSPENDED:
            raise ValidationError({"detail": "Only suspended universities can be activated."})
        # Hore loo ansixiyay (decided_at) -> approved; haddii kale wali dib-u-eegis ayay sugaysaa.
        inst.status = Institution.Status.APPROVED if inst.decided_at else Institution.Status.PENDING
        inst.suspension_reason = ""
        inst.save(update_fields=["status", "suspension_reason", "updated_at"])
        log_action(request.user, "institution.activated", inst, request=request, name=inst.name,
                   **{"to": inst.status})
        university._notify_admins(inst, "University account reactivated", "", link="/university")
        return self._out(inst)

    # ---- university admin ----
    @action(detail=True, methods=["post"])
    def admins(self, request, pk=None):
        inst = self.get_object()
        if inst.status != Institution.Status.APPROVED:
            raise ValidationError({"detail": "Approve the university before adding an admin."})
        body = UniversityAdminSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        email = body.validated_data["email"].lower()
        temp_password = None
        with transaction.atomic():
            user = User.objects.filter(email=email).first()
            if user is None:
                full_name = body.validated_data.get("full_name")
                if not full_name:
                    raise ValidationError({"full_name": "Required for a new account."})
                temp_password = secrets.token_urlsafe(12)
                user = User.objects.create_user(email, temp_password, full_name=full_name, role=User.Role.INST_ADMIN)
                action_name, previous_role = "institution.admin_created", None
            else:
                if user.role == User.Role.SUPER_ADMIN:
                    raise ValidationError({"email": "A super admin cannot be a university admin."})
                if user.status != User.Status.ACTIVE:
                    raise ValidationError({"email": f"This account is {user.status}."})
                if Membership.objects.filter(user=user, role=Membership.Role.ADMIN, status="active").exclude(institution=inst).exists():
                    raise ValidationError({"email": "This user already administers another university."})
                previous_role = user.role
                if user.role != User.Role.INST_ADMIN:
                    user.role = User.Role.INST_ADMIN
                    user.save(update_fields=["role", "updated_at"])
                action_name = "institution.admin_assigned"
            Membership.objects.update_or_create(
                user=user, institution=inst, defaults={"role": Membership.Role.ADMIN, "status": Membership.Status.ACTIVE}
            )
            log_action(request.user, action_name, inst, request=request, name=inst.name, admin_email=email,
                       previous_role=previous_role)
        data = {"user": {"id": str(user.id), "email": user.email, "full_name": user.full_name, "role": user.role}}
        if temp_password:
            data["temporary_password"] = temp_password  # la tusayo MAR KELIYA
        return Response(data, status=status.HTTP_201_CREATED if temp_password else status.HTTP_200_OK)

    @action(detail=True, methods=["get"])
    def members(self, request, pk=None):
        inst = self.get_object()
        qs = inst.memberships.filter(status=Membership.Status.ACTIVE).select_related("user").order_by("-created_at")
        role = request.query_params.get("role")
        if role in Membership.Role.values:
            qs = qs.filter(role=role)
        page = self.paginate_queryset(qs)
        return self.get_paginated_response(MemberSerializer(page, many=True).data)

    # ---- subscription-ka jaamacadda ----
    def _current_sub(self, inst):
        sub = inst.subscriptions.exclude(status=Subscription.Status.CANCELLED).select_related("plan").first()
        if sub is None:
            raise ValidationError({"detail": "This university has no subscription. Create one first."})
        return sub

    @action(detail=True, methods=["post"], url_path="activate-subscription")
    def activate_subscription(self, request, pk=None):
        inst = self.get_object()
        body = OptionalReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        sub = self._current_sub(inst)
        university.admin_activate(sub, actor=request.user, reason=body.validated_data["reason"], request=request)
        return self._out(inst)

    @action(detail=True, methods=["post"], url_path="suspend-subscription")
    def suspend_subscription(self, request, pk=None):
        inst = self.get_object()
        body = ReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        services.set_status(self._current_sub(inst), Subscription.Status.SUSPENDED, actor=request.user,
                            reason=body.validated_data["reason"], request=request)
        return self._out(inst)
