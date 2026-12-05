import { useCallback, useEffect, useState } from 'react'
import { api } from './aleo/creation'
import type { Game } from './aleo/games'
import { GameTurn } from './GameTurn'
import { GameReplay } from './GameReplay'
import { TurnLog, turnKey, useTurnLog } from './TurnLog'

export const gamePath = (id: string) => '/games/' + id
export function GameList({ address }: { address: string }) {
  const [games, setGames] = useState<Game[]>([])
  const [error, setError] = useState('')
  const [mine, setMine] = useState(false)
  const [cursor, setCursor] = useState<string>()
  const [next, setNext] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    setLoaded(false); setError('')
    async function read() {
      if (mine && address) {
        const page = await api.getActiveGames(address, {offset: cursor, signal:c.signal})
        if (!c.signal.aborted) { setGames(page.games.map(e => e.game)); setNext(page.nextOffset) }
      } else {
        const page = await api.getGamesPage({before: cursor, signal:c.signal})
        if (!c.signal.aborted) { setGames(page.games); setNext(page.nextBefore) }
      }
      if (!c.signal.aborted) setLoaded(true)
    }
    void read().catch(e => { if (!c.signal.aborted) setError(e.message) })
    return () => c.abort()
  }, [cursor, mine, address])
  return <div className="game-list"><h1>Case files</h1>
    {address && <label><input type="checkbox" checked={mine} onChange={e => { setMine(e.target.checked); setCursor(undefined) }}/> My active games</label>}
    {error ? <p role="alert">{error}</p> : !loaded ? <p>Reading games…</p> : <>
      {!games.length && <p>No cases here yet.</p>}
      {games.map(g => <a className="case-link" key={g.id} href={gamePath(g.id)}><strong>Game #{g.id}</strong>
        <span>{g.status === 'ongoing' ? (g.turn === 'misterx' ? 'Mr. X to move' : 'Detectives to move') : 'View replay'}
        {g.status === 'ongoing' && (g.turn === 'misterx' ? g.misterx.addr : g.detectives[0].addr) === address && ' · Your turn'} →</span></a>)}
      {cursor && <button onClick={() => setCursor(undefined)}>First page</button>}
      {next && <button onClick={() => setCursor(next)}>More games</button>}
    </>}
  </div>
}

export function GamePage({ id, address }: { id: string; address: string }) {
  const [game, setGame] = useState<Game | null>(null)
  const [message, setMessage] = useState('Reading the ledger…')
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(n => n + 1), [])
  const { rows, pending, stopTracking } = useTurnLog(id, address, refresh)
  useEffect(() => {
    const c = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      try {
        const next = await api.getGame(id, AbortSignal.any([c.signal, AbortSignal.timeout(12000)]))
        if (c.signal.aborted) return
        setGame(next); setMessage(next ? '' : 'Game #' + id + ' is missing from the ledger.')
        if (next && next.status !== 'ongoing') return
      } catch { if (!c.signal.aborted) setMessage('Could not refresh the board. Retrying…') }
      if (!c.signal.aborted) timer = setTimeout(read, 7000)
    }
    void read()
    return () => { c.abort(); clearTimeout(timer) }
  }, [id, revision])
  const log = game && <TurnLog game={game} rows={rows} stopTracking={stopTracking}/>
  return <>{message && <p className="ledger-status" role="status">{message}</p>}
    {game && (game.status !== 'ongoing' ? <GameReplay game={game} log={log}/>
      : <GameTurn key={game.plaintext + address} game={game} address={address} pending={Boolean(pending?.turn === turnKey(game) || rows.some(e => e.address === address && e.status === 'Confirmed' && e.turn === turnKey(game)))}
        log={log}/>)}</>
}
