from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .papers import PaperSearchView
from .views import ProjectViewSet, ReviewViewSet

router = SimpleRouter(trailing_slash=False)
router.register("research/projects", ProjectViewSet, basename="research-projects")
router.register("research/reviews", ReviewViewSet, basename="research-reviews")

urlpatterns = [
    path("research/papers/search", PaperSearchView.as_view(), name="paper-search"),
    path("", include(router.urls)),
]
