"""Super Admin: plans, subscriptions, payments — /api/v1/admin/{plans,subscriptions,payments,billing}"""

from django.db import transaction
from django.db.models import Count, Prefetch, Q, Sum
from django.utils import timezone
from django_filters import rest_framework as df
from rest_framework import filters, mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from accounts.audit import diff, log_action
from accounts.models import User
from accounts.pagination import AdminPagination
from accounts.permissions import IsSuperAdmin
from accounts.serializers import OptionalReasonSerializer, ReasonSerializer
from institutions.models import Institution

from . import catalog, products, services, university
from .models import Payment, Plan, Subscription
from .serializers import (
    ChangePlanSerializer,
    ChoosePlanSerializer,
    PaymentSerializer,
    PaymentStatusSerializer,
    PlanSerializer,
    PublicPlanSerializer,
    SubscriptionCreateSerializer,
    SubscriptionSerializer,
    plans_queryset,
)

PLAN_FIELDS = ["name", "slug", "description", "audience", "segment", "price", "yearly_price", "trial_enabled", "currency", "interval", "limits", "features", "is_active"]


# ---------------------------------------------------------------- plans
class PlanFilter(df.FilterSet):
    audience = df.ChoiceFilter(choices=Plan.Audience.choices)
    segment = df.ChoiceFilter(choices=Plan.Segment.choices)
    is_active = df.BooleanFilter()
    free = df.BooleanFilter(method="filter_free")

    def filter_free(self, qs, name, value):
        return qs.filter(price=0) if value else qs.exclude(price=0)

    class Meta:
        model = Plan
        fields = ["audience", "segment", "is_active", "free"]


class AdminPlanViewSet(viewsets.ModelViewSet):
    """
    GET/POST admin/plans · GET/PATCH/DELETE admin/plans/{id}
    Plan bilaash ah = price 0. `limits`: max_forms, max_responses_per_form, ai_searches_per_month,
    pdf_chats, storage_gb, seats (null = aan xad lahayn). DELETE kaliya haddii aan subscriber jirin.
    """

    permission_classes = [IsSuperAdmin]
    serializer_class = PlanSerializer
    pagination_class = AdminPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = PlanFilter
    search_fields = ["name", "slug"]
    ordering_fields = ["name", "price", "created_at", "subscribers_count"]
    ordering = ["audience", "price", "name"]  # Meta.ordering lagama isticmaalo queries-ka Count leh

    def get_queryset(self):
        return plans_queryset()

    def perform_create(self, serializer):
        plan = serializer.save()
        log_action(self.request.user, "plan.created", plan, request=self.request, name=plan.name,
                   price=str(plan.price), audience=plan.audience)

    def perform_update(self, serializer):
        before = {f: getattr(serializer.instance, f) for f in PLAN_FIELDS}
        plan = serializer.save()
        changes = diff(before, {f: getattr(plan, f) for f in PLAN_FIELDS})
        if changes:
            log_action(self.request.user, "plan.updated", plan, request=self.request, name=plan.name, changes=changes)

    def destroy(self, request, *args, **kwargs):
        plan = self.get_object()
        if plan.subscriptions.exists():
            raise ValidationError({"detail": "This plan has subscriptions. Deactivate it instead of deleting."})
        log_action(request.user, "plan.deleted", plan, request=request, name=plan.name)
        plan.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# -------------------------------------------------------- subscriptions
class SubscriptionFilter(df.FilterSet):
    status = df.ChoiceFilter(choices=Subscription.Status.choices)
    plan = df.UUIDFilter(field_name="plan_id")
    owner_type = df.ChoiceFilter(choices=[("user", "user"), ("institution", "institution")], method="filter_owner")
    payment_status = df.ChoiceFilter(choices=Payment.Status.choices, method="filter_payment")
    billing_period = df.ChoiceFilter(choices=Plan.Interval.choices)

    def filter_owner(self, qs, name, value):
        return qs.filter(institution__isnull=(value == "user"))

    def filter_payment(self, qs, name, value):
        # xaaladda lacag-bixinta ugu dambeysay
        from django.db.models import OuterRef, Subquery

        latest = Payment.objects.filter(subscription=OuterRef("pk")).order_by("-created_at").values("status")[:1]
        return qs.annotate(_latest=Subquery(latest)).filter(_latest=value)

    class Meta:
        model = Subscription
        fields = ["status", "plan", "owner_type", "payment_status", "billing_period"]


class AdminSubscriptionViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet
):
    """
    GET/POST admin/subscriptions · GET admin/subscriptions/{id}
    POST .../activate {reason?} · .../suspend {reason} · .../cancel {reason} · .../change-plan {plan}
    POST .../grant-trial {reason?} · .../end-trial {reason?}  (jaamacadaha)
    """

    permission_classes = [IsSuperAdmin]
    pagination_class = AdminPagination
    serializer_class = SubscriptionSerializer
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = SubscriptionFilter
    search_fields = ["user__email", "user__full_name", "institution__name", "plan__name"]
    ordering_fields = ["created_at", "current_period_end", "status"]
    ordering = ["-created_at"]

    def get_queryset(self):
        if self.action in ("list", "retrieve"):
            university.sync_expired()
        return Subscription.objects.select_related("plan", "user", "institution").prefetch_related(
            Prefetch("payments", queryset=Payment.objects.order_by("-created_at"))
        )

    def _out(self, sub, code=status.HTTP_200_OK):
        return Response(SubscriptionSerializer(self.get_queryset().get(pk=sub.pk)).data, status=code)

    def create(self, request, *args, **kwargs):
        data = SubscriptionCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if v["owner_type"] == "user":
            owner = User.objects.filter(pk=v["owner_id"]).exclude(status=User.Status.DELETED).first()
            kwargs_ = {"user": owner}
            if owner is not None and owner.role == User.Role.SUPER_ADMIN:
                raise ValidationError({"owner_id": "Super admins do not need a subscription."})
        else:
            owner = Institution.objects.filter(pk=v["owner_id"]).first()
            kwargs_ = {"institution": owner}
            if owner is not None and owner.status != Institution.Status.APPROVED:
                raise ValidationError({"owner_id": "The university must be approved first."})
        if owner is None:
            raise ValidationError({"owner_id": "Owner not found."})
        sub = services.create_subscription(
            actor=request.user, plan=v["plan"], period_end=v.get("period_end"), request=request, **kwargs_
        )
        return self._out(sub, status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        reason = self._reason(OptionalReasonSerializer, request)
        sub = self.get_object()
        if sub.institution_id:
            return self._out(university.admin_activate(sub, actor=request.user, reason=reason, request=request))
        return self._out(services.set_status(sub, Subscription.Status.ACTIVE, actor=request.user, reason=reason, request=request))

    def _institution_sub(self):
        sub = self.get_object()
        if not sub.institution_id:
            raise ValidationError({"detail": "Free trials are only for university subscriptions."})
        return sub

    @action(detail=True, methods=["post"], url_path="grant-trial")
    def grant_trial(self, request, pk=None):
        reason = self._reason(OptionalReasonSerializer, request)
        return self._out(university.grant_trial(self._institution_sub(), actor=request.user, reason=reason, request=request))

    @action(detail=True, methods=["post"], url_path="end-trial")
    def end_trial(self, request, pk=None):
        reason = self._reason(OptionalReasonSerializer, request)
        return self._out(university.end_trial(self._institution_sub(), actor=request.user, reason=reason, request=request))

    @action(detail=True, methods=["post"])
    def suspend(self, request, pk=None):
        reason = self._reason(ReasonSerializer, request)
        return self._out(services.set_status(self.get_object(), Subscription.Status.SUSPENDED, actor=request.user, reason=reason, request=request))

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        reason = self._reason(ReasonSerializer, request)
        return self._out(services.set_status(self.get_object(), Subscription.Status.CANCELLED, actor=request.user, reason=reason, request=request))

    @action(detail=True, methods=["post"], url_path="change-plan")
    def change_plan(self, request, pk=None):
        data = ChangePlanSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return self._out(services.change_plan(self.get_object(), data.validated_data["plan"], actor=request.user, request=request))

    @staticmethod
    def _reason(serializer_class, request):
        data = serializer_class(data=request.data)
        data.is_valid(raise_exception=True)
        return data.validated_data.get("reason", "")


# ------------------------------------------------------------- payments
class PaymentFilter(df.FilterSet):
    status = df.ChoiceFilter(choices=Payment.Status.choices)
    provider = df.ChoiceFilter(choices=Payment.Provider.choices)
    subscription = df.UUIDFilter(field_name="subscription_id")
    created_after = df.DateFilter(field_name="created_at", lookup_expr="date__gte")
    created_before = df.DateFilter(field_name="created_at", lookup_expr="date__lte")

    class Meta:
        model = Payment
        fields = ["status", "provider", "subscription", "created_after", "created_before"]


class AdminPaymentViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet
):
    """
    GET/POST admin/payments (diiwaangeli lacag gacan ah) · GET admin/payments/{id}
    PATCH admin/payments/{id}/status {status, note?}  — pending | paid | failed | refunded
    POST  admin/payments/{id}/approve · .../reject {reason} — xaqiijinta lacagta (pending oo keliya)
    Lacag la xaqiijiyay waxay furtaa subscription-ka sugayay (shakhsi ama jaamacad).
    """

    permission_classes = [IsSuperAdmin]
    pagination_class = AdminPagination
    serializer_class = PaymentSerializer
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = PaymentFilter
    search_fields = [
        "reference", "merchant_reference", "gateway_transaction_id", "subscription__user__email",
        "subscription__institution__name", "user__email",
    ]
    ordering_fields = ["created_at", "amount", "paid_at"]
    ordering = ["-created_at"]

    def get_queryset(self):
        return Payment.objects.select_related(
            "subscription__plan", "subscription__user", "subscription__institution", "recorded_by", "user"
        )

    def perform_create(self, serializer):
        paid = serializer.validated_data.get("status") == Payment.Status.PAID
        with transaction.atomic():
            payment = serializer.save(recorded_by=self.request.user, paid_at=timezone.now() if paid else None)
            log_action(
                self.request.user, "payment.recorded", payment, request=self.request,
                amount=str(payment.amount), currency=payment.currency, provider=payment.provider,
                status=payment.status, owner=serializer.get_subscription_label(payment)["owner"],
            )
            self._after_status(payment, note=payment.note)

    def _after_status(self, payment, *, note=""):
        """Xaaladda lacagta -> subscription-ka (isku-xidhnaan)."""
        if payment.is_product:  # one-time product (billing/products.py): paid unlocks it; refunds stay manual
            products.on_paid(payment, actor=self.request.user, request=self.request)
        elif payment.subscription.institution_id:
            if payment.status == Payment.Status.PAID:
                university.activate_from_payment(payment, actor=self.request.user, request=self.request)
            elif payment.status == Payment.Status.FAILED:
                university.on_payment_failed(payment, actor=self.request.user, reason=note, request=self.request)
        else:
            services.activate_if_awaiting(payment, actor=self.request.user, request=self.request)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        payment = university.approve_payment(self.get_object(), actor=request.user, request=request)
        return Response(self.get_serializer(payment).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        body = ReasonSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        payment = university.reject_payment(self.get_object(), actor=request.user,
                                            reason=body.validated_data["reason"], request=request)
        return Response(self.get_serializer(payment).data)

    @action(detail=True, methods=["post"])
    def check(self, request, pk=None):
        """Ask the gateway again for an open online payment (WaafiPay HPP_GETTRANINFO)."""
        from . import checkout

        payment = self.get_object()
        if not payment.gateway:
            raise ValidationError({"detail": "Only online payments can be checked with the gateway."})
        payment = checkout.refresh(payment, force=True)
        return Response(self.get_serializer(payment).data)

    @action(detail=True, methods=["patch"], url_path="status")
    def set_status(self, request, pk=None):
        payment = self.get_object()
        data = PaymentStatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        new = data.validated_data["status"]
        if payment.gateway and new == Payment.Status.PAID:
            raise ValidationError({"status": "Online payments become paid only when the gateway confirms them."})
        if new == payment.status:
            raise ValidationError({"status": f"Payment is already {new}."})
        previous = payment.status
        with transaction.atomic():
            payment.status = new
            if new == Payment.Status.PAID and payment.paid_at is None:
                payment.paid_at = timezone.now()
            if data.validated_data["note"]:
                payment.note = data.validated_data["note"]
            payment.save(update_fields=["status", "paid_at", "note", "updated_at"])
            log_action(
                request.user, "payment.status_changed", payment, request=request,
                amount=str(payment.amount), currency=payment.currency, note=data.validated_data["note"],
                owner=self.get_serializer(payment).get_subscription_label(payment)["owner"],
                **{"from": previous, "to": new},
            )
            self._after_status(payment, note=data.validated_data["note"])
        return Response(self.get_serializer(payment).data)


# -------------------------------------------------------------- summary
class BillingSummaryView(APIView):
    """GET admin/billing/summary — subscriptions iyo lacagaha marka la isbarbar dhigo."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        subs = {s: 0 for s in Subscription.Status.values}
        for row in Subscription.objects.values("status").annotate(n=Count("id")):
            subs[row["status"]] = row["n"]
        pays = {s: {"count": 0, "amount": {}} for s in Payment.Status.values}
        for row in Payment.objects.values("status", "currency").annotate(n=Count("id"), total=Sum("amount")):
            bucket = pays[row["status"]]
            bucket["count"] += row["n"]
            bucket["amount"][row["currency"]] = f"{row['total']:.2f}"
        return Response(
            {
                "subscriptions": subs,
                "payments": pays,
                "revenue_paid": pays["paid"]["amount"],
                "plans": [
                    {"id": str(p.id), "name": p.name, "slug": p.slug, "subscribers": p.subscribers_count}
                    for p in plans_queryset().order_by("audience", "price")
                ],
            }
        )


# -------------------------------------------------------------- self-service (onboarding)
class MyPlansView(APIView):
    """GET billing/plans — qorshayaasha shakhsiga ah ee firfircoon (magac, qiime, xad) + hababka lacag-bixinta."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        from core.registry import get_setting

        plans = Plan.objects.filter(audience=Plan.Audience.INDIVIDUAL, is_active=True).exclude(price__isnull=True)
        return Response({
            "plans": [
                {**PublicPlanSerializer(p).data, **university.plan_payload(p)} for p in plans.order_by("price", "name")
            ],
            "payment_methods": [
                {"value": p.value, "label": p.label} for p in services.SELF_SERVICE_PROVIDERS
            ],
            "payment_instructions": get_setting("payment_instructions"),
        })


class PublicPlansView(APIView):
    """
    GET public/plans — bogga qiimayaasha (dadweyne): qorshayaasha shakhsiga iyo jaamacadaha ee firfircoon,
    qiimaha bishii / sannadkii (Super Admin ayaa dejiya), qiimo-dhimista sannadlaha, iyo tijaabada.
    """

    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        from django.db.models import F

        active = Plan.objects.filter(is_active=True)
        # Shakhsiyaadka marka hore, kadib jaamacadaha / hay'adaha; mid kasta qiimaha (custom ugu dambeyn).
        order = ("audience", F("price").asc(nulls_last=True), "name")
        payload = lambda qs: [university.plan_payload(p) for p in qs.order_by(*order)]  # noqa: E731
        return Response({
            "academic": payload(active.filter(segment=Plan.Segment.ACADEMIC)),
            "industry": payload(active.filter(segment=Plan.Segment.INDUSTRY)),
            "individual": payload(active.filter(audience=Plan.Audience.INDIVIDUAL)),
            "institution": payload(active.filter(audience=Plan.Audience.INSTITUTION)),
            "trial_days": university.TRIAL_DAYS,
            # Plus / Pro / Scale for Academic and Industry, straight from billing/catalog.py (/pricing, /onboarding).
            "catalog": catalog.public_payload(Plan),
        })


class MySubscriptionView(APIView):
    """GET billing/me — qorshahayga · POST billing/me {plan, provider?, reference?} — dooro (onboarding)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({"subscription": services.my_subscription_summary(request.user)})

    @extend_schema(request=ChoosePlanSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = ChoosePlanSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        services.choose_plan(request.user, body.validated_data["plan"], provider=body.validated_data["provider"],
                             reference=body.validated_data["reference"],
                             billing_period=body.validated_data["billing_period"], request=request)
        return Response({"subscription": services.my_subscription_summary(request.user)},
                        status=status.HTTP_201_CREATED)


# ---------------------------------------------------------------- clients
class AdminClientsView(APIView):
    """GET admin/clients?kind=individual|university&segment=academic|industry&status=&plan=&search=&page= — macaamiisha oo dhan + soo koobid."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        from . import clients

        q = request.query_params
        kind = q.get("kind", "")
        status_ = q.get("status", "")
        if kind and kind not in clients.KINDS:
            raise ValidationError({"kind": "Use individual or university."})
        if status_ and status_ != "none" and status_ not in Subscription.Status.values:
            raise ValidationError({"status": "Unknown status."})
        try:
            page = max(1, int(q.get("page", 1)))
            size = min(100, max(1, int(q.get("page_size", AdminPagination.page_size))))
        except ValueError:
            raise ValidationError({"page": "Must be a number."})
        university.sync_expired()
        segment = q.get("segment", "")
        if segment and segment not in clients.SEGMENTS:
            raise ValidationError({"segment": "Use academic or industry."})
        users, unis = clients.filtered(
            kind=kind, status=status_, plan=q.get("plan", ""), search=q.get("search", "").strip(), segment=segment
        )
        count, rows = clients.page_rows(users, unis, page, size)
        return Response({"count": count, "results": rows, "summary": clients.summary()})


class AdminClientDetailView(APIView):
    """GET admin/clients/{individual|university}/{id} — xogta macmiilka oo dhan."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, kind, pk):
        from django.shortcuts import get_object_or_404

        from . import clients

        if kind == "individual":
            return Response(clients.individual_detail(get_object_or_404(clients.individuals_qs(), pk=pk)))
        if kind == "university":
            return Response(clients.university_detail(get_object_or_404(Institution, pk=pk)))
        raise ValidationError({"kind": "Use individual or university."})
