from django.urls import path
from routing.views import health, plan_trip, place_suggestions

urlpatterns = [
    path("api/health/", health),
    path("api/places/", place_suggestions),
    path("api/plan/", plan_trip),
]
