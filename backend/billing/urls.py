from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .checkout_views import (
    AdminPaymentMethodsView,
    AdminVerificationReviewView,
    AdminVerificationsView,
    MyVerificationView,
    CheckoutCancelView,
    CheckoutPayView,
    CheckoutStartView,
    CheckoutView,
    GatewayReturnView,
    PaymentStatusView,
    WaafiPayWebhookView,
)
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
    path("billing/checkout", CheckoutView.as_view(), name="checkout"),
    path("billing/checkout/start", CheckoutStartView.as_view(), name="checkout-start"),
    path("billing/checkout/pay", CheckoutPayView.as_view(), name="checkout-pay"),
    path("billing/checkout/cancel", CheckoutCancelView.as_view(), name="checkout-cancel"),
    path("billing/payments/<str:reference>", PaymentStatusView.as_view(), name="payment-status"),
    path("billing/return/<str:gateway>/<str:reference>", GatewayReturnView.as_view(), name="gateway-return"),
    path("billing/webhooks/waafipay", WaafiPayWebhookView.as_view(), name="waafipay-webhook"),
    path("billing/verification", MyVerificationView.as_view(), name="my-verification"),
    path("admin/verifications", AdminVerificationsView.as_view(), name="admin-verifications"),
    path("admin/verifications/<uuid:pk>/<str:decision>", AdminVerificationReviewView.as_view(),
         name="admin-verification-review"),
    path("admin/billing/payment-methods", AdminPaymentMethodsView.as_view(), name="admin-payment-methods"),
    path("admin/clients", AdminClientsView.as_view(), name="admin-clients"),
    path("admin/clients/<str:kind>/<uuid:pk>", AdminClientDetailView.as_view(), name="admin-client-detail"),
    path("admin/billing/summary", BillingSummaryView.as_view(), name="admin-billing-summary"),
    path("", include(router.urls)),
]
