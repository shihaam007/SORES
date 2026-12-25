from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .papers import PaperFileView, PaperSearchView, SavedPapersView, SavedPaperView
from .views import ProjectViewSet, ReviewViewSet

router = SimpleRouter(trailing_slash=False)
router.register("research/projects", ProjectViewSet, basename="research-projects")
router.register("research/reviews", ReviewViewSet, basename="research-reviews")

urlpatterns = [
    path("research/papers/search", PaperSearchView.as_view(), name="paper-search"),
    path("research/papers/from-file", PaperFileView.as_view(), name="paper-from-file"),
    path("research/papers/saved", SavedPapersView.as_view(), name="saved-papers"),
    path("research/papers/saved/<str:ref>", SavedPaperView.as_view(), name="saved-paper"),
    path("", include(router.urls)),
]
