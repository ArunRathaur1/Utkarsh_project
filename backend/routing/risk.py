"""Weather classification and route ranking for the assessment rules."""

RISK_SCORE = {"Low": 1, "Moderate": 2, "High": 3, "Severe": 4, "No Travel": 5}


def classify_weather(wind_mph: float, rain_in_hr: float, snow_in_hr: float, load_lb: float) -> str:
    levels = []
    if wind_mph >= 55 or (45 <= wind_mph < 55 and load_lb > 30_000):
        return "No Travel"
    if wind_mph >= 35 and load_lb > 40_000:
        return "Severe"
    if wind_mph >= 45:
        levels.append("Severe")
    elif wind_mph >= 35:
        levels.append("High")
    elif wind_mph >= 25:
        levels.append("Moderate")
    else:
        levels.append("Low")

    for value, thresholds in (
        (rain_in_hr, (0.10, 0.25, 0.50, 1.00)),
        (snow_in_hr, (0.5, 1.0, 2.0, 3.0)),
    ):
        if value > thresholds[3]:
            levels.append("No Travel")
        elif value >= thresholds[2]:
            levels.append("Severe")
        elif value >= thresholds[1]:
            levels.append("High")
        elif value >= thresholds[0]:
            levels.append("Moderate")
        else:
            levels.append("Low")
    return max(levels, key=lambda item: RISK_SCORE[item])


def score_route(route: dict) -> tuple:
    checkpoints = route["checkpoints"]
    severe_miles = sum(point["segment_miles"] for point in checkpoints if point["risk"] in ("Severe", "No Travel"))
    high_miles = sum(point["segment_miles"] for point in checkpoints if point["risk"] == "High")
    average_risk = sum(RISK_SCORE[point["risk"]] for point in checkpoints) / max(len(checkpoints), 1)
    return (severe_miles, high_miles, average_risk, route["duration_seconds"])
