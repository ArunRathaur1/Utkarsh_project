import logging
import math
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import requests

from .risk import classify_weather, score_route

NOMINATIM = "https://nominatim.openstreetmap.org/search"
OSRM = "https://router.project-osrm.org/route/v1/driving"
OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
PHOTON = "https://photon.komoot.io/api/"
HEADERS = {"User-Agent": "weather-aware-truck-routing/1.0 (local development)"}
logger = logging.getLogger(__name__)


class PlanError(Exception):
    pass


def suggest_places(query: str) -> list[dict]:
    """Return concise autocomplete results from Photon/OpenStreetMap."""
    try:
        response = requests.get(PHOTON, params={"q": query, "limit": 6, "lang": "en"}, headers=HEADERS, timeout=10)
        response.raise_for_status()
        data = response.json()
    except requests.RequestException as exc:
        status = exc.response.status_code if exc.response is not None else None
        logger.warning(
            "Photon place search failed (%s%s)",
            type(exc).__name__,
            f", HTTP {status}" if status else "",
        )
        raise PlanError("The place search service is temporarily unavailable. Please try again.") from exc

    suggestions = []
    for feature in data.get("features", []):
        properties = feature.get("properties", {})
        parts = []
        for key in ("name", "street", "housenumber", "city", "town", "village", "state", "country"):
            value = properties.get(key)
            if value and value not in parts:
                parts.append(value)
        label = ", ".join(parts)
        coordinates = feature.get("geometry", {}).get("coordinates", [])
        if label and len(coordinates) == 2:
            suggestions.append({"label": label, "longitude": coordinates[0], "latitude": coordinates[1]})
    return suggestions


def geocode(place: str) -> tuple[float, float]:
    response = requests.get(NOMINATIM, params={"q": place, "format": "jsonv2", "limit": 1}, headers=HEADERS, timeout=15)
    response.raise_for_status()
    matches = response.json()
    if not matches:
        raise PlanError(f"Could not find the location: {place}")
    return float(matches[0]["lon"]), float(matches[0]["lat"])


def haversine(a, b) -> float:
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    x = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(x))


def sample_line(coords: list, spacing_miles: int) -> list[dict]:
    """Place checkpoints approximately spacing_miles apart along route geometry."""
    segments = []
    total = 0.0
    for i in range(1, len(coords)):
        length = haversine(coords[i - 1], coords[i])
        segments.append((coords[i - 1], coords[i], length, total))
        total += length
    if total <= 0:
        return [{"location": coords[0], "mile": 0.0, "segment_miles": 0.0}]
    distances = [0.0]
    distance = float(spacing_miles)
    while distance < total:
        distances.append(distance)
        distance += spacing_miles
    distances.append(total)
    output = []
    for mile in distances:
        segment = next((s for s in segments if s[3] + s[2] >= mile), segments[-1])
        start, end, length, before = segment
        t = 0 if length == 0 else max(0, min(1, (mile - before) / length))
        location = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]
        output.append({"location": location, "mile": round(mile, 1), "segment_miles": round(min(spacing_miles, total - mile), 1)})
    output[-1]["segment_miles"] = 0.0
    return output


def get_routes(origin: tuple, destination: tuple) -> list:
    api_key = os.getenv("OPENROUTESERVICE_API_KEY", "").strip()
    if api_key:
        url = "https://api.openrouteservice.org/v2/directions/driving-hgv/geojson"
        response = requests.post(url, json={"coordinates": [origin, destination], "alternative_routes": {"target_count": 3, "share_factor": 0.6, "weight_factor": 1.4}}, headers={"Authorization": api_key}, timeout=35)
        response.raise_for_status()
        data = response.json()
        routes = []
        for feature in data.get("features", []):
            summary = feature["properties"]["summary"]
            routes.append({"coordinates": feature["geometry"]["coordinates"], "distance": summary["distance"] / 1609.344, "duration": summary["duration"]})
        return routes[:3]
    response = requests.get(f"{OSRM}/{origin[0]},{origin[1]};{destination[0]},{destination[1]}", params={"alternatives": "3", "overview": "full", "geometries": "geojson", "steps": "false"}, timeout=35)
    response.raise_for_status()
    data = response.json()
    if data.get("code") != "Ok" or not data.get("routes"):
        raise PlanError("The routing service could not find a drivable route for those locations.")
    return [{"coordinates": item["geometry"]["coordinates"], "distance": item["distance"] / 1609.344, "duration": item["duration"]} for item in data["routes"][:3]]


def fetch_weather(points: list[dict]) -> list[dict]:
    if not points:
        return []
    # Open-Meteo accepts comma-separated coordinate lists for a multi-location request.
    lats = ",".join(f"{p['location'][1]:.5f}" for p in points)
    lons = ",".join(f"{p['location'][0]:.5f}" for p in points)
    response = requests.get(OPEN_METEO, params={"latitude": lats, "longitude": lons, "hourly": "wind_speed_10m,wind_gusts_10m,rain,snowfall,snow_depth,temperature_2m,precipitation_probability,weather_code,visibility", "wind_speed_unit": "mph", "forecast_days": 7, "timezone": "UTC"}, timeout=45)
    response.raise_for_status()
    data = response.json()
    return data if isinstance(data, list) else [data]


def plan(origin_text: str, destination_text: str, departure_iso: str, load_lb: float, spacing_miles: int) -> dict:
    provider = "Nominatim"
    try:
        origin, destination = geocode(origin_text), geocode(destination_text)
        route_provider = "OpenRouteService truck profile" if os.getenv("OPENROUTESERVICE_API_KEY", "").strip() else "Public OSRM"
        provider = "OpenRouteService" if os.getenv("OPENROUTESERVICE_API_KEY", "").strip() else "OSRM"
        raw_routes = get_routes(origin, destination)
        if not raw_routes:
            raise PlanError("The routing service did not return any usable routes.")
        departure = datetime.fromisoformat(departure_iso.replace("Z", "+00:00"))
        if departure.tzinfo is None:
            departure = departure.replace(tzinfo=timezone.utc)
        routes = []
        for index, raw in enumerate(raw_routes):
            points = sample_line(raw["coordinates"], spacing_miles)
            routes.append({"id": f"route-{index + 1}", "name": f"Route {index + 1}", "coordinates": raw["coordinates"], "distance_miles": round(raw["distance"], 1), "duration_seconds": int(raw["duration"]), "checkpoints": points})
        all_points = [point for route in routes for point in route["checkpoints"]]
        provider = "Open-Meteo"
        weather_data = fetch_weather(all_points)
        if len(weather_data) != len(all_points):
            raise PlanError("The weather service did not return data for every route checkpoint. Please try again.")
        cursor = 0
        for route in routes:
            for point in route["checkpoints"]:
                weather = weather_data[cursor] if cursor < len(weather_data) else {}
                cursor += 1
                eta = departure.timestamp() + route["duration_seconds"] * (point["mile"] / max(route["distance_miles"], 0.1))
                hourly = weather.get("hourly", {})
                times = hourly.get("time", [])
                if not times:
                    raise PlanError("The weather service returned no forecast hours for this route.")
                forecast_timestamps = [datetime.fromisoformat(value).replace(tzinfo=timezone.utc).timestamp() for value in times]
                if eta < forecast_timestamps[0] or eta > forecast_timestamps[-1]:
                    raise PlanError("Weather forecasts are available for the next 7 days only. Choose a departure date within that forecast window.")
                nearest = min(range(len(times)), key=lambda i: abs(forecast_timestamps[i] - eta))

                def value_at(name: str, index: int, default: float = 0.0) -> float:
                    values = hourly.get(name, [])
                    return float(values[index] if index < len(values) and values[index] is not None else default)

                wind = value_at("wind_speed_10m", nearest)
                gust = value_at("wind_gusts_10m", nearest)
                rain = value_at("rain", nearest) / 25.4
                snow = value_at("snowfall", nearest) / 2.54
                temperature = value_at("temperature_2m", nearest, 99)
                snow_depth = value_at("snow_depth", nearest) * 39.3701
                precip_probability = value_at("precipitation_probability", nearest)
                weather_code = int(value_at("weather_code", nearest, -1))
                visibility = value_at("visibility", nearest, 999999)
                elevation = float(weather.get("elevation") or 0)
                forecast = []
                for i, timestamp in enumerate(times):
                    fw = value_at("wind_speed_10m", i)
                    fg = value_at("wind_gusts_10m", i)
                    fr = value_at("rain", i) / 25.4
                    fs = value_at("snowfall", i) / 2.54
                    ft = value_at("temperature_2m", i, 99)
                    fd = value_at("snow_depth", i) * 39.3701
                    fp = value_at("precipitation_probability", i)
                    fc = int(value_at("weather_code", i, -1))
                    fv = value_at("visibility", i, 999999)
                    alerts = condition_alerts(ft, fr, fs, fd, fc, fv, fp)
                    forecast.append({"time": timestamp + "Z", "wind_mph": round(fw, 1), "wind_gust_mph": round(fg, 1), "rain_in_hr": round(fr, 3), "snow_in_hr": round(fs, 2), "temperature_c": round(ft, 1), "snow_depth_in": round(fd, 1), "elevation_m": round(elevation), "precipitation_probability": round(fp), "weather_code": fc, "visibility_m": round(fv), "alerts": alerts, "risk": classify_weather(fw, fr, fs, load_lb)})
                alerts = condition_alerts(temperature, rain, snow, snow_depth, weather_code, visibility, precip_probability)
                point.update({"eta": datetime.fromtimestamp(eta, timezone.utc).isoformat(), "weather": {"wind_mph": round(wind, 1), "wind_gust_mph": round(gust, 1), "rain_in_hr": round(rain, 3), "snow_in_hr": round(snow, 2), "temperature_c": round(temperature, 1), "snow_depth_in": round(snow_depth, 1), "elevation_m": round(elevation), "precipitation_probability": round(precip_probability), "weather_code": weather_code, "visibility_m": round(visibility)}, "alerts": alerts, "risk": classify_weather(wind, rain, snow, load_lb), "forecast": forecast})
            route["summary"] = {"severe_miles": round(sum(p["segment_miles"] for p in route["checkpoints"] if p["risk"] in ("Severe", "No Travel")), 1), "high_miles": round(sum(p["segment_miles"] for p in route["checkpoints"] if p["risk"] == "High"), 1), "winter_watch_miles": round(sum(p["segment_miles"] for p in route["checkpoints"] if p["alerts"]), 1), "average_risk": round(sum({"Low": 1, "Moderate": 2, "High": 3, "Severe": 4, "No Travel": 5}[p["risk"]] for p in route["checkpoints"]) / max(1, len(route["checkpoints"])), 2)}
        routes.sort(key=score_route)
        routes[0]["recommended"] = True
        routes[0]["recommendation_reason"] = "Best score by severe miles, high-risk miles, average risk, then travel time."
        return {"routes": routes, "recommended_route_id": routes[0]["id"], "route_count": len(routes), "requested_route_count": 3, "route_provider": route_provider, "weather_provider": "Open-Meteo", "forecast_start": departure.isoformat(), "forecast_hours": 48, "map_center": [(origin[1] + destination[1]) / 2, (origin[0] + destination[0]) / 2]}
    except requests.RequestException as exc:
        status = exc.response.status_code if exc.response is not None else None
        logger.warning(
            "%s request failed (%s%s)",
            provider,
            type(exc).__name__,
            f", HTTP {status}" if status else "",
        )
        raise PlanError("A map or weather service is temporarily unavailable. Please try again.") from exc


def condition_alerts(temperature_c: float, rain_in_hr: float, snow_in_hr: float, snow_depth_in: float, weather_code: int, visibility_m: float, precipitation_probability: float) -> list[str]:
    alerts = []
    if weather_code in (56, 57, 66, 67) or (temperature_c <= 1 and rain_in_hr >= 0.01):
        alerts.append("Potential icing")
    if snow_in_hr > 0 or snow_depth_in >= 0.4 or weather_code in (71, 73, 75, 77, 85, 86):
        alerts.append("Snow conditions")
    elif temperature_c <= 2 and precipitation_probability >= 30:
        alerts.append("Wintry precipitation possible")
    if visibility_m < 1000 or weather_code in (45, 48):
        alerts.append("Low visibility")
    return alerts
