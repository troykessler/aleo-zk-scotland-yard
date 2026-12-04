import { useEffect, useState } from 'react'
import { isSuccessfulTransactionStatus, isTerminalTransactionStatus } from '@provablehq/aleo-types'
import { endpoint, programId, shieldEnabled } from './aleo/creation'
import type { Game } from './aleo/games'
import { handleShieldLock, wallet } from './aleo/shield'
import { steps, ticketName } from './aleo/moves'

interface Entry {
  receipt: string
  address: string
  action: string
  status: string
  time: number
  tx?: string
  pending: boolean
  error?: string
  turn?: string
}

function key(id: string) { return 'yard:transactions:' + endpoint + ':' + programId + ':' + id }
const memory = new Map<string, Entry[]>()
function entries(id: string): Entry[] {
  try {
    const saved = localStorage.getItem(key(id))
    if (saved) {
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed)) return parsed.filter(e => typeof e?.receipt === 'string' && typeof e.address === 'string')
    }
  } catch { /* Browser storage is optional. */ }
  return memory.get(key(id)) ?? []
}
function save(id: string, entry: Entry) {
  const next = [entry, ...entries(id).filter(e => e.receipt !== entry.receipt)]
  memory.set(key(id), next)
  try { localStorage.setItem(key(id), JSON.stringify(next)) } catch { /* Keep the in-memory log. */ }
  window.dispatchEvent(new Event('yard-log'))
}
export function turnKey(game: Game) {
  return [game.status, game.turn, steps(game.misterx)].join('/')
}
export function logSubmission(id: string, receipt: string, address: string, action: string, turn?: string) {
  save(id, {receipt, address, action, turn, status: 'Submitted', time: Date.now(), pending: true})
}

export function useTurnLog(id: string, address: string, refresh: () => void) {
  const [rows, setRows] = useState(() => entries(id))
  useEffect(() => {
    const update = () => setRows(entries(id))
    update()
    window.addEventListener('yard-log', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('yard-log', update)
      window.removeEventListener('storage', update)
    }
  }, [id])
  const [unavailable, setUnavailable] = useState(false)
  const pending = rows.find(e => e.pending && e.address === address)
  useEffect(() => {
    setUnavailable(false)
    if (!pending || wallet.account?.address !== address) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const result = await wallet.transactionStatus(pending.receipt)
        if (stopped) return
        setUnavailable(false)
        const confirmed = isSuccessfulTransactionStatus(result.status)
        if (confirmed || isTerminalTransactionStatus(result.status)) {
          save(id, {...pending, pending: false, status: confirmed ? 'Confirmed' : result.status, tx: result.transactionId,
            error: !confirmed && pending.action === 'Detective turn' ? result.error : undefined})
          refresh()
          return
        }
      } catch (e) {
        if (stopped || handleShieldLock(e, address)) return
        setUnavailable(true)
      }
      if (!stopped) timer = setTimeout(poll, 4500)
    }
    void poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [id, address, pending, refresh])
  function stopTracking() {
    if (unavailable && pending) save(id, {...pending, pending: false, status: 'Tracking stopped'})
  }
  return { rows, pending, stopTracking: unavailable && pending ? stopTracking : undefined }
}

export function TurnLog({ game, rows, stopTracking }: { game: Game; rows: Entry[]; stopTracking?: () => void }) {
  return <section className="turn-log">
    <h2>Transaction log</h2>
    <ul aria-live="polite">{rows.map(e => {
      const tx = e.tx || e.receipt
      return <li key={e.receipt}><time>{new Date(e.time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</time>
        <span><strong>{e.action}</strong> · {e.status}<br/>
        {shieldEnabled && /^at1[a-z0-9]{58}$/.test(tx)
          ? <a href={'https://testnet.explorer.provable.com/transaction/' + tx} target="_blank" rel="noreferrer">View transaction ↗</a>
          : <code title={tx}>{tx.slice(0, 12)}…{tx.slice(-6)}</code>}
        {e.error && <small className="receipt">{e.error}</small>}</span></li>
    })}</ul>
    {stopTracking && <p>Shield status is unavailable. Check your wallet before submitting again. <button className="finish-moving" onClick={stopTracking}>Stop tracking</button></p>}
    <details><summary>Public travel ledger · {game.misterx.ticket_trace.filter(Boolean).length} Mr. X moves</summary>
      <p>Game #{game.id} created on map {game.map_id}.</p>
      {game.misterx.ticket_trace.map((t, i) => t > 0 && <p key={i}>Mr. X · Move {i + 1} · {ticketName(t)} · {game.misterx.position_trace[i + 1] || 'Hidden'}</p>)}
      {game.detectives.map((p, d) => <div key={d}>{p.ticket_trace.map((t, i) => t > 0 &&
        <p key={i}>D{d + 1} · Move {i + 1} · {ticketName(t)} → {p.position_trace[i + 1]}</p>)}</div>)}
    </details>
    {!rows.length && <p>Game #{game.id} confirmed on the ledger. Wallet submissions from this browser appear here.</p>}
  </section>
}
