from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import AdminInstitutionViewSet, PublicInstitutionRegisterView

router = SimpleRouter(trailing_slash=False)
router.register("admin/institutions", AdminInstitutionViewSet, basename="admin-institutions")

urlpatterns = [
    path("public/institutions/register", PublicInstitutionRegisterView.as_view(), name="institution-register"),
    path("", include(router.urls)),
]
