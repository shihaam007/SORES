from django.urls import path

from .views import ChatPinsView, ChatView

urlpatterns = [
    path("chat", ChatView.as_view(), name="chat"),
    path("chat/pins", ChatPinsView.as_view(), name="chat-pins"),
]
