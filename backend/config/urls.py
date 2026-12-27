from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("accounts.urls")),
    path("api/v1/", include("institutions.urls")),
    path("api/v1/", include("billing.urls")),
    path("api/v1/", include("core.urls")),
    path("api/v1/", include("notifications.urls")),
    path("api/v1/", include("research.urls")),
    path("api/v1/", include("support.urls")),
    path("api/v1/", include("repositories.urls")),
    path("api/v1/", include("assistant.urls")),
    path("api/v1/", include("forms.urls")),
    path("api/v1/", include("thesis.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
