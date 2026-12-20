from django.urls import include, path
from rest_framework.routers import SimpleRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .admin_views import AdminActivityListView, AdminOverviewView, AdminStatsView, AdminUserViewSet
from .views import MeView, RegisterView

router = SimpleRouter(trailing_slash=False)
router.register("admin/users", AdminUserViewSet, basename="admin-users")

urlpatterns = [
    path("auth/register", RegisterView.as_view(), name="auth-register"),
    path("auth/login", TokenObtainPairView.as_view(), name="auth-login"),
    path("auth/refresh", TokenRefreshView.as_view(), name="auth-refresh"),
    path("me", MeView.as_view(), name="me"),
    path("admin/stats", AdminStatsView.as_view(), name="admin-stats"),
    path("admin/overview", AdminOverviewView.as_view(), name="admin-overview"),
    path("admin/activities", AdminActivityListView.as_view(), name="admin-activities"),
    path("", include(router.urls)),
]
