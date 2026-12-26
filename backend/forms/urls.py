from django.urls import path, re_path

from . import admin_views as admin
from . import public_views as public
from . import views

urlpatterns = [
    path("forms", views.FormListCreateView.as_view(), name="form-list"),
    path("forms/<uuid:pk>", views.FormDetailView.as_view(), name="form-detail"),
    path("forms/<uuid:pk>/content", views.FormContentView.as_view(), name="form-content"),
    path("forms/<uuid:pk>/link", views.FormLinkView.as_view(), name="form-link"),
    path("forms/<uuid:pk>/theme/banner/generate", views.FormBannerGenerateView.as_view(), name="form-banner-generate"),
    re_path(r"^forms/(?P<pk>[0-9a-f-]{36})/theme/(?P<kind>banner|logo)$", views.FormThemeImageView.as_view(), name="form-theme-image"),
    path("forms/<uuid:pk>/collaborators", views.CollaboratorListView.as_view(), name="form-collaborators"),
    path("forms/<uuid:pk>/collaborators/<uuid:cid>", views.CollaboratorDetailView.as_view(), name="form-collaborator"),
    path("forms/<uuid:pk>/summary", views.SummaryView.as_view(), name="form-summary"),
    path("forms/<uuid:pk>/responses", views.ResponseListView.as_view(), name="form-responses"),
    path("forms/<uuid:pk>/responses/<uuid:rid>", views.ResponseDetailView.as_view(), name="form-response"),
    path("forms/<uuid:pk>/responses/<uuid:rid>/files/<uuid:aid>", views.ResponseFileView.as_view(), name="form-response-file"),
    path("forms/<uuid:pk>/export.csv", views.ExportView.as_view(), name="form-export"),
    path("forms/<uuid:pk>/export.xlsx", views.ExportXlsxView.as_view(), name="form-export-xlsx"),
    path("forms/<uuid:pk>/import", views.FormImportView.as_view(), name="form-import"),
    re_path(r"^forms/(?P<pk>[0-9a-f-]{36})/export\.spss\.(?P<kind>csv|codebook)$", views.ExportSpssView.as_view(), name="form-export-spss"),
    # Super Admin: every form on SORES
    path("admin/forms", admin.AdminFormListView.as_view(), name="admin-forms"),
    path("admin/forms/<uuid:pk>", admin.AdminFormDetailView.as_view(), name="admin-form"),
    path("admin/forms/<uuid:pk>/close", admin.AdminFormCloseView.as_view(), name="admin-form-close"),
    path("admin/forms/<uuid:pk>/reopen", admin.AdminFormReopenView.as_view(), name="admin-form-reopen"),
    path("admin/forms/<uuid:pk>/release-held", admin.AdminFormReleaseHeldView.as_view(), name="admin-form-release"),
    path("admin/forms/<uuid:pk>/export.csv", admin.AdminFormExportView.as_view(), name="admin-form-export"),
    # Public (no account needed)
    path("public/forms/<str:slug>", public.PublicFormView.as_view(), name="public-form"),
    path("public/forms/<str:slug>/view", public.PublicViewCountView.as_view(), name="public-form-view"),
    path("public/forms/<str:slug>/responses", public.PublicSubmitView.as_view(), name="public-form-submit"),
    path("public/forms/<str:slug>/responses/<str:token>", public.PublicEditView.as_view(), name="public-form-edit"),
    re_path(r"^public/forms/(?P<slug>[A-Za-z0-9_-]+)/(?P<kind>banner|logo)$", public.PublicThemeImageView.as_view(), name="public-form-image"),
]
