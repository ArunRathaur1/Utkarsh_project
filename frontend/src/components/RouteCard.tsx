import { riskColors, routeColors } from '../constants'
import type { Risk, RouteOption } from '../types/api'

const riskRank: Record<Risk, number> = { Low: 0, Moderate: 1, High: 2, Severe: 3, 'No Travel': 4 }

function duration(seconds: number) {
  return `${Math.floor(seconds / 3600)} hr ${Math.round((seconds % 3600) / 60)} min`
}

export default function RouteCard({ route, index, active, totalRoutes, onClick }: { route: RouteOption, index: number, active: boolean, totalRoutes: number, onClick: () => void }) {
  const predominant = route.checkpoints.reduce<Risk>((worst, point) => riskRank[point.risk] > riskRank[worst] ? point.risk : worst, 'Low')
  const alertMiles = new Map<string, number>()
  route.checkpoints.forEach(point => point.alerts.forEach(alert => alertMiles.set(alert, (alertMiles.get(alert) || 0) + point.segment_miles)))
  const alertSummary = [...alertMiles.entries()].sort((a, b) => b[1] - a[1]).map(([alert, miles]) => `${alert} ${miles.toFixed(0)} mi`)
  return <button className={`route-card ${active ? 'active' : ''}`} onClick={onClick} type="button">
    <div className="route-card-top"><span className="route-line" style={{ background: routeColors[index % 3] }} /><b>{route.name}</b>{route.recommended && <span className="best-tag">{totalRoutes === 1 ? 'ONLY ROUTE' : 'BEST MATCH'}</span>}<span className="route-arrow">↗</span></div>
    <div className="route-metrics"><b>{route.distance_miles} <small>mi</small></b><span>{duration(route.duration_seconds)}</span></div>
    <div className="route-risk"><span className="risk-pill" style={{ color: riskColors[predominant], background: `${riskColors[predominant]}18` }}>● {predominant} threshold risk</span><span>{route.checkpoints.length} stops</span></div>
    <div className="route-summary-line">Severe {route.summary.severe_miles} mi · High {route.summary.high_miles} mi · Avg {route.summary.average_risk}/5</div>
    {route.summary.winter_watch_miles > 0 && <div className="route-winter-watch"><b>⚠ Weather watch · {route.summary.winter_watch_miles} mi</b><span>{alertSummary.join(' · ')}</span></div>}
  </button>
}
