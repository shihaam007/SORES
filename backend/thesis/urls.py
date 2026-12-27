from django.urls import path

from . import admin_views, views

urlpatterns = [
    path("thesis/access", views.AccessView.as_view(), name="thesis-access"),
    path("thesis/checkout", views.CheckoutView.as_view(), name="thesis-checkout"),
    path("thesis/checkout/pay", views.CheckoutPayView.as_view(), name="thesis-checkout-pay"),
    path("thesis/checkout/status/<uuid:payment_id>", views.CheckoutStatusView.as_view(), name="thesis-checkout-status"),
    path("thesis/checkout/payments/<str:reference>", views.CheckoutReferenceView.as_view(), name="thesis-checkout-ref"),
    path("thesis/theses", views.ThesisListView.as_view(), name="thesis-list"),
    path("thesis/theses/<uuid:pk>", views.ThesisDetailView.as_view(), name="thesis-detail"),
    path("thesis/theses/<uuid:pk>/guideline", views.GuidelineView.as_view(), name="thesis-guideline"),
    path("thesis/theses/<uuid:pk>/decisions", views.DecisionListView.as_view(), name="thesis-decisions"),
    path("thesis/theses/<uuid:pk>/decisions/<uuid:did>", views.DecisionDetailView.as_view(), name="thesis-decision"),
    path("thesis/theses/<uuid:pk>/chapters/<int:n>", views.ChapterView.as_view(), name="thesis-chapter"),
    path("thesis/theses/<uuid:pk>/chapters/<int:n>/generate", views.ChapterGenerateView.as_view(),
         name="thesis-chapter-generate"),
    path("thesis/theses/<uuid:pk>/chapters/<int:n>/sections/<slug:key>/regenerate",
         views.SectionRegenerateView.as_view(), name="thesis-section-regenerate"),
    path("thesis/theses/<uuid:pk>/chapters/<int:n>/approve", views.ChapterApproveView.as_view(),
         name="thesis-chapter-approve"),
    path("thesis/theses/<uuid:pk>/research", views.ResearchView.as_view(), name="thesis-research"),
    path("thesis/theses/<uuid:pk>/papers", views.PaperListView.as_view(), name="thesis-papers"),
    path("thesis/theses/<uuid:pk>/papers/<uuid:pid>", views.PaperDetailView.as_view(), name="thesis-paper"),
    path("thesis/jobs/<uuid:job_id>", views.JobView.as_view(), name="thesis-job"),
    path("admin/thesis/access", admin_views.AdminAccessListView.as_view(), name="admin-thesis-access"),
    path("admin/thesis/access/<uuid:user_id>", admin_views.AdminAccessUserView.as_view(), name="admin-thesis-user"),
    path("admin/thesis/access/<uuid:user_id>/revoke", admin_views.AdminAccessRevokeView.as_view(),
         name="admin-thesis-revoke"),
]
