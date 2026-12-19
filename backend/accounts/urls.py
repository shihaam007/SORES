from django.urls import path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .admin_views import AdminStatsView, AdminUserListView
from .views import MeView, RegisterView

urlpatterns = [
    path("auth/register", RegisterView.as_view(), name="auth-register"),
    path("auth/login", TokenObtainPairView.as_view(), name="auth-login"),
    path("auth/refresh", TokenRefreshView.as_view(), name="auth-refresh"),
    path("me", MeView.as_view(), name="me"),
    path("admin/stats", AdminStatsView.as_view(), name="admin-stats"),
    path("admin/users", AdminUserListView.as_view(), name="admin-users"),
]
