from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import BroadcastViewSet, InstitutionBroadcastViewSet, MyNotificationViewSet

router = SimpleRouter(trailing_slash=False)
router.register("notifications", MyNotificationViewSet, basename="notifications")
router.register("admin/notifications/broadcasts", BroadcastViewSet, basename="admin-broadcasts")
router.register("institution/notifications/broadcasts", InstitutionBroadcastViewSet, basename="institution-broadcasts")

urlpatterns = [path("", include(router.urls))]
