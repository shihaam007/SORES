from rest_framework import serializers, viewsets
from rest_framework.permissions import IsAuthenticated

from .models import Script


class ScriptSummary(serializers.ModelSerializer):
    class Meta:
        model = Script
        fields = ("id", "title", "author", "updated_at")


class ScriptDetail(ScriptSummary):
    class Meta(ScriptSummary.Meta):
        fields = ScriptSummary.Meta.fields + ("body",)
        extra_kwargs = {"body": {"trim_whitespace": False}}


class ScriptViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        scripts = Script.objects.filter(owner=self.request.user)
        return scripts.defer("body") if self.action == "list" else scripts

    def get_serializer_class(self):
        return ScriptSummary if self.action == "list" else ScriptDetail

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)
