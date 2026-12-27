from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .literature import LiteratureRunsView, LiteratureRunView
from .library import LibraryDetailView, LibraryFacetsView, LibraryFileView, LibraryListView
from .papers import PaperFileView, PaperSearchView, SavedPapersView, SavedPaperView
from .director import DirectorView
from .scripts import ScriptViewSet
from .views import ProjectViewSet, ReviewViewSet

router = SimpleRouter(trailing_slash=False)
router.register("scripts", ScriptViewSet, basename="scripts")
router.register("research/projects", ProjectViewSet, basename="research-projects")
router.register("research/reviews", ReviewViewSet, basename="research-reviews")

urlpatterns = [
    path("scripts/director", DirectorView.as_view(), name="script-director"),
    path("research/papers/search", PaperSearchView.as_view(), name="paper-search"),
    path("research/papers/from-file", PaperFileView.as_view(), name="paper-from-file"),
    path("research/papers/saved", SavedPapersView.as_view(), name="saved-papers"),
    path("research/papers/saved/<str:ref>", SavedPaperView.as_view(), name="saved-paper"),
    path("research/literature", LiteratureRunsView.as_view(), name="literature-runs"),
    path("research/literature/<uuid:pk>", LiteratureRunView.as_view(), name="literature-run"),
    path("public/library", LibraryListView.as_view(), name="library-list"),
    path("public/library/facets", LibraryFacetsView.as_view(), name="library-facets"),
    path("public/library/<uuid:pk>", LibraryDetailView.as_view(), name="library-detail"),
    path("research/library/<uuid:pk>/file", LibraryFileView.as_view(), name="library-file"),
    path("", include(router.urls)),
]
