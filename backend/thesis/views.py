"""
AI Thesis Agent API for students (specs/002-ai-thesis-agent/contracts/api.md).

GET  thesis/access                       has_access, read_only, source, price (drives the sidebar lock)
GET  thesis/checkout                     price, methods, latest attempt
POST thesis/checkout/pay                 {method, phone?, reference?} -> redirect / awaiting_confirmation
GET  thesis/checkout/status/<uuid>       my payment and my access (asks the gateway while open)
GET  thesis/checkout/payments/<ref>      same, by our reference (the gateway's return page)

Everything that touches a thesis uses access.HasThesisAccess (added with the workspace, US2).
"""

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from billing import checkout as billing_checkout

from . import access, checkout


class AccessView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(access.state(request.user))


class PaySerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=list(billing_checkout.METHODS))
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")


class CheckoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(checkout.summary(request.user))


class CheckoutPayView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=PaySerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        data = PaySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        return Response(checkout.pay(request.user, v["method"], phone=v["phone"], reference=v["reference"],
                                     request=request))


class CheckoutStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, payment_id):
        return Response(checkout.status_of(request.user, payment_id))


class CheckoutReferenceView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, reference):
        return Response(checkout.status_by_reference(request.user, reference))
