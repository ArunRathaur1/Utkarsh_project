import { useEffect, useState } from 'react'

const API = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
type Suggestion = { label: string; latitude: number; longitude: number }

export default function PlaceInput({ value, onChange, placeholder, marker }: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  marker: 'start-pin' | 'end-pin'
}) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    const query = value.trim()
    if (query.length < 2 || !open) {
      setSuggestions([])
      setSearching(false)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearching(true)
      try {
        const response = await fetch(`${API}/api/places/?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not search places')
        setSuggestions(data.suggestions || [])
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setSuggestions([])
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 350)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [value, open])

  function choose(suggestion: Suggestion) {
    onChange(suggestion.label)
    setSuggestions([])
    setOpen(false)
  }

  return <div className="place-autocomplete">
    <div className="input-wrap">
      <span className={`pin ${marker}`}>●</span>
      <input required value={value} onChange={event => onChange(event.target.value)} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 120)} placeholder={placeholder} autoComplete="off" aria-autocomplete="list" aria-expanded={open && suggestions.length > 0} />
    </div>
    {open && value.trim().length >= 2 && (suggestions.length > 0 || searching) && <div className="suggestion-list" role="listbox">
      {suggestions.map((suggestion, index) => <button type="button" role="option" aria-selected="false" className="suggestion-option" key={`${suggestion.longitude}-${suggestion.latitude}-${index}`} onMouseDown={event => event.preventDefault()} onClick={() => choose(suggestion)}>
        <span className="suggestion-marker">⌖</span><span>{suggestion.label}</span>
      </button>)}
      {searching && suggestions.length === 0 && <div className="suggestion-empty">Searching places…</div>}
    </div>}
  </div>
}
