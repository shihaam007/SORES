from django.urls import path

from .views import (
    AdminInstitutionsReportView,
    AdminSettingsView,
    AdminUsageReportView,
    InstitutionUsageReportView,
    PublicSettingsView,
)

urlpatterns = [
    path("public/settings", PublicSettingsView.as_view(), name="public-settings"),
    path("admin/settings", AdminSettingsView.as_view(), name="admin-settings"),
    path("admin/reports/usage", AdminUsageReportView.as_view(), name="admin-report-usage"),
    path("admin/reports/institutions", AdminInstitutionsReportView.as_view(), name="admin-report-institutions"),
    path("institution/reports/usage", InstitutionUsageReportView.as_view(), name="institution-report-usage"),
]
