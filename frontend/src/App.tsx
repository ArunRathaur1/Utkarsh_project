import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { PlanResponse, Risk } from './types/api'
import { riskColors } from './constants'
import RouteCard from './components/RouteCard'
import RouteMap from './components/RouteMap'
import PlaceInput from './components/PlaceInput'

const API = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
function dateLocal() {
  const d = new Date(Date.now() + 60 * 60 * 1000)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)
  return `${hours} hr ${minutes} min`
}

const riskScore: Record<Risk, number> = { Low: 1, Moderate: 2, High: 3, Severe: 4, 'No Travel': 5 }

function riskSummary(route: NonNullable<PlanResponse['routes'][number]> | undefined, timestamp: number) {
  if (!route) return { severeMiles: 0, highMiles: 0, averageRisk: 0 }
  let severeMiles = 0
  let highMiles = 0
  let weightedRisk = 0
  let totalMiles = 0
  route.checkpoints.forEach(point => {
    const forecast = point.forecast.length
      ? point.forecast.reduce((best, item) => Math.abs(Date.parse(item.time) - timestamp) < Math.abs(Date.parse(best.time) - timestamp) ? item : best)
      : { risk: point.risk }
    const miles = point.segment_miles
    if (forecast.risk === 'Severe' || forecast.risk === 'No Travel') severeMiles += miles
    if (forecast.risk === 'High') highMiles += miles
    weightedRisk += riskScore[forecast.risk] * miles
    totalMiles += miles
  })
  return { severeMiles: Math.round(severeMiles * 10) / 10, highMiles: Math.round(highMiles * 10) / 10, averageRisk: totalMiles ? Math.round(weightedRisk / totalMiles * 100) / 100 : 0 }
}

function App() {
  const [origin, setOrigin] = useState('Chicago, IL')
  const [destination, setDestination] = useState('Nashville, TN')
  const [departure, setDeparture] = useState(dateLocal())
  const [load, setLoad] = useState('38000')
  const [spacing, setSpacing] = useState(25)
  const [plan, setPlan] = useState<PlanResponse | null>(null)
  const [activeRoute, setActiveRoute] = useState('')
  const [forecastHour, setForecastHour] = useState(0)
  const [basemap, setBasemap] = useState<'street' | 'satellite'>('street')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const selected = plan?.routes.find(route => route.id === activeRoute) || plan?.routes[0]
  const forecastTime = useMemo(() => plan ? Date.parse(plan.forecast_start) + forecastHour * 3600000 : Date.now(), [plan, forecastHour])
  const currentRiskSummary = useMemo(() => riskSummary(selected, forecastTime), [selected, forecastTime])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${API}/api/plan/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin, destination, departure: new Date(departure).toISOString(), load_lb: Number(load), spacing_miles: spacing }),
      })
      const contentType = response.headers.get('content-type') || ''
      if (!contentType.includes('application/json')) {
        if (response.status >= 500) throw new Error('The backend returned a server error. Check the backend terminal for details and restart it after applying the latest setup.')
        throw new Error(`The backend returned a non-JSON response (HTTP ${response.status}). Check that Django is running at ${API}.`)
      }
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not plan this trip.')
      setPlan(result)
      setActiveRoute(result.recommended_route_id)
      setForecastHour(0)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect to the server.')
    } finally {
      setLoading(false)
    }
  }

  const shownRoutes = plan?.routes || []
  return <main className="app-shell">
    <header className="topbar">
      <div className="brand-mark">CR</div>
      <div className="brand-name">ClearRoute <span>FREIGHT WEATHER</span></div>
      <div className="topbar-right"><i className="status-dot" /> Weather services <b>●</b></div>
    </header>
    <div className="workspace">
      <aside className="sidebar">
        <div className="eyebrow">ROUTE PLANNER</div>
        <h1>Plan a safer trip.</h1>
        <p className="subhead">Compare routes using conditions your truck will meet along the way.</p>
        <form onSubmit={submit} className="trip-form">
          <label>Starting point<PlaceInput value={origin} onChange={setOrigin} placeholder="City, address, or ZIP" marker="start-pin" /></label>
          <label>Destination<PlaceInput value={destination} onChange={setDestination} placeholder="City, address, or ZIP" marker="end-pin" /></label>
          <div className="field-row">
            <label>Depart at<input required type="datetime-local" value={departure} onChange={e => setDeparture(e.target.value)} /></label>
            <label>Load weight <span className="unit-label">lb</span><input required type="number" min="0" value={load} onChange={e => setLoad(e.target.value)} /></label>
          </div>
          <label>Weather checkpoints <span className="unit-label">miles apart</span>
            <div className="segmented">{[10, 25, 50].map(n => <button type="button" key={n} onClick={() => setSpacing(n)} className={spacing === n ? 'chosen' : ''}>{n} mi</button>)}</div>
          </label>
          <button className="primary-button" type="submit" disabled={loading}>{loading ? <><span className="spinner" /> Finding safe routes…</> : <>Compare routes <span>→</span></>}</button>
          {error && <div className="error-box">{error}</div>}
        </form>
        <div className="risk-legend"><div className="legend-title">WEATHER RISK KEY</div>{(['Low', 'Moderate', 'High', 'Severe', 'No Travel'] as Risk[]).map(risk => <div className="legend-item" key={risk}><i style={{ background: riskColors[risk] }} />{risk}</div>)}</div>
        {shownRoutes.length > 0 && <section className="routes-section">
          <div className="section-heading"><span>YOUR ROUTES</span><span>{shownRoutes.length} / 3 FOUND</span></div>
          {shownRoutes.length < 3 && <p className="route-count-note">{plan?.route_provider} found {shownRoutes.length} distinct route{shownRoutes.length === 1 ? '' : 's'} here. It requests up to three; the road network may not offer three alternatives.</p>}
          {shownRoutes.map((route, i) => <RouteCard key={route.id} route={route} index={i} active={selected?.id === route.id} totalRoutes={shownRoutes.length} onClick={() => setActiveRoute(route.id)} />)}
        </section>}
        <div className="side-note">{plan?.route_provider === 'Public OSRM' && <>Public OSRM routes are for standard driving and do not include truck restrictions. Add an OpenRouteService key to enable its truck profile. </>}Assessment risk uses forecast wind, rain, snowfall, and load weight. Winter alerts flag possible snow, icing, and low visibility; they are not road-condition reports.</div>
      </aside>

      <section className="map-panel">
        <div className="map-heading">
          <div><div className="eyebrow">LIVE TRIP CONDITIONS</div><strong>{selected ? `${selected.distance_miles} mi route` : 'Your route at a glance'}</strong><span>{selected ? ` · ${duration(selected.duration_seconds)}` : 'Enter your trip details to compare route options.'}</span></div>
          {selected && <div className="recommend-badge"><span>✦</span> {shownRoutes.length === 1 ? 'ONLY ROUTE FOUND' : selected.recommended ? 'SAFEST MATCH' : 'ROUTE OPTION'}</div>}
        </div>
        <div className="map-wrap">
          <RouteMap plan={plan} selected={selected} forecastTime={forecastTime} basemap={basemap} />
          {!plan && <div className="map-empty"><div className="empty-icon">⌖</div><b>Your trip map will appear here</b><span>Enter a starting point and destination to get started.</span></div>}
          {selected && <div className="map-controls"><button type="button" title="Zoom in" onClick={() => document.querySelector('.leaflet-container')?.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 }))}>+</button><button type="button" title="Zoom out" onClick={() => document.querySelector('.leaflet-container')?.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }))}>−</button></div>}
          <div className="basemap-switch" role="group" aria-label="Map style">
            <button type="button" className={basemap === 'street' ? 'selected' : ''} onClick={() => setBasemap('street')}>Street</button>
            <button type="button" className={basemap === 'satellite' ? 'selected' : ''} onClick={() => setBasemap('satellite')}>Satellite</button>
          </div>
        </div>
        {plan && <div className="forecast-panel">
          <div className="forecast-top"><div><div className="eyebrow">WEATHER HEATMAP</div><strong>Corridor risk forecast · {forecastHour === 0 ? 'departure' : `+${forecastHour} hours`}</strong></div><div className="forecast-time">{new Date(forecastTime).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric' })}</div></div>
          <div className="slider-row"><span>Depart</span><input aria-label="Forecast hour" type="range" min="0" max="48" value={forecastHour} onChange={e => setForecastHour(Number(e.target.value))} /><span>+48 hr</span></div>
          <div className="slider-labels"><span>Depart</span><span>+12 hr</span><span>+24 hr</span><span>+36 hr</span><span>+48 hr</span></div>
        </div>}
      </section>
      {selected && <footer className="bottom-summary"><div><span className="summary-icon">✦</span><div><small>{shownRoutes.length === 1 ? 'ONLY ROUTE FOUND' : selected.recommended ? 'RECOMMENDED ROUTE' : 'SELECTED ROUTE'} · {forecastHour === 0 ? 'DEPARTURE' : `+${forecastHour} HR FORECAST`}</small><b>{selected.name} <span>· {selected.distance_miles} mi · {duration(selected.duration_seconds)}</span></b></div></div><div className="summary-stat"><small>SEVERE / NO TRAVEL</small><b>{currentRiskSummary.severeMiles} mi</b></div><div className="summary-stat"><small>HIGH RISK</small><b>{currentRiskSummary.highMiles} mi</b></div><div className="summary-stat"><small>AVERAGE RISK</small><b>{currentRiskSummary.averageRisk} / 5</b></div></footer>}
    </div>
  </main>
}

export default App
