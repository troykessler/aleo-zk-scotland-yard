import { useState, type CSSProperties, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Board, useMapCamera } from './map/Board'
import { StationBadge } from './map/StationBadge'
import { Icon } from './map/Icons'
import { PlayerPiece, pieces, pieceRoles, type Piece, type Positions } from './map/PlayerPiece'
import { connections, edges, modes, stationIds, stationServices } from './map/network'
import './style.css'

function Brand() {
  return <header className="topbar"><div className="topbar-inner">
    <div className="brand"><svg aria-hidden="true" width="38" height="38" viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="13" fill="none" stroke="#e9b957" strokeWidth="5"/>
      <path d="M1 17h38v6H1z" fill="#e9b957"/><path d="M5 20h30" stroke="#193337" strokeWidth="1.5"/>
    </svg>Scotland Yard</div>
    <div className="preview-label"><span className="preview-dot"/>Map preview</div>
  </div></header>
}

function App() {
  const [mask, setMask] = useState(15)
  const [positions, setPositions] = useState<Positions>({ misterX: 34, detective: 112 })
  const [moving, setMoving] = useState<Piece | null>(null)
  const [selected, setSelected] = useState(34)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const { camera, moveCamera, showStation } = useMapCamera()
  const neighbors = connections(selected)
  const destinations = moving ? connections(positions[moving])
    .map(stop => ({ ...stop, mask: stop.mask & mask & pieces[moving].services }))
    .filter(stop => stop.mask && !Object.values(positions).includes(stop.id)) : []
  function choosePiece(role: Piece) {
    setMoving(current => current === role ? null : role)
    setSelected(positions[role])
    setError('')
    showStation(positions[role])
  }
  function selectStation(id: number) {
    const occupant = pieceRoles.find(role => positions[role] === id)
    if (occupant) return choosePiece(occupant)
    if (moving) {
      if (!destinations.some(stop => stop.id === id)) return
      setPositions(current => ({ ...current, [moving]: id }))
      showStation(id)
    }
    setSelected(id)
    setError('')
  }
  function inspect(id: number) {
    setMoving(null)
    setSelected(id)
    setError('')
    showStation(id)
  }
  function search(event: FormEvent) {
    event.preventDefault()
    const id = Number(query.trim())
    if (!/^\d+$/.test(query.trim()) || !stationIds.includes(id)) {
      setError('Enter a station number from 1 to 199.')
      return
    }
    inspect(id)
    setQuery('')
  }
  const visible = edges.filter(({ mask: route }) => mask & route).length
  return <>
    <Brand/>
    <main>
      <div className="heading">
        <h1>London transport map</h1>
        <div className="stats">
          <span><b>{stationIds.length}</b> stations</span><i/>
          <span><b>{edges.length}</b> connections</span>
        </div>
      </div>
      <div className="workspace">
        <Board mask={mask} camera={camera} moveCamera={moveCamera} selected={selected}
          positions={positions} moving={moving} moves={destinations} select={selectStation}/>
        <aside>
          <section className="piece-panel">
            <h2>Mr. X’s view</h2>
            <div className="piece-list">{pieceRoles.map(role =>
              <button key={role} aria-pressed={moving === role} onClick={() => choosePiece(role)}>
                <svg viewBox="-15 -15 30 35" aria-hidden="true"><PlayerPiece role={role}/></svg>
                <span>{pieces[role].name}</span><small>Station {positions[role]}</small>
              </button>)}</div>
            <p className="piece-help" aria-live="polite">{moving
              ? (destinations.length ? 'Choose a highlighted station to move ' + pieces[moving].name + '.' : 'No destinations on the visible routes.')
              : 'Select a piece to see where it can move.'}</p>
            {moving && <button className="finish-moving" onClick={() => setMoving(null)}>Done moving</button>}
          </section>
          <section className="layers">
            <h2><Icon name="layers"/>Transport layers</h2>
            <div className="layer-list">{modes.map(mode => {
              const enabled = !!(mask & mode.bit)
              return <button key={mode.bit} className={'layer' + (enabled ? '' : ' off')}
                aria-pressed={enabled} onClick={() => setMask(current => current ^ mode.bit)}
                style={{ '--mode': mode.color } as CSSProperties}>
                <span className="mode-icon"><Icon name={mode.name}/></span>
                <span>{mode.name}</span>
                <span className="toggle" aria-hidden="true"><i/></span>
              </button>
            })}</div>
            <p className="visible-count" aria-live="polite">{visible} of {edges.length} connections visible</p>
          </section>
          <section className="inspector">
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
          </section>
        </aside>
      </div>
      <footer><span>Station positions from <a href="https://github.com/AlexElvers/scotland-yard-data">frog32 and Alex Elvers</a></span></footer>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
