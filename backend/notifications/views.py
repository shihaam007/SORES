"""
Ogeysiisyada:
- notifications/*                         qof kasta: kuwiisa oo keliya
- admin/notifications/broadcasts/*        Super Admin: qof kasta / door / jaamacad / dad la doortay
- institution/notifications/broadcasts/*  Institution Admin: jaamacaddiisa oo keliya
"""

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from django_filters import rest_framework as df
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.audit import log_action
from accounts.models import User
from accounts.pagination import AdminPagination
from accounts.rbac import HasPerm, IsInstitutionAdminWithInstitution, P

from . import services
from .models import Broadcast, Notification
from .serializers import BroadcastCreateSerializer, BroadcastSerializer, NotificationSerializer


class NotificationFilter(df.FilterSet):
    unread = df.BooleanFilter(field_name="read_at", lookup_expr="isnull")
    kind = df.ChoiceFilter(choices=Notification.Kind.choices)

    class Meta:
        model = Notification
        fields = ["unread", "kind"]


class MyNotificationViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet
):
    """GET notifications (?unread=true) · GET unread-count · POST {id}/read · POST read-all · DELETE {id}"""

    permission_classes = [HasPerm.of(P.NOTIFICATIONS_READ)]
    serializer_class = NotificationSerializer
    pagination_class = AdminPagination
    filterset_class = NotificationFilter

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return Notification.objects.none()
        return Notification.objects.filter(recipient=self.request.user)

    @extend_schema(request=None, responses=NotificationSerializer)
    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        n = self.get_object()
        if n.read_at is None:
            n.read_at = timezone.now()
            n.save(update_fields=["read_at", "updated_at"])
        return Response(NotificationSerializer(n).data)

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        n = self.get_queryset().filter(read_at__isnull=True).update(read_at=timezone.now())
        return Response({"updated": n})

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        return Response({"unread": self.get_queryset().filter(read_at__isnull=True).count()})


class BroadcastViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """GET list · POST (dir) · GET {id} · POST {id}/retract (ka saar sanduuqyada dadka)."""

    permission_classes = [HasPerm.of(P.NOTIFY_ANYONE)]
    pagination_class = AdminPagination
    serializer_class = BroadcastSerializer
    institution_id = None  # Institution Admin: waxaa dejiya permission-ka

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return Broadcast.objects.none()
        qs = Broadcast.objects.select_related("sent_by", "institution").annotate(
            read_count=Count("notifications", filter=Q(notifications__read_at__isnull=False))
        )
        if self.institution_id is not None:
            # Jaamacaddu waxay aragtaa (kana noqon kartaa) kuwa ay iyadu dirtay oo keliya,
            # ma aha ogeysiisyada Super Admin-ku u diray xubnaheeda.
            qs = qs.filter(institution_id=self.institution_id).exclude(sent_by__role=User.Role.SUPER_ADMIN)
        return qs

    @extend_schema(request=BroadcastCreateSerializer, responses=BroadcastSerializer)
    def create(self, request):
        body = BroadcastCreateSerializer(data=request.data, context={"institution_id": self.institution_id})
        body.is_valid(raise_exception=True)
        b = services.send_broadcast(sent_by=request.user, **body.validated_data)
        log_action(request.user, "notification.broadcast_sent", b, request=request, title=b.title,
                   audience=b.audience, role=b.role, institution=str(b.institution_id or ""),
                   recipients=b.recipients_count)
        return Response(BroadcastSerializer(self.get_queryset().get(pk=b.pk)).data, status=status.HTTP_201_CREATED)

    @extend_schema(request=None, responses=BroadcastSerializer)
    @action(detail=True, methods=["post"])
    def retract(self, request, pk=None):
        b = self.get_object()
        if b.retracted_at:
            raise ValidationError({"detail": "This notification was already withdrawn."})
        with transaction.atomic():
            removed, _ = b.notifications.all().delete()
            b.retracted_at = timezone.now()
            b.save(update_fields=["retracted_at", "updated_at"])
            log_action(request.user, "notification.broadcast_retracted", b, request=request, title=b.title, removed=removed)
        return Response(BroadcastSerializer(self.get_queryset().get(pk=b.pk)).data)


class InstitutionBroadcastViewSet(BroadcastViewSet):
    permission_classes = [IsInstitutionAdminWithInstitution, HasPerm.of(P.NOTIFY_INSTITUTION)]
