import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Icon } from './Icons'
import { StationBadge } from './StationBadge'
import { connections, edges, modes, stationIds, stationServices } from './network'

export type MapTool = 'layers' | 'inspector'

export function MapToolbar({ tool, setTool, mask, toggle, selected, inspect, moving, destinations, selectStation }: {
  tool: MapTool | null; setTool: (tool: MapTool | null) => void
  mask: number; toggle: (bit: number) => void; selected: number; inspect: (id: number) => void
  moving: boolean; destinations: ReturnType<typeof connections>; selectStation: (id: number) => void
}) {
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const tools = useRef<HTMLDivElement>(null)
  const neighbors = connections(selected)

  useEffect(() => {
    if (!tool) return
    const dismiss = (e: PointerEvent) => {
      if (tools.current?.contains(e.target as Node)) return
      if (tool === 'inspector' && e.target instanceof Element && e.target.closest('.board')) return
      setTool(null)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      tools.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
      setTool(null)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [tool, setTool])
  function search(event: FormEvent) {
    event.preventDefault()
    const id = Number(query.trim())
    if (!/^\d+$/.test(query.trim()) || !stationIds.includes(id)) {
      setError('Enter a station number from 1 to 199.')
      return
    }
    setError('')
    inspect(id)
    setQuery('')
  }
  const visible = edges.filter(({ mask: route }) => mask & route).length
  return <div className="atlas-bar">
    <h1>London transport map</h1>
    <div className="atlas-controls" ref={tools}>
      {(['inspector', 'layers'] as const).map(item =>
        <button key={item} className="atlas-trigger" aria-expanded={tool === item}
          aria-controls={tool === item ? 'map-panel' : undefined}
          aria-label={item === 'layers' ? 'Map settings' : 'Station inspector'}
          onClick={() => setTool(tool === item ? null : item)}>
          <Icon name={item === 'layers' ? 'layers' : 'search'} size={16}/>
          <span>{item === 'layers' ? 'Settings' : 'Inspect'}</span>
        </button>)}
      {tool && <div className="atlas-popover" id="map-panel">
          {tool === 'layers' ? <section className="layers">
            <h2><Icon name="layers"/>Transport layers</h2>
            <div className="layer-list">{modes.map(mode => {
              const enabled = !!(mask & mode.bit)
              return <button key={mode.bit} className={'layer' + (enabled ? '' : ' off')}
                aria-pressed={enabled} onClick={() => toggle(mode.bit)}
                style={{ '--mode': mode.color } as CSSProperties}>
                <span className="mode-icon"><Icon name={mode.name}/></span>
                <span>{mode.name}</span>
                <span className="toggle" aria-hidden="true"><i/></span>
              </button>
            })}</div>
            <p className="visible-count" aria-live="polite">{stationIds.length} stations · {visible} of {edges.length} connections visible</p>
          </section> : <section className="inspector">
            <h2><Icon name="pin"/>Station inspector</h2>
            <form onSubmit={search}>
              <input aria-label="Find station by number" inputMode="numeric" placeholder="Find station by number" value={query}
                onChange={event => { setQuery(event.target.value); setError('') }}/>
              <button aria-label="Find station" title="Find station"><Icon name="search" size={17}/></button>
            </form>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="station-head" aria-live="polite">
              <svg className="inspector-badge" viewBox="-16 -16 32 32" aria-hidden="true">
                <StationBadge id={selected} services={stationServices.get(selected)!}/>
              </svg>
              <div><h3>Station {selected}</h3><span>{moving ? destinations.length + ' available destinations' : neighbors.length + ' direct connections'}</span></div>
            </div>
            <div className="connections">{modes.map(mode => {
              const stops = (moving ? destinations : neighbors).filter(n => n.mask & mode.bit)
              if (!stops.length) return null
              return <div key={mode.bit} className="connection-row" style={{ '--mode': mode.color } as CSSProperties}>
                <span className="service"><Icon name={mode.name} size={16}/>{mode.name}</span>
                <div>{stops.map(n => <button key={n.id} aria-label={`${moving ? 'Move to' : 'Inspect'} station ${n.id} via ${mode.name}`}
                  onClick={() => moving ? selectStation(n.id) : inspect(n.id)}>{n.id}</button>)}</div>
              </div>
            })}</div>
          </section>}
      </div>}
    </div>
  </div>
}
