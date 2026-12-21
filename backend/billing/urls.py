from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import (
    AdminClientDetailView,
    AdminClientsView,
    AdminPaymentViewSet,
    AdminPlanViewSet,
    AdminSubscriptionViewSet,
    BillingSummaryView,
    MyPlansView,
    MySubscriptionView,
    PublicPlansView,
)

router = SimpleRouter(trailing_slash=False)
router.register("admin/plans", AdminPlanViewSet, basename="admin-plans")
router.register("admin/subscriptions", AdminSubscriptionViewSet, basename="admin-subscriptions")
router.register("admin/payments", AdminPaymentViewSet, basename="admin-payments")

urlpatterns = [
    path("public/plans", PublicPlansView.as_view(), name="public-plans"),
    path("billing/plans", MyPlansView.as_view(), name="billing-plans"),
    path("billing/me", MySubscriptionView.as_view(), name="billing-me"),
    path("admin/clients", AdminClientsView.as_view(), name="admin-clients"),
    path("admin/clients/<str:kind>/<uuid:pk>", AdminClientDetailView.as_view(), name="admin-client-detail"),
    path("admin/billing/summary", BillingSummaryView.as_view(), name="admin-billing-summary"),
    path("", include(router.urls)),
]
