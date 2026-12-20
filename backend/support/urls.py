from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import AdminTicketViewSet, MyTicketViewSet, SupportSummaryView

router = SimpleRouter(trailing_slash=False)
router.register("support/tickets", MyTicketViewSet, basename="support-tickets")
router.register("admin/support/tickets", AdminTicketViewSet, basename="admin-support-tickets")

urlpatterns = [
    path("admin/support/summary", SupportSummaryView.as_view(), name="admin-support-summary"),
    path("", include(router.urls)),
]
