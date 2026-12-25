from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import BroadcastViewSet, InstitutionBroadcastViewSet, MyNotificationViewSet, WhatsAppMessagesView, WhatsAppSessionView, WhatsAppWebhookView

router = SimpleRouter(trailing_slash=False)
router.register("notifications", MyNotificationViewSet, basename="notifications")
router.register("admin/notifications/broadcasts", BroadcastViewSet, basename="admin-broadcasts")
router.register("institution/notifications/broadcasts", InstitutionBroadcastViewSet, basename="institution-broadcasts")

urlpatterns = [
    path("admin/whatsapp/session", WhatsAppSessionView.as_view()),
    path("admin/whatsapp/messages", WhatsAppMessagesView.as_view()),
    path("whatsapp/webhook", WhatsAppWebhookView.as_view()),
    path("", include(router.urls)),
]
