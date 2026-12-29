"""
Research Library: the research a reviewer approved (visibility = published), for everyone to read.

Public, no sign-in (the library pages at /library):
  GET public/library?q=&field=&language=&sort=newest|oldest|title&page=   list
  GET public/library/facets                                                fields / languages for filters
  GET public/library/{id}                                                  one item (title, authors, abstract...)
Signed in (any role):
  GET research/library/{id}/file[?download=1]   the attached file: inline (read in the browser) or download

Only published research is ever shown here; no e-mail addresses, notes or other private details.
"""

from django.db.models import Count, Q, TextField
from django.db.models.functions import Cast
from django.http import FileResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, permissions, serializers
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.pagination import AdminPagination
from core.analytics import record

from .models import ResearchProject

SORTS = {"newest": ("-published_at", "-created_at"), "oldest": ("published_at", "created_at"), "title": ("title",)}


def published():
    return ResearchProject.objects.filter(visibility=ResearchProject.Visibility.PUBLISHED).select_related(
        "owner", "institution"
    )


class LibraryItemSerializer(serializers.ModelSerializer):
    authors = serializers.SerializerMethodField()
    institution = serializers.SerializerMethodField()
    file = serializers.SerializerMethodField()

    class Meta:
        model = ResearchProject
        fields = ["id", "title", "abstract", "field", "keywords", "language", "authors", "institution",
                  "published_at", "file"]

    def get_authors(self, obj) -> list[str]:
        owner = (obj.owner.full_name or "").strip() if obj.owner_id else ""
        names = [owner] if owner else []
        return names + [n for n in (obj.co_authors or []) if isinstance(n, str) and n.strip() and n.strip() != owner]

    def get_institution(self, obj) -> str:
        return obj.institution.name if obj.institution_id else ""

    def get_file(self, obj) -> dict | None:
        if not obj.attachment:
            return None
        name = obj.attachment_name or obj.attachment.name.rsplit("/", 1)[-1]
        ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        return {"name": name, "type": ext}


class LibraryPagination(AdminPagination):
    page_size = 12


class PublicLibraryMixin:
    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []  # public: a stale token must not turn a public page into a 401


class LibraryListView(PublicLibraryMixin, generics.ListAPIView):
    serializer_class = LibraryItemSerializer
    pagination_class = LibraryPagination

    @extend_schema(parameters=[
        OpenApiParameter("q", str), OpenApiParameter("field", str), OpenApiParameter("language", str),
        OpenApiParameter("sort", str, enum=list(SORTS)),
    ])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        p = self.request.query_params
        qs = published()
        q = (p.get("q") or "").strip()[:200]
        if q:
            qs = qs.annotate(kw=Cast("keywords", TextField())).filter(
                Q(title__icontains=q) | Q(abstract__icontains=q) | Q(field__icontains=q) | Q(kw__icontains=q)
                | Q(owner__full_name__icontains=q) | Q(institution__name__icontains=q)
            )
        if p.get("field"):
            qs = qs.filter(field__iexact=p["field"][:120])
        if p.get("language") in ResearchProject.Language.values:
            qs = qs.filter(language=p["language"])
        return qs.order_by(*SORTS.get(p.get("sort", "newest"), SORTS["newest"]))


class LibraryFacetsView(PublicLibraryMixin, APIView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        qs = published()
        fields = (
            qs.exclude(field="").values("field").annotate(count=Count("id")).order_by("-count", "field")[:40]
        )
        languages = qs.values("language").annotate(count=Count("id")).order_by("-count")
        return Response({
            "total": qs.count(),
            "fields": [{"value": f["field"], "count": f["count"]} for f in fields],
            "languages": [{"value": lang["language"], "count": lang["count"]} for lang in languages],
        })


class LibraryDetailView(PublicLibraryMixin, generics.RetrieveAPIView):
    serializer_class = LibraryItemSerializer

    def get_queryset(self):
        return published()


class LibraryFileView(APIView):
    """The attached file of a published research, for signed-in readers: inline, or ?download=1."""

    @extend_schema(parameters=[OpenApiParameter("download", bool)], responses={(200, "application/octet-stream"): OpenApiTypes.BINARY})
    def get(self, request, pk):
        project = published().filter(pk=pk).first()
        if project is None or not project.attachment:
            raise NotFound("This research has no file to read.")
        try:
            handle = project.attachment.open("rb")
        except FileNotFoundError:
            raise NotFound("The file is missing.") from None
        record(request.user, "library")  # Website analytics: this account read a library file today
        name = project.attachment_name or project.attachment.name.rsplit("/", 1)[-1]
        is_pdf = name.lower().endswith(".pdf")
        # Only a PDF is shown in the browser; any other upload is always a download.
        download = request.query_params.get("download") in ("1", "true") or not is_pdf
        response = FileResponse(handle, as_attachment=download, filename=name,
                                content_type="application/pdf" if is_pdf else None)
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Security-Policy"] = "sandbox"
        return response
