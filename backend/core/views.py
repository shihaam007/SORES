"""
System Settings iyo Reports.

GET   public/settings                  dejinta dadweynaha (maintenance, allow_registration, ...) — login la'aan
GET   admin/settings                   dhammaan (qiimaha + nooca + xadka)          [settings.manage]
PATCH admin/settings                   {key: value, ...} — la hubiyo, audit diff  [settings.manage]
GET   admin/reports/usage              ?from&to  platform-ka oo dhan              [reports.platform]
GET   admin/reports/institutions       ?from&to  saf jaamacad kasta               [reports.platform]
GET   institution/reports/usage        ?from&to  jaamacadda admin-ka oo keliya    [reports.institution]
POST  track/visit                      {service} — account opened a service page  [signed in]
GET   admin/analytics                  ?range=7|30|all  website analytics         [super admin]
GET   admin/analytics/users            ?service&range  people behind a Users number [super admin]
"""

from django.db import transaction
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import log_action
from accounts.permissions import IsSuperAdmin
from accounts.rbac import HasPerm, IsInstitutionAdminWithInstitution, P

from . import registry
from .analytics import RANGES, SERVICES, analytics, record, service_users
from .models import ServiceActivity, SystemSetting
from .reports import institutions_report, parse_range, usage_report

RANGE_PARAMS = [OpenApiParameter("from", str, description="YYYY-MM-DD"), OpenApiParameter("to", str, description="YYYY-MM-DD")]


class PublicSettingsView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(registry.public_settings())


def describe_settings():
    values = registry.all_settings()
    return [
        {
            "key": key, "value": values[key], "default": spec.default, "type": spec.type.__name__,
            "group": spec.group, "public": spec.public, "min": spec.min, "max": spec.max,
            "choices": list(spec.choices) or None,
        }
        for key, spec in registry.SETTINGS.items()
    ]


def integrations():
    """Whether the server has what each integration needs (its secrets stay on the server, never sent)."""
    from notifications.whatsapp import configured

    return {"whatsapp": configured()}


class AdminSettingsView(APIView):
    permission_classes = [HasPerm.of(P.SETTINGS_MANAGE)]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({"settings": describe_settings(), "integrations": integrations()})

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def patch(self, request):
        if not isinstance(request.data, dict) or not request.data:
            raise ValidationError({"detail": "Send an object of {key: value}."})
        errors, cleaned = {}, {}
        for key, value in request.data.items():
            spec = registry.SETTINGS.get(key)
            if spec is None:
                errors[key] = ["Unknown setting."]
                continue
            try:
                cleaned[key] = spec.clean(value)
            except ValueError as e:
                errors[key] = [str(e)]
        if errors:
            raise ValidationError(errors)

        current = registry.all_settings()
        changes = {k: [current[k], v] for k, v in cleaned.items() if current[k] != v}
        if changes:
            with transaction.atomic():
                for key, (_, new) in changes.items():
                    SystemSetting.objects.update_or_create(key=key, defaults={"value": new, "updated_by": request.user})
                log_action(request.user, "settings.updated", None, request=request, changes=changes)
            registry.clear_cache()
        return Response({"settings": describe_settings(), "integrations": integrations(), "changed": sorted(changes)})


class AdminUsageReportView(APIView):
    permission_classes = [HasPerm.of(P.REPORTS_PLATFORM)]

    @extend_schema(parameters=RANGE_PARAMS, responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(usage_report(*parse_range(request.query_params)))


class AdminInstitutionsReportView(APIView):
    permission_classes = [HasPerm.of(P.REPORTS_PLATFORM)]

    @extend_schema(parameters=RANGE_PARAMS, responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(institutions_report(*parse_range(request.query_params)))


class InstitutionUsageReportView(APIView):
    permission_classes = [IsInstitutionAdminWithInstitution, HasPerm.of(P.REPORTS_INSTITUTION)]

    @extend_schema(parameters=RANGE_PARAMS, responses=OpenApiTypes.OBJECT)
    def get(self, request):
        # institution_id waxaa dejiyay permission-ka (jaamacadda admin-ka) — ma aha query param.
        return Response(usage_report(*parse_range(request.query_params), institution_id=self.institution_id))


class TrackVisitView(APIView):
    """The app calls this (fire and forget) when a signed-in account opens a service page. Stores only
    account + service + day; always answers 204 for a known service so a page never waits on it."""

    @extend_schema(request=OpenApiTypes.OBJECT, responses={204: None})
    def post(self, request):
        service = request.data.get("service") if isinstance(request.data, dict) else None
        if service not in SERVICES:
            raise ValidationError({"service": "Unknown service."})
        record(request.user, service, ServiceActivity.Kind.VISIT)
        return Response(status=204)


class AdminAnalyticsView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(parameters=[OpenApiParameter("range", str, enum=list(RANGES))], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        key = request.query_params.get("range", "30")
        if key not in RANGES:
            raise ValidationError({"range": "Use 7, 30 or all."})
        return Response(analytics(key))


class AdminAnalyticsUsersView(APIView):
    """The people counted in one service's Users number, for the same range."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(
        parameters=[OpenApiParameter("service", str, enum=list(SERVICES)), OpenApiParameter("range", str, enum=list(RANGES))],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        service = request.query_params.get("service")
        key = request.query_params.get("range", "30")
        if service not in SERVICES:
            raise ValidationError({"service": "Unknown service."})
        if key not in RANGES:
            raise ValidationError({"range": "Use 7, 30 or all."})
        return Response(service_users(service, key))
