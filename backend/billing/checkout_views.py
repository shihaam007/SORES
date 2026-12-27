"""
Checkout endpoints (billing/checkout.py):

GET  billing/checkout                     the plan waiting for payment, total, methods, latest attempt
POST billing/checkout/start               {plan: free|plus|pro|scale, billing_period, seats?}
POST billing/checkout/pay                 {method, phone?, reference?, seats?} -> {status, redirect_url?, payment}
POST billing/checkout/cancel              close open payment attempts (the plan stays unpaid)
GET  billing/payments/<reference>         my payment's status (asks the gateway while it is open)
GET|POST billing/return/<gateway>/<ref>   the gateway sends the browser back here; we check, then redirect
POST billing/webhooks/waafipay            signed notifications from WaafiPay (HMAC-SHA256)
GET|PUT admin/billing/payment-methods     Super Admin: switch methods on / off, see gateway status
"""

from urllib.parse import urlencode

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsSuperAdmin

from accounts.pagination import AdminPagination

from . import catalog, checkout, gateways, verification
from .models import AcademicVerification, Payment, PaymentEvent


class StartSerializer(serializers.Serializer):
    plan = serializers.CharField(max_length=20)
    billing_period = serializers.ChoiceField(choices=["month", "year"], default="year")
    seats = serializers.IntegerField(min_value=1, max_value=checkout.MAX_SEATS, default=1)
    # academic (needs academic verification) or standard; default: the person's current account type.
    pricing = serializers.ChoiceField(choices=list(checkout.PRICING), required=False)


class PaySerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=list(checkout.METHODS))
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    seats = serializers.IntegerField(min_value=1, max_value=checkout.MAX_SEATS, required=False)


class CheckoutView(APIView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        data = checkout.summary(request.user)
        if data is None:
            return Response({"detail": "There is no plan waiting for payment.", "code": "nothing_to_pay"}, status=404)
        if data["latest_payment"] and data["latest_payment"]["status"] == Payment.Status.PENDING:
            p = Payment.objects.get(pk=data["latest_payment"]["id"])
            data["latest_payment"] = checkout.payment_out(checkout.refresh(p))
        return Response(data)


class CheckoutStartView(APIView):
    @extend_schema(request=StartSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = StartSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        d = body.validated_data
        key = catalog.FREE_SLUG if d["plan"] == "free" else d["plan"]
        sub = checkout.choose(request.user, key, d["billing_period"], seats=d["seats"], pricing=d.get("pricing"),
                              request=request)
        if sub.status == sub.Status.ACTIVE:
            nxt = "/dashboard"
        elif verification.required_for(sub) and verification.status_of(request.user) not in ("pending", "verified"):
            nxt = "/checkout/verify"
        else:
            nxt = "/checkout"
        return Response({"status": sub.status, "next": nxt}, status=status.HTTP_201_CREATED)


class CheckoutPayView(APIView):
    @extend_schema(request=PaySerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = PaySerializer(data=request.data)
        body.is_valid(raise_exception=True)
        d = body.validated_data
        out = checkout.pay(request.user, d["method"], phone=d["phone"], reference=d["reference"],
                           seats=d.get("seats"), request=request)
        return Response(out)


class CheckoutCancelView(APIView):
    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        checkout.cancel(request.user, request=request)
        return Response({"detail": "Payment cancelled. Your plan stays unpaid until you pay or choose another plan."})


class PaymentStatusView(APIView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, reference):
        p = get_object_or_404(Payment.objects.select_related("subscription"), merchant_reference=reference,
                              subscription__user=request.user)
        p = checkout.refresh(p)
        p.subscription.refresh_from_db(fields=["status"])
        return Response({"payment": checkout.payment_out(p), "subscription_status": p.subscription.status})


class GatewayReturnView(APIView):
    """
    The payment page sends the browser here. Nothing it carries is trusted: the server asks the gateway
    for the transaction's status, records it, and sends the person to the web app's result page.
    """

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def _handle(self, request, gateway, reference):
        payment = Payment.objects.filter(gateway=gateway, merchant_reference=reference).first()
        if payment is not None:
            checkout.refresh(payment, force=True)
        outcome = "failure" if request.query_params.get("outcome") == "failure" else "success"
        query = urlencode({"ref": reference, "returned": outcome})
        # One-time products have their own result page (thesis/checkout.py); plans keep /checkout/result.
        page = "thesis/checkout" if payment is not None and payment.product == Payment.Product.THESIS_AGENT \
            else "checkout/result"
        return HttpResponseRedirect(f"{settings.FRONTEND_URL}/{page}?{query}")

    @extend_schema(exclude=True)
    def get(self, request, gateway, reference):
        return self._handle(request, gateway, reference)

    @extend_schema(exclude=True)
    def post(self, request, gateway, reference):
        return self._handle(request, gateway, reference)


class WaafiPayWebhookView(APIView):
    """WaafiPay notifications. Answers 200 fast; each event id is processed once."""

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(exclude=True)
    def post(self, request):
        raw = request.body
        headers = request.headers
        if not headers.get("X-Webhook-Signature"):
            # The registration ping is unsigned and changes nothing.
            if b'"webhook.test"' in raw:
                return Response({"ok": True})
            return Response({"detail": "Missing signature."}, status=status.HTTP_401_UNAUTHORIZED)
        gw = gateways.waafipay()
        body = gw.verify_webhook(headers, raw)
        if body is None:
            return Response({"detail": "Invalid signature."}, status=status.HTTP_401_UNAUTHORIZED)

        event_id = headers.get("X-Webhook-Event-Id", "")[:100]
        reference, result = gateways.webhook_result(body)
        payment = Payment.objects.filter(gateway=gw.name, merchant_reference=reference).first() if reference else None
        try:
            with transaction.atomic():
                event = PaymentEvent.objects.create(
                    gateway=gw.name, event_id=event_id, event=str(body.get("event") or "")[:40],
                    payment=payment, payload=body,
                )
        except IntegrityError:
            return Response({"ok": True, "duplicate": True})  # a retry of an event we already handled

        if payment is None:
            event.outcome = "unknown_reference"
        elif body.get("event") == "refund":
            event.outcome = "refund_noted"
        else:
            payment = checkout.apply_result(payment.pk, result, source="webhook")
            event.outcome = payment.status
        event.save(update_fields=["outcome"])
        return Response({"ok": True})


class PaymentMethodsSerializer(serializers.Serializer):
    disabled = serializers.ListField(child=serializers.ChoiceField(choices=list(checkout.METHODS)), allow_empty=True)


class AdminPaymentMethodsView(APIView):
    permission_classes = [IsSuperAdmin]

    def _out(self):
        gw = gateways.waafipay()
        return {
            "methods": checkout.method_states(gw),
            "gateway": {
                "name": gw.name, "configured": gw.configured, "cards": gw.cards_enabled,
                "environment": "production" if gw.conf.get("ENV") == "production" else "sandbox",
                "webhooks": bool(gw.conf.get("WEBHOOK_SECRET")),
                "webhook_url": f"{settings.PUBLIC_API_URL}/billing/webhooks/waafipay",
            },
        }

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(self._out())

    @extend_schema(request=PaymentMethodsSerializer, responses=OpenApiTypes.OBJECT)
    def put(self, request):
        body = PaymentMethodsSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        checkout.set_disabled_methods(body.validated_data["disabled"], actor=request.user, request=request)
        return Response(self._out())


# ---------------------------------------------------------------- academic verification
class VerificationSerializer(serializers.Serializer):
    institutional_email = serializers.EmailField(max_length=254)
    institution_name = serializers.CharField(max_length=200)


class MyVerificationView(APIView):
    """GET billing/verification — my request · POST {institutional_email, institution_name} — ask (pending)."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({"verification": verification.out(verification.get(request.user))})

    @extend_schema(request=VerificationSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = VerificationSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        v = verification.submit(request.user, request=request, **body.validated_data)
        return Response({"verification": verification.out(v)}, status=status.HTTP_201_CREATED)


class ReviewSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class AdminVerificationsView(APIView):
    """GET admin/verifications?status=pending — Super Admin review queue."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        qs = AcademicVerification.objects.select_related("user", "domain_match", "reviewed_by")
        st = request.query_params.get("status", "")
        if st in AcademicVerification.Status.values:
            qs = qs.filter(status=st)
        page = AdminPagination()
        rows = page.paginate_queryset(qs, request, view=self)
        return page.get_paginated_response([
            {
                **verification.out(v),
                "user": {"id": str(v.user_id), "email": v.user.email, "full_name": v.user.full_name},
                "domain_match": v.domain_match.name if v.domain_match else None,
                "reviewed_by": v.reviewed_by.full_name if v.reviewed_by else None,
            }
            for v in rows
        ])


class AdminVerificationReviewView(APIView):
    """POST admin/verifications/{id}/verify · .../reject {reason}"""

    permission_classes = [IsSuperAdmin]

    @extend_schema(request=ReviewSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, pk, decision):
        v = get_object_or_404(AcademicVerification, pk=pk)
        body = ReviewSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        v = verification.review(v, verified=decision == "verify", actor=request.user,
                                note=body.validated_data["reason"], request=request)
        return Response({"verification": verification.out(v)})
