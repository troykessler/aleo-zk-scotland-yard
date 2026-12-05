import { useEffect, useState, type ReactNode } from 'react'
import { endpoint, programId } from './aleo/creation'
import type { Game } from './aleo/games'
import { lastStation, steps, ticketName } from './aleo/moves'
import { readReplay, type ReplayFrame } from './aleo/replay'
import { Board, useMapCamera, type PlannedRoute } from './map/Board'
import { MapToolbar, type MapTool } from './map/MapToolbar'
import { TravelLog } from './TravelLog'

export function GameReplay({ game, log }: { game: Game; log: ReactNode }) {
  const [frames, setFrames] = useState<ReplayFrame[]>([])
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [tool, setTool] = useState<MapTool | null>(null)
  const [mask, setMask] = useState(15)
  const [inspected, setInspected] = useState(game.misterx.position_trace[0])
  const { camera, moveCamera, showStation } = useMapCamera()
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    readReplay(game, endpoint, programId, controller.signal).then(result => {
      if (!controller.signal.aborted) setFrames(result)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [game, retry])

  const frame = frames[index] ?? {x:0, squad:0, actor:'start'}
  const previous = frames[Math.max(0, index - 1)] ?? frame
  const squad = game.detectives.map((p, i) => {
    const moves = steps(p)
    const at = (turn: number) => p.position_trace[Math.min(moves, turn)]
    return {number:i+1, role:'detective' as const, station:at(frame.squad), from:at(previous.squad),
      fare:p.ticket_trace[frame.squad - 1], retired:p.lost && frame.squad > moves}
  })
  const mrX = game.misterx
  const station = mrX.position_trace[frame.x]
  const xFrom = mrX.position_trace[previous.x]
  const xFare = mrX.ticket_trace[frame.x - 1]
  const plans: PlannedRoute[] = frame.actor === 'misterX' ? [{from:xFrom, to:station, ticket:xFare}]
    : squad.filter(p => p.station !== p.from).map(p => ({from:p.from, to:p.station, ticket:p.fare}))
  const actor = frame.actor === 'start' ? 'Starting positions' : frame.actor === 'misterX' ? 'Mr. X' : 'Detective squad'
  const doubleLeg = frame.actor === 'misterX' && (previous.actor === 'misterX' ? ' · Leg 2' : frames[index + 1]?.actor === 'misterX' ? ' · Leg 1' : '')
  const title = frame.actor === 'start' ? actor : `Round ${frame.actor === 'misterX' ? frame.squad + 1 : frame.squad} · ${actor}` + (doubleLeg || '')
  const catcher = game.detectives.findIndex(p => lastStation(p) === lastStation(mrX))
  const atEnd = frames.length > 0 && index === frames.length - 1
  const result = game.status === 'misterx_won' ? 'Mr. X escaped' : 'Detectives won'
  return <div className="workspace">
    <div className="play-board">
      <div className="replay-controls">
        <div><small>Game #{game.id} replay</small><h2 aria-live="polite">{title}</h2></div>
        <div className="replay-buttons">
          <button disabled={!index} onClick={() => setIndex(index - 1)}>← Back</button>
          <output>{frames.length ? `${index + 1} / ${frames.length}` : '…'}</output>
          <button disabled={!frames.length || atEnd} onClick={() => setIndex(index + 1)}>Next turn →</button>
        </div>
      </div>
      {failed && <p className="replay-error" role="alert">Couldn’t load the public turn order. <button onClick={() => setRetry(retry + 1)}>Retry</button></p>}
      <Board mask={mask} camera={camera} moveCamera={moveCamera} selected={inspected} select={setInspected}
        showSelected={tool === 'inspector'} positions={[...squad, {role:'misterX', station}]} plans={plans}
        planRole={frame.actor === 'misterX' ? 'misterX' : 'detective'} moving={null} moves={[]} hint={title}
        toolbar={<MapToolbar tool={tool} setTool={setTool} mask={mask} toggle={bit => setMask(mask ^ bit)} selected={inspected}
          inspect={id => {setInspected(id); showStation(id)}} moving={false} destinations={[]} selectStation={setInspected}/>}/>
      <TravelLog game={game} throughMove={frame.x}/>
    </div>
    <aside className="case-aside"><section className="live-case">
      <div className="file-heading"><h2>Case file</h2><span>Game #{game.id}</span></div>
      <div className="turn-heading"><small>Case closed</small><h2>{result}</h2>
        <p>{atEnd && catcher >= 0 && game.status === 'detectives_won' ? `Detective ${catcher+1} caught Mr. X at station ${station}.`
          : atEnd ? 'Final positions.' : 'Follow the chase from the starting positions.'}</p></div>
      <div className="case-body replay-roster">
        <h3>Mr. X <small>{frame.x ? 'Move ' + frame.x : 'Start'}</small></h3>
        <div className="squad-card"><div className="squad-row"><strong>Station {station}</strong>
          {frame.actor === 'misterX' && <span className="squad-station">{xFrom} → {station}</span>}</div>
          {frame.actor === 'misterX' && <small>{ticketName(xFare)} ticket</small>}</div>
        <h3>Detective squad</h3>
        {squad.map(p => <div key={p.number} className="squad-card"><div className="squad-row">
          <b className="squad-number">{p.number}</b><strong>Detective {p.number}</strong>
          <span className="squad-station">{p.from !== p.station ? p.from + ' → ' + p.station : 'Station ' + p.station}</span></div>
          {p.from !== p.station ? <small>{ticketName(p.fare)} ticket</small> : p.retired && <small>Out of play</small>}</div>)}
      </div>
    </section>{log}</aside>
  </div>
}
