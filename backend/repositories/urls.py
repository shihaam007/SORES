from django.urls import path

from .views import RepositoryDetailView, RepositoryListCreateView, RepositoryStatsView

urlpatterns = [
    path("repositories", RepositoryListCreateView.as_view(), name="repository-list"),
    path("repositories/stats", RepositoryStatsView.as_view(), name="repository-stats"),
    path("repositories/<uuid:pk>", RepositoryDetailView.as_view(), name="repository-detail"),
]
