"""
Cilmi-baarista iyo Research Approval.

research/projects            CRUD (milkiilaha), submit / withdraw / unpublish
  ?scope=mine | supervising | institution | published | all
research/reviews             codsiyada daabacaadda (scope-ka RBAC), endorse / request-changes / approve / reject
  ?status=...&scope=to_review   (kuwa sugaya go'aankayga)
"""

from django.db import IntegrityError, transaction
from django.db.models import Prefetch, Q
from django.http import FileResponse
from django.utils import timezone
from django_filters import rest_framework as df
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import filters, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response

from accounts.audit import diff, log_action
from accounts.pagination import AdminPagination
from accounts.rbac import HasPerm, P, active_membership, can, is_super_admin, managed_institution_id
from billing import entitlements
from notifications.models import Notification
from notifications.services import notify

from . import policy
from .models import OPEN_STATUSES, PublicationRequest, ResearchProject
from .serializers import (
    AttachmentSerializer,
    CommentSerializer,
    ProjectSerializer,
    ProjectWriteSerializer,
    PublicationRequestSerializer,
    RequiredCommentSerializer,
    SubmitSerializer,
)

S = PublicationRequest.Status
REVIEWS_LINK = "/reviews"


def _project_link(project):
    # Bogga frontend-ka "My research" (faahfaahinta waxaa lagu furaa ?open=<id>).
    return f"/research?open={project.pk}"


class ProjectViewSet(viewsets.ModelViewSet):
    permission_classes = [HasPerm.of(P.RESEARCH_OWN)]
    pagination_class = AdminPagination
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["visibility"]
    search_fields = ["title", "abstract", "field"]
    ordering_fields = ["created_at", "updated_at", "title", "published_at"]
    ordering = ["-created_at"]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return ResearchProject.objects.none()
        user = self.request.user
        qs = (
            ResearchProject.objects.select_related("owner", "supervisor", "institution", "repository")
            .prefetch_related(Prefetch("publication_requests", queryset=PublicationRequest.objects.order_by("-created_at")))
            .filter(policy.visible_projects_q(user))
        )
        if self.action != "list":
            return qs
        scope = self.request.query_params.get("scope", "mine")
        if scope == "mine":
            return qs.filter(owner=user, **({"institution_id":user.workspace_id} if hasattr(user,"workspace_id") else {}))
        if scope == "supervising":
            return qs.filter(supervisor=user) if can(user, P.RESEARCH_SUPERVISE) else qs.none()
        if scope == "institution":
            inst = managed_institution_id(user)
            return qs.filter(institution_id=inst) if inst else qs.none()
        if scope == "published":
            return qs.filter(visibility=ResearchProject.Visibility.PUBLISHED)
        if scope == "all":
            return qs if is_super_admin(user) else qs.none()
        raise ValidationError({"scope": "Use mine, supervising, institution, published or all."})

    @extend_schema(parameters=[OpenApiParameter("scope", str, enum=["mine", "supervising", "institution", "published", "all"])])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def get_serializer_class(self):
        return ProjectWriteSerializer if self.action in ("create", "partial_update") else ProjectSerializer

    def _out(self, project, code=status.HTTP_200_OK):
        project = self.get_queryset().get(pk=project.pk)
        return Response(ProjectSerializer(project, context=self.get_serializer_context()).data, status=code)

    def _owned(self, *, editable=True):
        """Mashruuc uu qofku leeyahay. Arki karo laakiin aan lahayn -> 403; aan arki karin -> 404."""
        project = self.get_object()
        if not policy.is_owner(self.request.user, project):
            raise PermissionDenied("Only the owner can do this.")
        if editable and project.publication_requests.filter(status__in=OPEN_STATUSES).exists():
            raise ValidationError({"detail": "Withdraw the publication request first."})
        return project

    @extend_schema(request=ProjectWriteSerializer, responses=ProjectSerializer)
    def create(self, request, *args, **kwargs):
        ser = self.get_serializer(data=request.data)
        ser.is_valid(raise_exception=True)
        # Research projects per person come from their plan (billing/entitlements.py).
        entitlements.check_room(entitlements.for_user(request.user), "max_projects",
                                ResearchProject.objects.filter(owner=request.user, institution_id=getattr(request.user,"workspace_id",None)).count(), noun="research projects")
        membership = active_membership(request.user)
        project = ser.save(owner=request.user, institution=membership.institution if membership else None)
        log_action(request.user, "research.created", project, request=request, title=project.title)
        return self._out(project, status.HTTP_201_CREATED)

    @extend_schema(request=ProjectWriteSerializer, responses=ProjectSerializer)
    def partial_update(self, request, *args, **kwargs):
        project = self._owned()
        if project.visibility == ResearchProject.Visibility.PUBLISHED:
            raise ValidationError({"detail": "Unpublish the research before editing it."})
        fields = [
            "title", "abstract", "field", "keywords", "supervisor_id", "language", "co_authors", "repository_id", "notes",
        ]
        before = {f: getattr(project, f) for f in fields}
        ser = self.get_serializer(project, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        changes = diff(before, {f: getattr(project, f) for f in fields})
        if changes:
            log_action(request.user, "research.updated", project, request=request, title=project.title, changes=changes)
        return self._out(project)

    def destroy(self, request, *args, **kwargs):
        project = self._owned()
        log_action(request.user, "research.deleted", project, request=request, title=project.title)
        attachment = project.attachment
        project.delete()
        if attachment:
            attachment.delete(save=False)
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ---- daabacaad ----
    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["get"])
    def supervisors(self, request):
        """Macallimiinta jaamacadda qofka (si uu kormeere u doorto). Jaamacad la'aan -> liis madhan."""
        from institutions.models import Membership

        mine = active_membership(request.user)
        if mine is None:
            return Response([])
        rows = (
            Membership.objects.filter(
                institution_id=mine.institution_id, role=Membership.Role.LECTURER, status=Membership.Status.ACTIVE,
                user__status="active",
            )
            .exclude(user=request.user)
            .select_related("user")
            .order_by("user__full_name")
        )
        return Response([{"id": str(m.user.id), "full_name": m.user.full_name, "email": m.user.email} for m in rows])

    @extend_schema(request=SubmitSerializer, responses=ProjectSerializer)
    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        project = self._owned()
        if project.visibility == ResearchProject.Visibility.PUBLISHED:
            raise ValidationError({"detail": "This research is already published."})
        if not project.abstract.strip():
            raise ValidationError({"abstract": "Add an abstract before requesting publication."})
        body = SubmitSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        note = body.validated_data["note"].strip() or project.notes
        first = S.PENDING_SUPERVISOR if project.supervisor_id else S.PENDING_APPROVAL
        try:
            with transaction.atomic():
                req = PublicationRequest.objects.create(
                    project=project, requested_by=request.user, institution=project.institution,
                    status=first, note=note,
                )
        except IntegrityError:
            raise ValidationError({"detail": "A publication request is already open."}) from None
        log_action(request.user, "research.publication_requested", req, request=request,
                   project=str(project.pk), title=project.title, status=first)
        if first == S.PENDING_SUPERVISOR:
            notify(project.supervisor, "Research waiting for your review", project.title,
                   kind=Notification.Kind.RESEARCH, link=REVIEWS_LINK)
        else:
            notify(list(policy.approvers_for(req)), "Research waiting for approval", project.title,
                   kind=Notification.Kind.RESEARCH, link=REVIEWS_LINK)
        return self._out(project, status.HTTP_201_CREATED)

    @extend_schema(request={"multipart/form-data": AttachmentSerializer}, responses=ProjectSerializer)
    @action(detail=True, methods=["get", "post", "delete"], parser_classes=[MultiPartParser, FormParser])
    def attachment(self, request, pk=None):
        """
        GET    download the file (anyone who can see the research)
        POST   upload / replace it (owner, while the research is editable)   multipart field: file
        DELETE remove it (owner, while the research is editable)
        """
        if request.method == "GET":
            project = self.get_object()
            if not project.attachment:
                raise NotFound("This research has no attached file.")
            try:
                handle = project.attachment.open("rb")
            except FileNotFoundError:
                raise NotFound("The attached file is missing.") from None
            return FileResponse(handle, as_attachment=True, filename=project.attachment_name or None)

        project = self._owned()
        if project.visibility == ResearchProject.Visibility.PUBLISHED:
            raise ValidationError({"detail": "Unpublish the research before editing it."})
        old = project.attachment.name if project.attachment else ""
        if request.method == "DELETE":
            project.attachment, project.attachment_name = "", ""
            project.save(update_fields=["attachment", "attachment_name", "updated_at"])
            action_name = "research.attachment_removed"
        else:
            body = AttachmentSerializer(data=request.data)
            body.is_valid(raise_exception=True)
            upload = body.validated_data["file"]
            project.attachment_name = upload.name.replace("\\", "/").rsplit("/", 1)[-1][:255]
            project.attachment.save(upload.name, upload, save=False)
            project.save(update_fields=["attachment", "attachment_name", "updated_at"])
            action_name = "research.attachment_uploaded"
        if old and old != project.attachment.name:
            project.attachment.storage.delete(old)
        log_action(request.user, action_name, project, request=request, title=project.title, file=project.attachment_name)
        return self._out(project)

    @extend_schema(request=None, responses=ProjectSerializer)
    @action(detail=True, methods=["post"])
    def withdraw(self, request, pk=None):
        project = self._owned(editable=False)
        req = project.publication_requests.filter(status__in=OPEN_STATUSES).first()
        if req is None:
            raise ValidationError({"detail": "There is no open publication request."})
        req.status = S.WITHDRAWN
        req.save(update_fields=["status", "updated_at"])
        log_action(request.user, "research.publication_withdrawn", req, request=request, project=str(project.pk))
        return self._out(project)

    @extend_schema(request=CommentSerializer, responses=ProjectSerializer)
    @action(detail=True, methods=["post"])
    def unpublish(self, request, pk=None):
        project = self.get_object()
        if not (policy.is_owner(request.user, project) or can(request.user, P.RESEARCH_APPROVE_ANY)):
            raise PermissionDenied("Only the owner or a super admin can unpublish.")
        if project.visibility != ResearchProject.Visibility.PUBLISHED:
            raise ValidationError({"detail": "This research is not published."})
        body = CommentSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        project.visibility, project.published_at = ResearchProject.Visibility.PRIVATE, None
        project.save(update_fields=["visibility", "published_at", "updated_at"])
        log_action(request.user, "research.unpublished", project, request=request, title=project.title,
                   reason=body.validated_data["comment"])
        if not policy.is_owner(request.user, project):
            notify(project.owner, "Your research was unpublished", body.validated_data["comment"] or project.title,
                   kind=Notification.Kind.RESEARCH, link=_project_link(project))
        return self._out(project)


class ReviewFilter(df.FilterSet):
    status = df.MultipleChoiceFilter(choices=S.choices)
    institution = df.UUIDFilter(field_name="institution_id")

    class Meta:
        model = PublicationRequest
        fields = ["status", "institution"]


class ReviewViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """
    GET  research/reviews (?status=&scope=to_review&institution=)
    POST research/reviews/{id}/endorse          {comment?}  kormeeraha: pending_supervisor -> pending_approval
    POST research/reviews/{id}/request-changes  {comment}   kormeeraha ama ansixiyaha -> changes_requested
    POST research/reviews/{id}/approve          {comment?}  ansixiyaha: pending_approval -> approved (published)
    POST research/reviews/{id}/reject           {comment}   ansixiyaha: codsi furan -> rejected
    """

    permission_classes = [HasPerm.of(P.RESEARCH_OWN)]
    serializer_class = PublicationRequestSerializer
    pagination_class = AdminPagination
    filter_backends = [df.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = ReviewFilter
    search_fields = ["project__title", "project__owner__full_name", "project__owner__email"]
    ordering = ["-created_at"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema-ga OpenAPI
            return PublicationRequest.objects.none()
        user = self.request.user
        qs = PublicationRequest.objects.select_related(
            "project__owner", "project__supervisor", "requested_by", "supervisor_by", "decided_by", "institution"
        ).filter(policy.visible_requests_q(user))
        if self.action == "list" and self.request.query_params.get("scope") == "to_review":
            mine = Q(status=S.PENDING_SUPERVISOR, project__supervisor=user)
            if is_super_admin(user):
                mine |= Q(status__in=OPEN_STATUSES)
            else:
                inst = managed_institution_id(user)
                if inst:
                    mine |= Q(status=S.PENDING_APPROVAL, institution_id=inst)
            qs = qs.filter(mine).exclude(project__owner=user)
        return qs

    @extend_schema(parameters=[OpenApiParameter("scope", str, enum=["to_review"])])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def _out(self, req):
        return Response(PublicationRequestSerializer(self.get_queryset().get(pk=req.pk)).data)

    def _comment(self, serializer_class):
        body = serializer_class(data=self.request.data)
        body.is_valid(raise_exception=True)
        return body.validated_data["comment"]

    def _lock(self):
        """Codsiga oo la xiray (select_for_update) si laba go'aan aysan isku dhicin."""
        req = self.get_object()
        return PublicationRequest.objects.select_for_update().select_related("project").get(pk=req.pk)

    @extend_schema(request=CommentSerializer, responses=PublicationRequestSerializer)
    @action(detail=True, methods=["post"])
    def endorse(self, request, pk=None):
        comment = self._comment(CommentSerializer)
        with transaction.atomic():
            req = self._lock()
            if not policy.can_supervise(request.user, req):
                raise PermissionDenied("Only the supervisor of this research can endorse it.")
            if req.status != S.PENDING_SUPERVISOR:
                raise ValidationError({"detail": "This request is not waiting for the supervisor."})
            req.status = S.PENDING_APPROVAL
            req.supervisor_by, req.supervisor_at, req.supervisor_comment = request.user, timezone.now(), comment
            req.save()
            log_action(request.user, "research.publication_endorsed", req, request=request,
                       project=str(req.project_id), title=req.project.title)
        notify(req.project.owner, "Your supervisor endorsed your research", req.project.title,
               kind=Notification.Kind.RESEARCH, link=_project_link(req.project))
        notify(list(policy.approvers_for(req)), "Research waiting for approval", req.project.title,
               kind=Notification.Kind.RESEARCH, link=REVIEWS_LINK)
        return self._out(req)

    @extend_schema(request=RequiredCommentSerializer, responses=PublicationRequestSerializer)
    @action(detail=True, methods=["post"], url_path="request-changes")
    def request_changes(self, request, pk=None):
        comment = self._comment(RequiredCommentSerializer)
        with transaction.atomic():
            req = self._lock()
            as_supervisor = req.status == S.PENDING_SUPERVISOR and policy.can_supervise(request.user, req)
            as_approver = req.status in OPEN_STATUSES and policy.can_decide(request.user, req)
            if not (as_supervisor or as_approver):
                if req.is_open:
                    raise PermissionDenied("You cannot review this request.")
                raise ValidationError({"detail": "This request is already closed."})
            req.status = S.CHANGES_REQUESTED
            if as_supervisor:
                req.supervisor_by, req.supervisor_at, req.supervisor_comment = request.user, timezone.now(), comment
            else:
                req.decided_by, req.decided_at, req.decision_comment = request.user, timezone.now(), comment
            req.save()
            log_action(request.user, "research.changes_requested", req, request=request,
                       project=str(req.project_id), title=req.project.title, comment=comment)
        notify(req.project.owner, "Changes requested on your research", comment,
               kind=Notification.Kind.RESEARCH, link=_project_link(req.project))
        return self._out(req)

    def _decide(self, new_status, comment):
        request = self.request
        with transaction.atomic():
            req = self._lock()
            if not policy.can_decide(request.user, req):
                raise PermissionDenied("You cannot approve or reject this request.")
            allowed_from = (S.PENDING_APPROVAL,) if new_status == S.APPROVED else OPEN_STATUSES
            if req.status not in allowed_from:
                raise ValidationError({"detail": f"A request that is {req.status} cannot be {new_status}."})
            req.status = new_status
            req.decided_by, req.decided_at, req.decision_comment = request.user, timezone.now(), comment
            req.save()
            project = req.project
            if new_status == S.APPROVED:
                project.visibility, project.published_at = ResearchProject.Visibility.PUBLISHED, timezone.now()
                project.save(update_fields=["visibility", "published_at", "updated_at"])
            log_action(request.user, f"research.publication_{new_status}", req, request=request,
                       project=str(project.pk), title=project.title, comment=comment)
        title = "Your research was published" if new_status == S.APPROVED else "Your publication request was rejected"
        notify(project.owner, title, comment or project.title, kind=Notification.Kind.RESEARCH, link=_project_link(project))
        return self._out(req)

    @extend_schema(request=CommentSerializer, responses=PublicationRequestSerializer)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._decide(S.APPROVED, self._comment(CommentSerializer))

    @extend_schema(request=RequiredCommentSerializer, responses=PublicationRequestSerializer)
    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._decide(S.REJECTED, self._comment(RequiredCommentSerializer))
