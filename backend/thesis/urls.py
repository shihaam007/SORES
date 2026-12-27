from django.urls import path

from . import admin_views, views

urlpatterns = [
    path("thesis/access", views.AccessView.as_view(), name="thesis-access"),
    path("thesis/checkout", views.CheckoutView.as_view(), name="thesis-checkout"),
    path("thesis/checkout/pay", views.CheckoutPayView.as_view(), name="thesis-checkout-pay"),
    path("thesis/checkout/status/<uuid:payment_id>", views.CheckoutStatusView.as_view(), name="thesis-checkout-status"),
    path("thesis/checkout/payments/<str:reference>", views.CheckoutReferenceView.as_view(), name="thesis-checkout-ref"),
    path("admin/thesis/access", admin_views.AdminAccessListView.as_view(), name="admin-thesis-access"),
    path("admin/thesis/access/<uuid:user_id>", admin_views.AdminAccessUserView.as_view(), name="admin-thesis-user"),
    path("admin/thesis/access/<uuid:user_id>/revoke", admin_views.AdminAccessRevokeView.as_view(),
         name="admin-thesis-revoke"),
]
