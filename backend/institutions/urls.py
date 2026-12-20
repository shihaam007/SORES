from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .scoped_views import InstitutionMemberViewSet, MyInstitutionView
from .views import AdminInstitutionViewSet, PublicInstitutionRegisterView

router = SimpleRouter(trailing_slash=False)
router.register("admin/institutions", AdminInstitutionViewSet, basename="admin-institutions")
router.register("institution/members", InstitutionMemberViewSet, basename="institution-members")

urlpatterns = [
    path("institution", MyInstitutionView.as_view(), name="my-institution"),
    path("public/institutions/register", PublicInstitutionRegisterView.as_view(), name="institution-register"),
    path("", include(router.urls)),
]
