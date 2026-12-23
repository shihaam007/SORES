"""
A student or lecturer joining their university (their own account; see institutions/affiliation.py).

GET  affiliation            {affiliation, kind}
POST affiliation/code       {email}        -> a code is emailed (the university must be registered and approved)
POST affiliation/confirm    {email, code}  -> join request (pending until the university admin approves)
POST affiliation/withdraw                  -> cancel a pending request
"""

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from . import affiliation


class EmailSerializer(serializers.Serializer):
    email = serializers.CharField(max_length=254)


class ConfirmSerializer(EmailSerializer):
    code = serializers.CharField(max_length=12)


def _payload(user):
    return {"affiliation": affiliation.out(affiliation.current(user)), "kind": user.signup_type}


class AffiliationView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(_payload(request.user))


class AffiliationCodeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "email_code"

    @extend_schema(request=EmailSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = EmailSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        inst = affiliation.ask_code(request.user, body.validated_data["email"], request=request)
        return Response({"sent": True, "institution": {"id": str(inst.id), "name": inst.name}})


class AffiliationConfirmView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "email_code"

    @extend_schema(request=ConfirmSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        body = ConfirmSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        affiliation.confirm(request.user, body.validated_data["email"], body.validated_data["code"], request=request)
        return Response(_payload(request.user), status=status.HTTP_201_CREATED)


class AffiliationWithdrawView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        affiliation.leave_pending(request.user, request=request)
        return Response(_payload(request.user))
