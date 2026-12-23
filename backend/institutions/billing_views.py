"""Maamulaha jaamacadda: subscription-ka iyo lacag-bixinta — GET/POST /api/v1/institution/billing."""

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.rbac import billing_membership
from billing import services, university
from core.registry import get_setting

from .serializers import InstitutionPaymentSerializer


def billing_payload(inst):
    sub = university.current_for(inst)
    return {
        "institution": {
            "kind": inst.kind, "id": str(inst.id), "name": inst.name, "status": inst.status,
            "rejection_reason": inst.rejection_reason, "suspension_reason": inst.suspension_reason,
        },
        "subscription": university.subscription_payload(sub),
        "plans": [university.plan_payload(p) for p in university.institution_plans(inst.kind)],
        "payment_methods": [{"value": p.value, "label": p.label} for p in services.SELF_SERVICE_PROVIDERS],
        "payment_instructions": get_setting("payment_instructions"),
        "trial_days": university.TRIAL_DAYS,
    }


class InstitutionBillingView(APIView):
    """
    GET  institution/billing — xaaladda jaamacadda, subscription-ka, lacagaha, qorshayaasha.
    POST institution/billing {billing_period, provider, reference, plan?} — soo gudbi lacag (pending verification).
    Waa u furan yahay maamulaha jaamacadda xitaa marka Pro xiran yahay (si uu u bixiyo).
    """

    permission_classes = [permissions.IsAuthenticated]

    def _institution(self, request):
        m = billing_membership(request.user)
        if m is None:
            raise PermissionDenied("You are not the admin of a university.")
        return m.institution

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        inst = self._institution(request)
        university.sync_expired()
        return Response(billing_payload(inst))

    @extend_schema(request=InstitutionPaymentSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        inst = self._institution(request)
        if inst.status in ("rejected", "suspended"):
            raise PermissionDenied(f"This university is {inst.status}. Contact the SORES team.")
        sub = university.current_for(inst)
        if inst.status == "pending" and university.signed_up_in_app(inst) and (sub is None or sub.status != "trial"):
            # Sign-up order: SORES reviews the institution first, then it pays (if its plan is paid).
            raise PermissionDenied("Your registration is being reviewed. You can pay once it is approved.")
        body = InstitutionPaymentSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        university.sync_expired()
        v = body.validated_data
        university.submit_payment(inst, actor=request.user, billing_period=v["billing_period"], provider=v["provider"],
                                  reference=v["reference"], plan=v.get("plan"), request=request)
        return Response(billing_payload(inst), status=status.HTTP_201_CREATED)
