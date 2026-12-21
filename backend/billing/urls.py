from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import (
    AdminPaymentViewSet,
    AdminPlanViewSet,
    AdminSubscriptionViewSet,
    BillingSummaryView,
    MyPlansView,
    MySubscriptionView,
)

router = SimpleRouter(trailing_slash=False)
router.register("admin/plans", AdminPlanViewSet, basename="admin-plans")
router.register("admin/subscriptions", AdminSubscriptionViewSet, basename="admin-subscriptions")
router.register("admin/payments", AdminPaymentViewSet, basename="admin-payments")

urlpatterns = [
    path("billing/plans", MyPlansView.as_view(), name="billing-plans"),
    path("billing/me", MySubscriptionView.as_view(), name="billing-me"),
    path("admin/billing/summary", BillingSummaryView.as_view(), name="admin-billing-summary"),
    path("", include(router.urls)),
]
