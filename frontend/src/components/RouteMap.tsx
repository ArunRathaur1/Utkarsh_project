import { Fragment, useEffect } from 'react'
import { MapContainer, TileLayer, Polyline, Circle, CircleMarker, Popup, useMap } from 'react-leaflet'
import type { LatLngBoundsExpression } from 'leaflet'
import { riskColors, routeColors } from '../constants'
import type { Checkpoint, PlanResponse, RouteOption } from '../types/api'

function MapFit({ route }: { route?: RouteOption }) {
  const map = useMap()
  useEffect(() => {
    if (!route?.coordinates.length) return
    const points = route.coordinates.map(([lon, lat]) => [lat, lon] as [number, number])
    map.fitBounds(points as LatLngBoundsExpression, { paddingTopLeft: [45, 45], paddingBottomRight: [45, 105], maxZoom: 7 })
  }, [map, route])
  return null
}

function conditionAt(point: Checkpoint, timestamp: number) {
  if (!point.forecast.length) return { risk: point.risk, weather: point.weather, alerts: point.alerts }
  const weather = point.forecast.reduce((best, item) => Math.abs(Date.parse(item.time) - timestamp) < Math.abs(Date.parse(best.time) - timestamp) ? item : best)
  return { risk: weather.risk, weather, alerts: weather.alerts }
}

export default function RouteMap({ plan, selected, forecastTime, basemap }: { plan: PlanResponse | null, selected?: RouteOption, forecastTime: number, basemap: 'street' | 'satellite' }) {
  const routes = plan?.routes || []
  const center = plan?.map_center || [39.3, -89.3]
  return <MapContainer center={center as [number, number]} zoom={5} scrollWheelZoom className="map">
    {basemap === 'street'
      ? <TileLayer key="street" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      : <TileLayer key="satellite" attribution='Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community' url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />}
    {selected?.checkpoints.map((point, i) => {
      const condition = conditionAt(point, forecastTime)
      const spacing = point.segment_miles || selected.checkpoints[i - 1]?.segment_miles || 10
      const radius = Math.max(1500, spacing * 804)
      return <Circle key={`${selected.id}-heat-${i}`} center={[point.location[1], point.location[0]]} radius={radius} interactive={false} pathOptions={{ color: riskColors[condition.risk], weight: 0, fillColor: riskColors[condition.risk], fillOpacity: 0.16 }} />
    })}
    {routes.filter(route => route.id !== selected?.id).map(route => <Polyline key={route.id} positions={route.coordinates.map(([lon, lat]) => [lat, lon])} pathOptions={{ color: routeColors[routes.indexOf(route) % 3], weight: 3, opacity: 0.55, dashArray: '8 8' }} />)}
    {selected && selected.checkpoints.slice(1).map((point, i) => {
      const previous = selected.checkpoints[i]
      const condition = conditionAt(previous, forecastTime)
      return <Polyline key={`${selected.id}-risk-${i}`} positions={[[previous.location[1], previous.location[0]], [point.location[1], point.location[0]]]} pathOptions={{ color: riskColors[condition.risk], weight: 8, opacity: 0.9, lineCap: 'round' }} />
    })}
    {routes.flatMap(route => route.checkpoints.map((point, i) => {
      const condition = conditionAt(point, forecastTime)
      const isSelected = route.id === selected?.id
      const isEndpoint = i === 0 || i === route.checkpoints.length - 1
      const eta = new Date(point.eta)
      return <Fragment key={`${route.id}-${i}`}>
        {isSelected && <CircleMarker center={[point.location[1], point.location[0]]} radius={isEndpoint ? 8 : 6} interactive={false} pathOptions={{ color: 'white', weight: 1, fillColor: riskColors[condition.risk], fillOpacity: 1 }} />}
        <CircleMarker center={[point.location[1], point.location[0]]} radius={isSelected ? (isEndpoint ? 6 : 4) : 3} pathOptions={{ color: isSelected ? '#fff' : routeColors[routes.indexOf(route)], weight: isSelected ? 2 : 1, fillColor: riskColors[condition.risk], fillOpacity: isSelected ? 1 : 0.9 }}><Popup><b>{route.name} · {isEndpoint ? (i === 0 ? 'Start' : 'Destination') : `Checkpoint, mile ${point.mile}`}</b><br />Risk: <b>{condition.risk}</b><br />Wind {condition.weather.wind_mph} mph · gusts {condition.weather.wind_gust_mph} mph<br />Rain {condition.weather.rain_in_hr} in/hr · snowfall {condition.weather.snow_in_hr} in/hr<br />Precipitation chance {condition.weather.precipitation_probability}%<br />Temperature {condition.weather.temperature_c}°C · snow cover {condition.weather.snow_depth_in} in<br />Visibility {Math.round(condition.weather.visibility_m / 100) / 10} km<br />{condition.alerts.length > 0 && <><b>Weather watch:</b> {condition.alerts.join(', ')}<br /></>}Truck ETA {eta.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Popup></CircleMarker>
      </Fragment>
    }))}
    <MapFit route={selected} />
  </MapContainer>
}
