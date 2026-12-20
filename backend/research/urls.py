from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import ProjectViewSet, ReviewViewSet

router = SimpleRouter(trailing_slash=False)
router.register("research/projects", ProjectViewSet, basename="research-projects")
router.register("research/reviews", ReviewViewSet, basename="research-reviews")

urlpatterns = [path("", include(router.urls))]
