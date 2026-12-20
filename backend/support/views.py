"""
Support Requests.

support/tickets          qof kasta: tikidhadiisa oo keliya (abuur, akhri, jawaab, xir)
admin/support/tickets    Super Admin: dhammaan (filter, assign, status, jawaab / qoraal gudaha ah)
admin/support/summary    tirakoob
"""

from django.db import IntegrityError, transaction
from django.db.models import Count, Max
from django.utils import timezone
from django_filters import rest_framework as df
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import filters, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.audit import diff, log_action
from accounts.pagination import AdminPagination
from accounts.rbac import HasPerm, P, active_membership
from notifications.models import Notification
from notifications.services import notify

from .models import SupportTicket, TicketMessage
from .serializers import (
    AssignSerializer,
    ReplySerializer,
    StaffReplySerializer,
    TicketCreateSerializer,
    TicketSerializer,
    TicketUpdateSerializer,
)

T = SupportTicket.Status
FIRST_NUMBER = 1001


def _next_number():
    return (SupportTicket.objects.aggregate(n=Max("number"))["n"] or FIRST_NUMBER - 1) + 1


def _link(ticket, staff=False):
    return f"/admin/support?open={ticket.pk}" if staff else f"/support?open={ticket.pk}"


def _touch(ticket, **fields):
    for k, v in fields.items():
        setattr(ticket, k, v)
    ticket.last_activity_at = timezone.now()
    if ticket.status == T.RESOLVED and not ticket.resolved_at:
        ticket.resolved_at = timezone.now()
    elif ticket.status not in (T.RESOLVED, T.CLOSED):
        ticket.resolved_at = None
    ticket.save()


class CreateThrottle(ScopedRateThrottle):
    scope_attr = "throttle_scope"

    def allow_request(self, request, view):
        if getattr(view, "action", None) != "create":
            return True
        return super().allow_request(request, view)


class MyTicketViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    """GET/POST support/tickets · GET support/tickets/{id} · POST {id}/reply {body} · POST {id}/close"""

    permission_classes = [HasPerm.of(P.SUPPORT_USE)]
    serializer_class = TicketSerializer
    pagination_class = AdminPagination
    filterset_fields = ["status", "category"]
    throttle_classes = [CreateThrottle]
    throttle_scope = "support_ticket_create"

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return SupportTicket.objects.none()
        # Qofku kaliya tikidhadiisa ayuu arkaa; kuwa kale -> 404.
        return SupportTicket.objects.filter(requester=self.request.user).select_related("institution")

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "staff": False, "with_messages": self.action != "list"}

    def _out(self, ticket, code=status.HTTP_200_OK):
        return Response(TicketSerializer(ticket, context=self.get_serializer_context()).data, status=code)

    @extend_schema(request=TicketCreateSerializer, responses=TicketSerializer)
    def create(self, request, *args, **kwargs):
        body = TicketCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        d = body.validated_data
        membership = active_membership(request.user)
        for _ in range(3):  # lambarka SR-xxxx: isku dhac yar haddii laba mar isku mar la abuuro
            try:
                with transaction.atomic():
                    ticket = SupportTicket.objects.create(
                        number=_next_number(), requester=request.user, subject=d["subject"].strip(),
                        category=d["category"], priority=d["priority"],
                        institution=membership.institution if membership else None,
                    )
                    TicketMessage.objects.create(ticket=ticket, author=request.user, body=d["body"])
                break
            except IntegrityError:
                continue
        else:
            raise ValidationError({"detail": "Please try again."})
        log_action(request.user, "support.ticket_created", ticket, request=request,
                   reference=ticket.reference, category=ticket.category)
        return self._out(ticket, status.HTTP_201_CREATED)

    @extend_schema(request=ReplySerializer, responses=TicketSerializer)
    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        ticket = self.get_object()
        if ticket.is_closed:
            raise ValidationError({"detail": "This ticket is closed. Open a new one."})
        body = ReplySerializer(data=request.data)
        body.is_valid(raise_exception=True)
        with transaction.atomic():
            TicketMessage.objects.create(ticket=ticket, author=request.user, body=body.validated_data["body"])
            # Jawaabta qofka: dib u fur haddii la xalliyay ama jawaab la sugayay.
            new_status = T.OPEN if ticket.status in (T.RESOLVED, T.WAITING_USER) else ticket.status
            _touch(ticket, status=new_status)
        if ticket.assigned_to:
            notify(ticket.assigned_to, f"New reply on {ticket.reference}", ticket.subject,
                   kind=Notification.Kind.SUPPORT, link=_link(ticket, staff=True))
        return self._out(ticket)

    @extend_schema(request=None, responses=TicketSerializer)
    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        ticket = self.get_object()
        if ticket.is_closed:
            raise ValidationError({"detail": "This ticket is already closed."})
        _touch(ticket, status=T.CLOSED)
        log_action(request.user, "support.ticket_closed", ticket, request=request, reference=ticket.reference, by="requester")
        return self._out(ticket)


class AdminTicketFilter(df.FilterSet):
    status = df.MultipleChoiceFilter(choices=T.choices)
    category = df.ChoiceFilter(choices=SupportTicket.Category.choices)
    priority = df.ChoiceFilter(choices=SupportTicket.Priority.choices)
    assigned_to = df.UUIDFilter(field_name="assigned_to_id")
    unassigned = df.BooleanFilter(field_name="assigned_to", lookup_expr="isnull")
    institution = df.UUIDFilter(field_name="institution_id")

    class Meta:
        model = SupportTicket
        fields = ["status", "category", "priority", "assigned_to", "unassigned", "institution"]


class AdminTicketViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """
    GET   admin/support/tickets (?status=open&status=in_progress&priority=&unassigned=true&search=)
    GET   admin/support/tickets/{id}           (oo ay ku jiraan qoraallada gudaha)
    PATCH admin/support/tickets/{id}           {status?, priority?, category?}
    POST  admin/support/tickets/{id}/reply     {body, internal?, status?}
    POST  admin/support/tickets/{id}/assign    {assigned_to: <super admin id> | null}
    """

    permission_classes = [HasPerm.of(P.SUPPORT_MANAGE)]
    serializer_class = TicketSerializer
    pagination_class = AdminPagination
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = AdminTicketFilter
    search_fields = ["subject", "requester__email", "requester__full_name", "=number"]
    ordering_fields = ["last_activity_at", "created_at", "priority"]
    ordering = ["-last_activity_at"]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return SupportTicket.objects.select_related("requester", "assigned_to", "institution")

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "staff": True, "with_messages": self.action != "list"}

    def _out(self, ticket):
        return Response(TicketSerializer(ticket, context=self.get_serializer_context()).data)

    @extend_schema(request=TicketUpdateSerializer, responses=TicketSerializer)
    def partial_update(self, request, pk=None):
        ticket = self.get_object()
        body = TicketUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        fields = list(body.validated_data)
        if not fields:
            raise ValidationError({"detail": "Nothing to change."})
        before = {f: getattr(ticket, f) for f in fields}
        _touch(ticket, **body.validated_data)
        changes = diff(before, {f: getattr(ticket, f) for f in fields})
        if changes:
            log_action(request.user, "support.ticket_updated", ticket, request=request,
                       reference=ticket.reference, changes=changes)
            if "status" in changes and ticket.status in (T.RESOLVED, T.CLOSED):
                notify(ticket.requester, f"{ticket.reference} was {ticket.status}", ticket.subject,
                       kind=Notification.Kind.SUPPORT, link=_link(ticket))
        return self._out(ticket)

    @extend_schema(request=StaffReplySerializer, responses=TicketSerializer)
    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        ticket = self.get_object()
        body = StaffReplySerializer(data=request.data)
        body.is_valid(raise_exception=True)
        internal = body.validated_data["internal"]
        with transaction.atomic():
            TicketMessage.objects.create(ticket=ticket, author=request.user, body=body.validated_data["body"],
                                         from_staff=True, internal=internal)
            new_status = body.validated_data.get("status")
            if new_status is None and not internal and ticket.status == T.OPEN:
                new_status = T.WAITING_USER
            _touch(ticket, status=new_status or ticket.status,
                   assigned_to=ticket.assigned_to or request.user)
            log_action(request.user, "support.ticket_replied", ticket, request=request,
                       reference=ticket.reference, internal=internal, status=ticket.status)
        if not internal:
            notify(ticket.requester, f"Reply from SORES Support ({ticket.reference})", ticket.subject,
                   kind=Notification.Kind.SUPPORT, link=_link(ticket))
        return self._out(ticket)

    @extend_schema(request=AssignSerializer, responses=TicketSerializer)
    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        ticket = self.get_object()
        body = AssignSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        who = body.validated_data["assigned_to"]
        previous = ticket.assigned_to
        status_ = T.IN_PROGRESS if who and ticket.status == T.OPEN else ticket.status
        _touch(ticket, assigned_to=who, status=status_)
        log_action(request.user, "support.ticket_assigned", ticket, request=request, reference=ticket.reference,
                   **{"from": previous.email if previous else None, "to": who.email if who else None})
        if who and who.pk != request.user.pk:
            notify(who, f"{ticket.reference} was assigned to you", ticket.subject,
                   kind=Notification.Kind.SUPPORT, link=_link(ticket, staff=True))
        return self._out(ticket)


class SupportSummaryView(APIView):
    permission_classes = [HasPerm.of(P.SUPPORT_MANAGE)]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        qs = SupportTicket.objects
        by_status = {s: 0 for s in T.values}
        by_status.update({r["status"]: r["n"] for r in qs.values("status").annotate(n=Count("id"))})
        active = qs.exclude(status__in=[T.RESOLVED, T.CLOSED])
        return Response(
            {
                "by_status": by_status,
                "open_by_category": {r["category"]: r["n"] for r in active.values("category").annotate(n=Count("id"))},
                "open_by_priority": {r["priority"]: r["n"] for r in active.values("priority").annotate(n=Count("id"))},
                "unassigned": active.filter(assigned_to__isnull=True).count(),
                "assigned_to_me": active.filter(assigned_to=request.user).count(),
            }
        )
