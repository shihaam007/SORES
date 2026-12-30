from django.urls import path

from .views import (
    AdminAnalyticsUsersView,
    AdminAnalyticsView,
    AdminInstitutionsReportView,
    AdminSettingsView,
    AdminUsageReportView,
    InstitutionUsageReportView,
    PublicSettingsView,
    TrackVisitView,
)

urlpatterns = [
    path("public/settings", PublicSettingsView.as_view(), name="public-settings"),
    path("admin/settings", AdminSettingsView.as_view(), name="admin-settings"),
    path("admin/reports/usage", AdminUsageReportView.as_view(), name="admin-report-usage"),
    path("admin/reports/institutions", AdminInstitutionsReportView.as_view(), name="admin-report-institutions"),
    path("track/visit", TrackVisitView.as_view(), name="track-visit"),
    path("admin/analytics", AdminAnalyticsView.as_view(), name="admin-analytics"),
    path("admin/analytics/users", AdminAnalyticsUsersView.as_view(), name="admin-analytics-users"),
    path("institution/reports/usage", InstitutionUsageReportView.as_view(), name="institution-report-usage"),
]
