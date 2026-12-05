import { useId, useMemo, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { connections, modes, stationIds, stationServices } from './network'
import { ferryLayer, landLayers, routeForMove, surfaceStreets } from './routeGeometry'
import { StationBadge } from './StationBadge'
import london from './london.svg'
import { stationPositions } from './stations'
import { Icon } from './Icons'
import { PlayerPiece, pieces, placePins, type Piece, type PlacedPiece } from './PlayerPiece'

const W = 1220, H = 870
const zoomSteps = [1, 1.5, 2, 3, 4]
type Camera = { x: number; y: number; level: number }
const wholeMap: Camera = { x: 600, y: 425, level: 0 }

function clampCamera(x: number, y: number, level: number): Camera {
  const scale = zoomSteps[level]
  const boundX = W / 2 * (1 - 1 / scale)
  const boundY = H / 2 * (1 - 1 / scale)
  return {
    x: Math.max(600 - boundX, Math.min(600 + boundX, x)),
    y: Math.max(425 - boundY, Math.min(425 + boundY, y)), level,
  }
}

function stationAt(element: Element | null) {
  const target = element?.closest<SVGGElement>('[data-station], [data-piece-station]')
  return target ? Number(target.dataset.station ?? target.dataset.pieceStation) : null
}

export type PlannedRoute = { from: number; to: number; ticket: number }
export function Board({ mask, selected, select, camera, moveCamera, positions, moving, moves, toolbar, hint, starts, plans = [], planRole = 'detective', onDetective, activeDetective, onBlank, showSelected = true }: {
  mask: number; selected: number; select: (id: number) => void
  plans?: PlannedRoute[]; planRole?: Piece; onDetective?: (index: number) => void; activeDetective?: number | null; showSelected?: boolean; onBlank?: () => void
  camera: Camera; moveCamera: (camera: Camera) => void
  toolbar: ReactNode; hint?: string; positions: PlacedPiece[]; starts?: number[]; moving: Piece | null; moves: ReturnType<typeof connections>
}) {
  const mapId = useId()
  const pins = useMemo(() => placePins(positions), [positions])
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ clientX: number; clientY: number; camera: Camera; moved: boolean } | null>(null)
  const [panning, setPanning] = useState(false)
  const [hovered, setHovered] = useState<number | null>(null)
  const originId = moving ? selected : null
  const destinations = new Map((moving ? moves : []).filter(edge => edge.mask & mask).map(edge => [edge.id, edge.mask & mask]))
  const availableRoutes = Array.from(destinations, ([to, ticket]) => ({from: selected, to, ticket}))
    .filter(edge => !plans.some(plan => plan.from === edge.from && plan.to === edge.to))
  const highlighted = [...availableRoutes, ...plans]
  const hoveredPlan = plans.some(plan => plan.from === originId && plan.to === hovered)
  const ink = pieces[moving ?? planRole].color
  const scale = zoomSteps[camera.level]
  const zoom = (level: number) => {
    const [x, y] = stationPositions[selected]
    moveCamera(clampCamera(camera.level === 0 ? x : camera.x, camera.level === 0 ? y : camera.y, level))
  }

  function pointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || !e.isPrimary) return
    drag.current = { clientX: e.clientX, clientY: e.clientY, camera, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function pointerMove(e: PointerEvent<SVGSVGElement>) {
    const start = drag.current
    if (!start || !e.isPrimary) return
    const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY
    if (Math.hypot(dx, dy) < 4 && !start.moved) return
    start.moved = true
    setHovered(null)
    if (scale === 1) return
    setPanning(true)
    const unit = svg.current!.getScreenCTM()!.a
    moveCamera(clampCamera(start.camera.x - dx / unit, start.camera.y - dy / unit, camera.level))
  }

  function pointerUp(e: PointerEvent<SVGSVGElement>) {
    if (!drag.current || !e.isPrimary) return
    const element = document.elementFromPoint(e.clientX, e.clientY)
    const id = stationAt(element)
    const detective = element?.closest<SVGGElement>('[data-detective]')?.dataset.detective
    if (!drag.current.moved) {
      if (detective !== undefined && onDetective) onDetective(Number(detective))
      else if (id !== null && (!starts || starts.includes(id))) select(id)
      else onBlank?.()
    }
    setHovered(drag.current.moved || (e.pointerType === 'touch' && !starts) ? null : id)
    drag.current = null
    setPanning(false)
  }

  function drawLayer({ mode, routes }: typeof landLayers[number]) {
    if (!(mask & mode.bit)) return null
    const id = mapId + '-service-' + mode.bit
    const width = mode.bit === 1 ? 2.15 : mode.bit === 8 ? 2.3 : 3.2
    return <g key={id} strokeDasharray={mode.bit === 4 ? '7 4' : mode.bit === 8 ? '3 5' : undefined}>
      <defs><g id={id}>{routes.map(({ key, d }) => <path key={key} data-route={key} d={d}/>)}</g></defs>
      <use href={'#' + id} stroke="#fff9e8" strokeWidth={width + 1.35}/>
      <use href={'#' + id} stroke={mode.color} strokeWidth={width}/>
    </g>
  }

  return <section className="board" aria-label="Interactive London transport map">
    {toolbar}
    <svg ref={svg} className={'map' + (panning ? ' dragging' : '')} data-moving={moving ?? undefined} data-setup={starts !== undefined || undefined} role="group" aria-label="London station network"
      viewBox={`${camera.x - W / scale / 2} ${camera.y - H / scale / 2} ${W / scale} ${H / scale}`}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
      onPointerOver={e => {
        if (drag.current || e.pointerType === 'touch') return
        setHovered(stationAt(e.target as Element))
      }}
      onPointerLeave={() => setHovered(null)}
      onPointerCancel={() => { drag.current = null; setPanning(false); setHovered(null) }}>
      <image className="map-land" href={london} x="-10" y="-10" width={W} height={H} aria-hidden="true"/>
      <g className="map-network" fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {drawLayer(ferryLayer)}
        <path d={surfaceStreets} stroke="#aaa28e" strokeWidth="7.5"/>
        <path d={surfaceStreets} stroke="#fff9e8" strokeWidth="6"/>
        {landLayers.map(drawLayer)}
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {highlighted.map(({from, to, ticket}, i) => {
          const route = routeForMove(from, to, ticket) ?? (ticket === 8 ? routeForMove(from, to, 15) : undefined)
          if (!route) return null
          const planned = i >= availableRoutes.length
          const hot = from === originId && to === hovered
          const width = hot ? 5 : planned ? 4 : 2.8
          return <g key={from + '-' + to} data-move-route={from + '-' + to}
            opacity={moving && from !== originId ? .25 : 1}>
            <path d={route.d} stroke="#fffdf3" strokeWidth={width + 2.6}/>
            <path d={route.d} stroke={ink} strokeWidth={width}/>
          </g>
        })}
      </g>
      {stationIds.map(id => {
        const [x, y] = stationPositions[id]
        const chosen = id === selected
        const origin = !starts && (id === originId || (originId === null && id === hovered))
        const reachable = destinations.has(id)
        const hideout = starts?.includes(id) ?? false
        const selectable = reachable || hideout
        const services = stationServices.get(id)!
        const label = (hideout ? 'Available hideout ' : 'Station ') + id + ' · ' + modes.filter(m => m.bit & services).map(m => m.name).join(', ')
        const muted = starts ? !hideout : !chosen && !reachable && (moving || !(services & mask))
        return <g key={id} transform={`translate(${x} ${y})`} data-station={id} data-hideout={hideout || undefined}
          className="station" data-reachable={reachable || undefined} role={selectable ? 'button' : 'img'}
          tabIndex={selectable ? 0 : undefined} onFocus={() => setHovered(id)} onBlur={() => setHovered(null)}
          onKeyDown={e => { if (selectable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(id) } }}
          aria-label={label} aria-pressed={hideout ? positions.some(p => p.role === 'misterX' && p.station === id) : undefined}
          opacity={muted ? .33 : 1}>
          <circle r="14" fill="transparent"/>
          {selectable && <circle className="map-focus" r="20" fill="none" stroke="#173438" strokeWidth="2" strokeDasharray="3 2"/>}
          {hideout && <g pointerEvents="none">
            <circle r={id === hovered ? 18 : 15} fill="#fff8d8" stroke="#fffdf3" strokeWidth="6"/>
            <circle r={id === hovered ? 18 : 15} fill="none" stroke="#283337" strokeWidth={id === hovered ? 3.8 : 2.8}/>
          </g>}
          {origin && <circle r="16" fill="#fffaf0" stroke={ink} strokeOpacity={moving ? 1 : .55} strokeWidth="3" pointerEvents="none"/>}
          {reachable && <g pointerEvents="none">
            <circle r={hovered === id ? 17 : 14} fill="#f3f5fb" stroke="#fffdf3" strokeWidth="5"/>
            <circle r={hovered === id ? 17 : 14} fill="none" stroke={ink} strokeWidth={hovered === id ? 3.8 : 2.4}/>
          </g>}
          {showSelected && chosen && !origin && originId === null && <circle r="15" fill="#fffdf3" stroke="#173438" strokeWidth="2" strokeDasharray="2.5 2" pointerEvents="none"/>}
          <StationBadge id={id} services={services}/>
        </g>
      })}
      {pins.map(({ role, station, number, sighting, historical, planStatus, x, y, angle }) => {
        const label = sighting
          ? `Mr. X ${sighting.opacity === 1 ? 'revealed' : 'last seen'} at station ${station} on move ${sighting.move}`
          : `${pieces[role].name}${number ? ' ' + number : ''} at station ${station}${planStatus ? ' · ' + planStatus : ''}`
        const index = number === undefined ? undefined : number - 1
        const activePin = role === moving && (role === 'detective' ? index === activeDetective : !historical)
        const activate = index !== undefined && onDetective && planStatus && planStatus !== 'No legal move' ? () => onDetective(index) : undefined
        const interactive = !!activate
        return <g key={number ? 'detective-' + number : historical ? 'sighting-' + station : role} data-piece-station={station} data-detective={index}
          data-plan-status={planStatus} data-historical={historical}
          className="piece-pin" style={{transform:`translate(${x}px, ${y}px)`}}
          tabIndex={interactive ? 0 : undefined}
          onKeyDown={e => { if (activate && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); activate() } }}
          role={interactive ? 'button' : 'img'} aria-pressed={interactive ? index === activeDetective : undefined}
          aria-label={label} opacity={(sighting?.opacity ?? 1) * (moving && !activePin ? .45 : 1)}>
          <title>{label}</title>
          {interactive && <circle className="map-focus" r="19" fill="none" stroke="#173438" strokeWidth="2" strokeDasharray="3 2"/>}
          {interactive && index === activeDetective && <circle r="16" fill="#eff3ff" stroke={pieces.detective.color} strokeWidth="2"/>}
          <PlayerPiece role={role} angle={angle}/>
          {(planStatus === 'Planned' || planStatus === 'Needs move') && <g aria-hidden="true">
            <circle cx="-10" cy="-9" r="7" fill={planStatus === 'Planned' ? pieces.detective.color : '#a94038'} stroke="#fff9e8" strokeWidth="1.5"/>
            <path d={planStatus === 'Planned' ? 'm-14 -9 2.8 2.8 5-5.5' : 'M-10 -12.6v3.8m0 2.6v.1'} fill="none" stroke="white" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/>
          </g>}
          {sighting && <g aria-hidden="true">
            <rect x="4" y="-15" width="13" height="10" rx="3" fill="#fff8df" stroke="#283337"/>
            <text x="10.5" y="-7.7" textAnchor="middle" fill="#283337" fontSize="7.5" fontWeight="bold">{sighting.move}</text>
          </g>}
          {number && <g aria-hidden="true"><circle cx="9" cy="-8" r="5.6" fill="#fdf5db" stroke="#374e89"/>
            <text x="9" y="-5" textAnchor="middle" fill="#263859" fontSize="8.5" fontWeight="bold">{number}</text></g>}
        </g>
      })}
    </svg>
    <div className="map-tools">
      <span className="map-hint"><Icon name="cursor" size={15}/>{moving ? (hoveredPlan ? `Planned · Station ${hovered}` : hovered && destinations.has(hovered) ? `Move to station ${hovered}` : `${pieces[moving].name}${activeDetective != null ? ' ' + (activeDetective + 1) : ''} · ${destinations.size} destinations`) : hovered === null
        ? (camera.level ? 'Drag to pan' : hint ?? 'Select a station')
        : starts ? (starts.includes(hovered) ? `Available hideout · Station ${hovered}` : `Station ${hovered} · Unavailable`) : `Station ${hovered}`}</span>
      <div className="zoom">
        <button aria-label="Zoom out" disabled={!camera.level} onClick={() => zoom(camera.level - 1)}><Icon name="minus" size={16}/></button>
        <output aria-label="Zoom level">{Math.round(scale * 100)}%</output>
        <button aria-label="Zoom in" disabled={camera.level === zoomSteps.length - 1} onClick={() => zoom(camera.level + 1)}><Icon name="plus" size={16}/></button>
        <button className="fit" aria-label="Fit whole map" title="Fit whole map" onClick={() => moveCamera(wholeMap)}><Icon name="fit" size={17}/></button>
      </div>
    </div>
  </section>
}

export function useMapCamera() {
  const [camera, moveCamera] = useState(wholeMap)
  function showStation(id: number) {
    const [x, y] = stationPositions[id]
    moveCamera(previous => clampCamera(x, y, previous.level))
  }
  return { camera, moveCamera, showStation }
}
