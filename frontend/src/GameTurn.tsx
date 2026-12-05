import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Board, useMapCamera } from './map/Board'
import { MapToolbar, type MapTool } from './map/MapToolbar'
import { Icon } from './map/Icons'
import { edges } from './map/network'
import { publicSightings, revealMoves } from './map/sightings'
import type { PlacedPiece } from './map/PlayerPiece'
import { londonMapId, type Game, type Player } from './aleo/games'
import { amendSquad, destinations, detectiveDestinations, detectiveStations, lastStation, maxMoves, moveLiteral, resolveSquad, retire, steps, ticketName, tickets, type Leg } from './aleo/moves'
import tree from './aleo/londonTree.json'
import { handleShieldLock, readTrace, submitTurn } from './aleo/shield'
import { shieldEnabled } from './aleo/creation'
import { logSubmission, turnKey } from './TurnLog'
import { TravelLog } from './TravelLog'

const roads = [...edges].sort((a, b) => a.a - b.a || a.b - b.b)
function Inventory({ player, x = false }: { player: Player; x?: boolean }) {
  return <div className="tickets" aria-label="Tickets remaining">{tickets.filter(t => x || t.bit !== 8).map(t =>
    <span key={t.bit} data-ticket={t.bit}>{t.name !== 'Concealed' && <Icon name={t.name} size={13}/>} {t.name} <b>{player[t.balance]}</b></span>)}
    {x && <span>Double <b>{player.tickets_double_move}</b></span>}</div>
}
const titleFor = (index: number) => 'Detective ' + (index + 1)

function FarePicker({ fares, leg, change }: { fares: number[]; leg: Leg; change: (leg: Leg) => void }) {
  return <div className="squad-fares" role="group" aria-label="Travel ticket">{tickets.filter(t => fares.includes(t.bit)).map(t =>
    <button key={t.bit} data-ticket={t.bit} aria-pressed={t.bit === leg.ticket} onClick={() => change({...leg, ticket:t.bit})}>
      {t.name !== 'Concealed' && <Icon name={t.name} size={14}/>}
      {t.name}</button>)}</div>
}

export function GameTurn({ game, address, pending, log }: {game: Game; address: string; pending: boolean; log: ReactNode}) {
  const x = game.turn === 'misterx'
  const ownX = address === game.misterx.addr
  const ownD = address === game.detectives[0].addr
  const ongoing = game.status === 'ongoing'
  const myTurn = ongoing && shieldEnabled && game.map_id === londonMapId && (x ? ownX : ownD)
  const [trace, setTrace] = useState<Awaited<ReturnType<typeof readTrace>> | null>(null)
  const [rawDraft, setDraft] = useState<(Leg | undefined)[]>([])
  const [slot, setSlot] = useState<number | null>(null)
  const [double, setDouble] = useState(false)
  const [traceError, setTraceError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(false)
  const [error, setError] = useState('')
  const [tool, setTool] = useState<MapTool | null>(null)
  const [mask, setMask] = useState(15)
  const [inspected, setInspected] = useState(lastStation(game.detectives[0]))
  const { camera, moveCamera, showStation } = useMapCamera()
  const detectivePins = game.detectives.map(lastStation)
  const moveCount = steps(game.misterx)
  const visibleX = trace?.station || game.misterx.position_trace[moveCount]
  const nextSighting = revealMoves.find(n => n > moveCount)
  const seen = lastStation(game.misterx)
  const terminal = !!trace && (detectivePins.includes(trace.station) || game.detectives.every(p => p.lost))
  const draft = myTurn && !x ? resolveSquad(roads, game, rawDraft) : rawDraft
  const blockedX = x && !!trace && !terminal && (moveCount >= maxMoves || !destinations(roads, trace.station, game.misterx, detectivePins).length)
  const settlement = terminal || blockedX
  const limit = x ? (double ? 2 : 1) : 4
  const locked = !myTurn || busy || pending
  const active = !locked && !settlement && slot !== null && (!x || (!!trace && moveCount + slot < maxMoves))
  const origin = slot === null ? 0 : x ? (slot === 0 ? trace?.station : draft[0]?.to) ?? 0 : detectivePins[slot]
  const plannedPins = detectiveStations(game, x ? [] : draft, 4)
  const choices = !active || !origin || slot === null ? [] : x
    ? destinations(roads, origin, game.misterx, detectivePins, slot === 1 ? draft[0]?.ticket : 0)
    : detectiveDestinations(roads, game, draft, slot)
  const pickStation = choices.some(stop => stop.mask & mask) ? 'Pick a highlighted station on the map.' : 'Enable a matching transport layer in Settings to see your routes.'
  const plans = draft.flatMap((leg, i) => {
    const from = x ? (i ? draft[0]?.to : trace?.station) : detectivePins[i]
    return leg?.to && from && !settlement ? [{from, ...leg}] : []
  })
  const activeCount = game.detectives.filter(p => !p.lost).length
  const plannedCount = game.detectives.filter((p, i) => !p.lost && draft[i]).length
  const remaining = game.detectives.flatMap((p, i) => p.lost || draft[i] ? [] : [i + 1])
  const squadHint = remaining.length ? 'Needs move · ' + remaining.map(i => '#' + i).join(', ') : 'Squad ready to confirm'
  const ready = myTurn && (x ? !!trace && (settlement || Array.from({length:limit}, (_,i) => draft[i]).every(Boolean))
    : game.detectives.every((p,i) => p.lost || !!draft[i]))
  const pins: PlacedPiece[] = plannedPins.map((station, i) => ({role:'detective', station, number: i + 1,
    planStatus: !x && myTurn && !game.detectives[i].lost ? (draft[i]?.to === 0 ? 'No legal move' : draft[i] ? 'Planned' : 'Needs move') : undefined}))
  const xPin = x && ownX && !settlement ? draft[slot ?? 0]?.to || origin || visibleX : visibleX
  const sightings = publicSightings(game.misterx.position_trace, moveCount)
  if (xPin) {
    const currentReveal = sightings.find(s => s.station === xPin && s.move === moveCount)
    pins.push({role:'misterX', station:xPin, sighting:currentReveal})
  }
  for (const sighting of sightings) {
    if (sighting.station !== xPin) pins.push({role:'misterX', station:sighting.station, sighting, historical:true})
  }

  function deselect() {
    setSlot(null)
  }

  useEffect(() => {
    if (x || slot === null) return
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest('svg.map, .map-tools, .squad-card.selected, .squad-row, .squad-submit')) deselect()
    }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') deselect() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [x, slot])

  function edit(i: number) {
    if (locked || (x ? !trace : draft[i]?.to === 0)) return
    if (!x && i === slot) { deselect(); return }
    setSlot(i); setError(''); setTool(null)
    const station = x ? (i ? draft[0]?.to : trace?.station) : plannedPins[i]
    if (station) showStation(station)
  }
  function changeSquad(leg?: Leg) {
    if (locked || x || slot === null) return
    const {next, cleared} = amendSquad(game, rawDraft, slot, leg)
    setDraft(next)
    setError(cleared.length ? 'Station occupied. Choose a new move for detective ' + cleared.join(', ') + '.' : '')
  }
  function changeEscape(leg: Leg) {
    if (!active || slot === null) return
    const next = [...draft]
    next[slot] = leg
    if (double && slot === 0) {
      const second = draft[1]
      const valid = second && draft[0]?.to === leg.to && destinations(roads, leg.to, game.misterx, detectivePins, leg.ticket)
        .some(stop => stop.id === second.to && stop.tickets.some(bit => bit === second.ticket))
      if (!valid) {
        next.length = 1
        setSlot(1); showStation(leg.to)
      }
    }
    setDraft(next); setError('')
  }
  function toggleDouble(enabled: boolean) {
    setDouble(enabled)
    if (!enabled) setDraft(draft.slice(0, 1))
    setSlot(enabled && draft[0] ? 1 : 0)
  }
  function chooseDestination(id: number) {
    const stop = choices.find(s => s.id === id)
    if (!stop || slot === null) return
    const previous = draft[slot]?.ticket
    const ticket = stop.tickets.find(bit => bit === previous && (bit & mask))
      ?? stop.tickets.find(bit => bit & mask) ?? stop.tickets[0]
    if (x) changeEscape({to:id, ticket})
    else changeSquad({to:id, ticket})
  }
  function select(id: number) {
    setInspected(id)
    if (choices.some(s => s.id === id && (s.mask & mask))) { chooseDestination(id); return }
    if (!x && myTurn) {
      const i = plannedPins.indexOf(id)
      if (i >= 0 && !game.detectives[i].lost) edit(i)
      else deselect()
    }
  }
  async function unlock() {
    if (request.current || !ownX) return
    request.current = true; setBusy(true); setTraceError('')
    try {
      const result = await readTrace(game)
      setTrace(result)
      if (myTurn && !pending) { setSlot(0); showStation(result.station) }
    } catch (e) {
      if (!handleShieldLock(e, address)) setTraceError(e instanceof Error ? e.message : 'Shield could not open the private trace.')
    }
    finally { request.current = false; setBusy(false) }
  }
  async function submit() {
    if (locked || request.current || !ready) return
    request.current = true; setBusy(true); setError('')
    try {
      const legs = x ? [settlement ? retire : draft[0]!, double && !settlement ? draft[1]! : retire]
        : game.detectives.map((p,i) => p.lost ? retire : draft[i]!)
      const inputs = legs.map((leg,i) => moveLiteral(x ? (i ? legs[0].to : trace!.station) : detectivePins[i], leg, roads, tree))
      const receipt = await submitTurn(game, inputs, double && !settlement, trace?.uid)
      logSubmission(game.id, receipt.transactionId, address, x ? 'Mr. X turn' : 'Detective turn', turnKey(game))
    } catch (e) {
      if (!handleShieldLock(e, address)) setError(e instanceof Error ? e.message : 'Shield could not submit the turn.')
    }
    finally { request.current = false; setBusy(false) }
  }
  const subject = x ? 'Mr. X' : 'Detectives'
  const heading = ongoing ? (myTurn ? 'Your turn' : subject + ' to move') : (game.status === 'misterx_won' ? 'Mr. X escaped' : 'Detectives won')
  const confirm = <button className="create-button squad-submit" disabled={!ready || locked} onClick={submit}>
    {busy ? 'Waiting for Shield…' : pending ? 'Awaiting confirmation…' : settlement ? 'Confirm result in Shield'
      : x ? 'Confirm Mr. X turn in Shield' : ready ? 'Confirm squad turn in Shield' : 'Plan squad moves · ' + plannedCount + '/' + activeCount}</button>
  return <div className="workspace">
    <div className="play-board"><Board mask={mask} camera={camera} moveCamera={moveCamera} positions={pins}
      selected={active && origin ? origin : inspected} moving={active ? (x ? 'misterX' : 'detective') : null} moves={choices}
      select={tool === 'inspector' ? setInspected : select} plans={plans} planRole={x ? 'misterX' : 'detective'}
      onDetective={!x && !locked && tool !== 'inspector' ? edit : undefined} activeDetective={!x ? slot : null}
      onBlank={!x ? deselect : undefined} showSelected={tool === 'inspector'}
      hint={myTurn && !x ? squadHint : sightings.some(s => s.move < moveCount) ? 'Faded pins mark past sightings' : 'Select a station'}
      toolbar={<MapToolbar tool={tool} setTool={next => { if (next === 'inspector' && !x) deselect(); setTool(next) }} mask={mask} toggle={bit => setMask(mask ^ bit)}
        selected={inspected} inspect={id => {setInspected(id); showStation(id)}} moving={false} destinations={[]} selectStation={select}/>}/>
      <TravelLog game={game}/>
    </div>
    <aside className="case-aside"><section className="live-case">
      <div className="file-heading"><h2>Case file</h2><span>Game #{game.id}</span></div>
      <div className="turn-heading"><small>{ownX ? 'Playing as Mr. X' : ownD ? 'Detective squad' : 'Public board'}</small>
        <h2>{heading}</h2><p>{pending ? 'Transaction submitted · Awaiting confirmation' : ongoing
          ? (myTurn ? (x ? 'Plan your escape.' : 'Pick a detective on the map, then a highlighted station.') : address ? 'Following the confirmed board.' : 'Connect a player’s Shield wallet to take a turn.') : 'The full Mr. X route is now public.'}</p></div>
      <div className="case-body">
        <h3>Mr. X <small>{game.misterx.position_trace[moveCount] ? 'Public · ' + game.misterx.position_trace[moveCount] : seen ? 'Last seen at ' + seen : 'Location hidden'}</small></h3>
        <Inventory player={game.misterx} x/>
        {ongoing && nextSighting && <p className="sighting">Next public sighting <b>Move {nextSighting}</b></p>}
        {ownX && ongoing && <div className="private-position">
          <Icon name="lock" size={18}/><div>
            <strong>Private position</strong>
            <p>{trace ? 'Station ' + trace.station + ' · From your wallet' : 'Only your Mr. X wallet can read the hidden route.'}</p>
            {!trace && <button className="case-action" disabled={busy || pending} onClick={unlock}>
              {busy ? 'Reading from Shield…' : 'View with Shield'}</button>}
            {traceError && <p className="error" role="alert">{traceError}</p>}
          </div>
        </div>}
        {myTurn && x && trace && <section className="escape-planner">
          <h3>Mr. X move</h3>
          {settlement ? <p>{terminal
            ? (detectivePins.includes(trace.station) ? 'A detective reached your station.' : 'All detectives are out of moves.')
            : moveCount >= maxMoves ? 'The 24-move trace is full. The deployed rules award this result to the detectives.'
              : 'No legal escape from this station. The detectives win when you confirm the result.'}</p> : <>
            {game.misterx.tickets_double_move > 0 && moveCount <= maxMoves - 2 && <label className="double-toggle">
              <input type="checkbox" checked={double} disabled={locked} onChange={e => toggleDouble(e.target.checked)}/> Use double ticket</label>}
            {Array.from({length:limit}, (_,i) => {
              const leg = draft[i]
              const from = i === 0 ? trace.station : draft[0]?.to
              const selected = i === slot
              const fares = selected && leg && choices.find(stop => stop.id === leg.to)?.tickets
              return <div key={i} className={'squad-card escape-leg' + (selected ? ' selected' : '')}>
                <button className="squad-row" disabled={locked || !from} aria-pressed={selected} onClick={() => edit(i)}>
                  <strong>{double ? 'Leg ' + (i+1) : 'Destination'}</strong>
                  <span className="squad-station">{from ? leg ? from + ' → ' + leg.to : 'From ' + from : 'After leg 1'}</span>
                </button>
                {leg ? <small className="planned-leg">✓ {ticketName(leg.ticket)} planned</small> : selected &&
                  <p>{choices.length ? pickStation : 'No second move available. Change leg 1 or turn off the double ticket.'}</p>}
                {fares && leg && <FarePicker fares={fares} leg={leg} change={changeEscape}/>}
              </div>
            })}
          </>}
          {confirm}
        </section>}
        <div className="squad-roster">
          <h3>Detective squad {myTurn && !x && <small aria-live="polite">{plannedCount} of {activeCount} ready</small>}</h3>
          {game.detectives.map((p, i) => {
            const leg = x ? undefined : draft[i]
            const selected = !x && slot === i
            const forced = !p.lost && !x && myTurn && leg?.to === 0
            const canPlan = !x && myTurn && !p.lost && !forced
            const fares = selected && leg?.to ? choices.find(o => o.id === leg.to)?.tickets : undefined
            const summary = <><b className="squad-number" aria-hidden="true">{i+1}</b><strong>{titleFor(i)}</strong>
              <span className="squad-station">{leg?.to ? detectivePins[i] + ' → ' + leg.to : 'Station ' + detectivePins[i]}</span></>
            return <div key={i} className={'squad-card' + (selected ? ' selected' : '')} data-squad-card={i}>
              {canPlan ? <button className="squad-row" disabled={locked} aria-pressed={selected} onClick={() => edit(i)}>{summary}</button>
                : <div className="squad-row">{summary}</div>}
              <Inventory player={p}/>
              {p.lost ? <small>Out of play</small> : forced ? <small>No legal move · Sits out for the rest of the game</small> : leg ? <small className="planned-leg"><span aria-hidden="true">✓ </span>{ticketName(leg.ticket)} planned</small>
                : canPlan ? <small className="needs-move">Needs move</small>
                : steps(p) > 0 && <small>Last ticket · {ticketName(p.ticket_trace[steps(p)-1])}</small>}
              {selected && !locked && canPlan && <div className="squad-edit">
                {!leg && <p>{choices.length ? pickStation : 'Plan or adjust another detective’s move to free a station.'}</p>}
                {fares && fares.length > 1 && leg && <FarePicker fares={fares} leg={leg} change={changeSquad}/>}
                <div className="squad-edit-actions">
                  {leg && <button onClick={() => changeSquad()}>Undo move</button>}
                  {leg ? <button className="finish-plan" onClick={deselect}><Icon name="check" size={15}/> Finish move</button>
                    : <button onClick={deselect}>Deselect detective</button>}
                </div>
              </div>}
            </div>
          })}
        </div>
        {myTurn && !x && confirm}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </section>{log}</aside>
  </div>
}
