from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .admin_views import AdminActivityListView, AdminOverviewView, AdminStatsView, AdminUserViewSet
from .onboarding import AvatarView, OnboardingCompleteView
from .security_views import AdminSessionViewSet, LoginAttemptListView, SecuritySummaryView, UnlockView
from .views import GoogleLoginView, LoginResendView, LoginVerifyView, LoginView, LogoutView, MeView, MySessionViewSet, RefreshView, RegisterView

router = SimpleRouter(trailing_slash=False)
router.register("admin/users", AdminUserViewSet, basename="admin-users")
router.register("admin/security/sessions", AdminSessionViewSet, basename="admin-sessions")
router.register("me/sessions", MySessionViewSet, basename="my-sessions")

urlpatterns = [
    path("auth/register", RegisterView.as_view(), name="auth-register"),
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("auth/login/verify", LoginVerifyView.as_view(), name="auth-login-verify"),
    path("auth/login/resend", LoginResendView.as_view(), name="auth-login-resend"),
    path("auth/google", GoogleLoginView.as_view(), name="auth-google"),
    path("auth/refresh", RefreshView.as_view(), name="auth-refresh"),
    path("auth/logout", LogoutView.as_view(), name="auth-logout"),
    path("me", MeView.as_view(), name="me"),
    path("onboarding/complete", OnboardingCompleteView.as_view(), name="onboarding-complete"),
    path("public/avatars/<str:name>", AvatarView.as_view(), name="public-avatar"),
    path("admin/stats", AdminStatsView.as_view(), name="admin-stats"),
    path("admin/overview", AdminOverviewView.as_view(), name="admin-overview"),
    path("admin/activities", AdminActivityListView.as_view(), name="admin-activities"),
    path("admin/security/summary", SecuritySummaryView.as_view(), name="admin-security-summary"),
    path("admin/security/login-attempts", LoginAttemptListView.as_view(), name="admin-login-attempts"),
    path("admin/security/unlock", UnlockView.as_view(), name="admin-security-unlock"),
    path("", include(router.urls)),
]
