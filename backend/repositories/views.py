from django.db.models import Count, Q
from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Repository
from .serializers import RepositorySerializer


class OwnedRepositoryMixin:
    serializer_class = RepositorySerializer

    def get_queryset(self):
        return Repository.objects.filter(owner=self.request.user, institution_id=getattr(self.request.user,"workspace_id",None))


class RepositoryListCreateView(OwnedRepositoryMixin, generics.ListCreateAPIView):
    """List the signed-in user's repositories (?search=, ?status=) or create one."""

    def get_queryset(self):
        qs = super().get_queryset()
        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(description__icontains=search))
        status = self.request.query_params.get("status", "").strip()
        if status in Repository.Status.values:
            qs = qs.filter(status=status)
        return qs

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user, institution_id=getattr(self.request.user,"workspace_id",None))


class RepositoryDetailView(OwnedRepositoryMixin, generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update or delete one of the signed-in user's repositories."""


class RepositoryStatsView(APIView):
    """Counts of the signed-in user's repositories, by status."""

    def get(self, request):
        counts = Repository.objects.filter(owner=request.user, institution_id=getattr(request.user,"workspace_id",None)).aggregate(
            total=Count("id"),
            **{s: Count("id", filter=Q(status=s)) for s in Repository.Status.values},
        )
        return Response(counts)
