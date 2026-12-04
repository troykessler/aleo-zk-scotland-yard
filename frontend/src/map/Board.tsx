import { useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { connections, modes, stationIds, stationServices } from './network'
import { ferryLayer, landLayers, surfaceStreets } from './routeGeometry'
import { StationBadge } from './StationBadge'
import london from './london.svg'
import { stationPositions } from './stations'
import { Icon } from './Icons'
import { PlayerPiece, pieces, placePins, type Piece, type Positions } from './PlayerPiece'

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

export function Board({ mask, selected, select, camera, moveCamera, positions, moving, moves }: {
  mask: number; selected: number; select: (id: number) => void
  camera: Camera; moveCamera: (camera: Camera) => void
  positions: Positions; moving: Piece | null; moves: ReturnType<typeof connections>
}) {
  const mapId = useId()
  const pins = useMemo(() => placePins(positions), [positions])
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ clientX: number; clientY: number; camera: Camera; moved: boolean } | null>(null)
  const [panning, setPanning] = useState(false)
  const [hovered, setHovered] = useState<number | null>(null)
  const originId = moving ? positions[moving] : hovered
  const routes = moving ? moves : hovered === null ? [] : connections(hovered)
  const destinations = new Map(routes.filter(edge => edge.mask & mask).map(edge => [edge.id, edge.mask]))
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
    const id = stationAt(document.elementFromPoint(e.clientX, e.clientY))
    if (!drag.current.moved && id !== null) select(id)
    setHovered(e.pointerType === 'touch' ? null : id)
    drag.current = null
    setPanning(false)
  }

  function drawLayer({ mode, routes }: typeof landLayers[number]) {
    if (!(mask & mode.bit)) return null
    const id = mapId + '-service-' + mode.bit
    const width = mode.bit === 1 ? 2.15 : mode.bit === 8 ? 2.3 : 3.2
    return <g key={id} strokeDasharray={mode.bit === 4 ? '7 4' : mode.bit === 8 ? '3 5' : undefined}>
      <defs><g id={id}>{routes.map(({ key, a, b, d }) =>
        <path key={key} data-route={key} d={d}
          opacity={originId === null || (a === originId && ((destinations.get(b) ?? 0) & mode.bit))
            || (b === originId && ((destinations.get(a) ?? 0) & mode.bit)) ? 1 : .16}/>)}</g></defs>
      <use href={'#' + id} stroke="#fff9e8" strokeWidth={width + 1.35}/>
      <use href={'#' + id} stroke={mode.color} strokeWidth={width}/>
    </g>
  }

  return <section className="board" aria-label="Interactive London transport map">
    <svg ref={svg} className={'map' + (panning ? ' dragging' : '')} role="group" aria-label="London station network"
      viewBox={`${camera.x - W / scale / 2} ${camera.y - H / scale / 2} ${W / scale} ${H / scale}`}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
      onPointerOver={e => {
        if (drag.current || e.pointerType === 'touch') return
        setHovered(stationAt(e.target as Element))
      }}
      onPointerLeave={() => setHovered(null)}
      onPointerCancel={() => { drag.current = null; setPanning(false); setHovered(null) }}>
      <image href={london} x="-10" y="-10" width={W} height={H} aria-hidden="true"/>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {drawLayer(ferryLayer)}
        <path d={surfaceStreets} stroke="#aaa28e" strokeWidth="7.5"/>
        <path d={surfaceStreets} stroke="#fff9e8" strokeWidth="6"/>
        {landLayers.map(drawLayer)}
      </g>
      {stationIds.map(id => {
        const [x, y] = stationPositions[id]
        const chosen = id === selected
        const origin = id === originId
        const reachable = destinations.has(id)
        const services = stationServices.get(id)!
        const label = 'Station ' + id + ' · ' + modes.filter(m => m.bit & services).map(m => m.name).join(', ')
        const muted = originId === null ? !(services & mask) && !chosen : !origin && !reachable
        return <g key={id} transform={`translate(${x} ${y})`} data-station={id}
          className="station" role="img" aria-label={label} opacity={muted ? .42 : 1}>
          <circle r="14" fill="transparent"/>
          {origin && <circle r="16" fill="#fffaf0" stroke="#236457" strokeOpacity=".36" strokeWidth="3.5" pointerEvents="none"/>}
          {reachable && <circle r="13.8" fill="#fffaf0" stroke="#47776a" strokeWidth="1.25" pointerEvents="none"/>}
          {chosen && originId === null && <circle r="15" fill="#fffdf3" stroke="#173438" strokeWidth="2" strokeDasharray="2.5 2" pointerEvents="none"/>}
          <StationBadge id={id} services={services}/>
        </g>
      })}
      {pins.map(({ role, station, x, y, angle }) =>
        <g key={role} data-piece-station={station} className="piece-pin" transform={`translate(${x} ${y})`}
          role="img" aria-label={`${pieces[role].name} at station ${station}`}>
          <PlayerPiece role={role} angle={angle}/>
        </g>)}
    </svg>
    <div className="map-tools">
      <span className="map-hint"><Icon name="cursor" size={15}/>{moving ? `${pieces[moving].name} · ${destinations.size} destinations` : hovered === null
        ? (camera.level ? 'Drag to pan' : 'Select a station')
        : `Station ${hovered} · ${destinations.size} ${destinations.size === 1 ? 'destination' : 'destinations'}`}</span>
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
