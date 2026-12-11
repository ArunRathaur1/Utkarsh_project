export type Risk = 'Low' | 'Moderate' | 'High' | 'Severe' | 'No Travel'

export interface Weather {
  wind_mph: number
  wind_gust_mph: number
  rain_in_hr: number
  snow_in_hr: number
  temperature_c: number
  snow_depth_in: number
  elevation_m: number
  precipitation_probability: number
  weather_code: number
  visibility_m: number
}

export interface Forecast extends Weather {
  time: string
  risk: Risk
  alerts: string[]
}

export interface Checkpoint {
  location: [number, number]
  mile: number
  segment_miles: number
  eta: string
  weather: Weather
  risk: Risk
  alerts: string[]
  forecast: Forecast[]
}

export interface RouteSummary {
  severe_miles: number
  high_miles: number
  winter_watch_miles: number
  average_risk: number
}

export interface RouteOption {
  id: string
  name: string
  coordinates: [number, number][]
  distance_miles: number
  duration_seconds: number
  checkpoints: Checkpoint[]
  summary: RouteSummary
  recommended?: boolean
}

export interface PlanResponse {
  routes: RouteOption[]
  recommended_route_id: string
  forecast_start: string
  forecast_hours: number
  route_count: number
  requested_route_count: number
  route_provider: string
  map_center: [number, number]
}
