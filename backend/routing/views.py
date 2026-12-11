from datetime import datetime

from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status

from .services import PlanError, plan, suggest_places


@api_view(["GET"])
def health(request):
    return Response({"status": "ok"})


@api_view(["GET"])
def place_suggestions(request):
    query = str(request.query_params.get("q", "")).strip()
    if len(query) < 2:
        return Response({"suggestions": []})
    try:
        return Response({"suggestions": suggest_places(query)})
    except PlanError as exc:
        return Response({"error": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


@api_view(["POST"])
def plan_trip(request):
    origin = str(request.data.get("origin", "")).strip()
    destination = str(request.data.get("destination", "")).strip()
    departure = str(request.data.get("departure", "")).strip()
    try:
        load = float(request.data.get("load_lb", ""))
        spacing = int(request.data.get("spacing_miles", 25))
    except (TypeError, ValueError):
        return Response({"error": "Enter a valid load weight and checkpoint spacing."}, status=status.HTTP_400_BAD_REQUEST)
    if not origin or not destination or not departure:
        return Response({"error": "Origin, destination, and departure time are required."}, status=status.HTTP_400_BAD_REQUEST)
    if load < 0 or spacing not in (10, 25, 50):
        return Response({"error": "Load weight must be non-negative and spacing must be 10, 25, or 50 miles."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        datetime.fromisoformat(departure.replace("Z", "+00:00"))
    except ValueError:
        return Response({"error": "Enter a valid departure date and time."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        result = plan(origin, destination, departure, load, spacing)
        return Response(result)
    except PlanError as exc:
        return Response({"error": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
