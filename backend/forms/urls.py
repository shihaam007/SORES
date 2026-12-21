from django.urls import path, re_path

from . import public_views as public
from . import views

urlpatterns = [
    path("forms", views.FormListCreateView.as_view(), name="form-list"),
    path("forms/<uuid:pk>", views.FormDetailView.as_view(), name="form-detail"),
    path("forms/<uuid:pk>/content", views.FormContentView.as_view(), name="form-content"),
    path("forms/<uuid:pk>/link", views.FormLinkView.as_view(), name="form-link"),
    re_path(r"^forms/(?P<pk>[0-9a-f-]{36})/theme/(?P<kind>banner|logo)$", views.FormThemeImageView.as_view(), name="form-theme-image"),
    path("forms/<uuid:pk>/collaborators", views.CollaboratorListView.as_view(), name="form-collaborators"),
    path("forms/<uuid:pk>/collaborators/<uuid:cid>", views.CollaboratorDetailView.as_view(), name="form-collaborator"),
    path("forms/<uuid:pk>/summary", views.SummaryView.as_view(), name="form-summary"),
    path("forms/<uuid:pk>/responses", views.ResponseListView.as_view(), name="form-responses"),
    path("forms/<uuid:pk>/responses/<uuid:rid>", views.ResponseDetailView.as_view(), name="form-response"),
    path("forms/<uuid:pk>/responses/<uuid:rid>/files/<uuid:aid>", views.ResponseFileView.as_view(), name="form-response-file"),
    path("forms/<uuid:pk>/export.csv", views.ExportView.as_view(), name="form-export"),
    # Public (no account needed)
    path("public/forms/<str:slug>", public.PublicFormView.as_view(), name="public-form"),
    path("public/forms/<str:slug>/responses", public.PublicSubmitView.as_view(), name="public-form-submit"),
    path("public/forms/<str:slug>/responses/<str:token>", public.PublicEditView.as_view(), name="public-form-edit"),
    re_path(r"^public/forms/(?P<slug>[A-Za-z0-9_-]+)/(?P<kind>banner|logo)$", public.PublicThemeImageView.as_view(), name="public-form-image"),
]
