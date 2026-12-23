from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .scoped_views import InstitutionMemberViewSet, MyInstitutionView
from .billing_views import InstitutionBillingView
from .views import AdminInstitutionViewSet, PublicInstitutionPlansView, PublicInstitutionRegisterView

router = SimpleRouter(trailing_slash=False)
router.register("admin/institutions", AdminInstitutionViewSet, basename="admin-institutions")
router.register("institution/members", InstitutionMemberViewSet, basename="institution-members")

from .workspaces import WorkspaceView

urlpatterns = [
    path("workspaces", WorkspaceView.as_view()),
    path("institution", MyInstitutionView.as_view(), name="my-institution"),
    path("institution/billing", InstitutionBillingView.as_view(), name="institution-billing"),
    path("public/institutions/plans", PublicInstitutionPlansView.as_view(), name="institution-plans"),
    path("public/institutions/register", PublicInstitutionRegisterView.as_view(), name="institution-register"),
    path("", include(router.urls)),
]
