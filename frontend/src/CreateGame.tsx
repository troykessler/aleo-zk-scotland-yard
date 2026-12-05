import { useEffect, useRef, useState } from 'react'
import { isSuccessfulTransactionStatus, isTerminalTransactionStatus, Network } from '@provablehq/aleo-types'
import { api, endpoint, firstSetup, localNode, programId, shieldEnabled, validOpponent } from './aleo/creation'
import { createWithShield, handleShieldLock, wallet } from './aleo/shield'
import { londonMapId, type CreationPreview } from './aleo/games'
import { logSubmission } from './TurnLog'
import type { useShield } from './aleo/useShield'
import portrait from './assets/mr-x.jpg'
import { PlayerPiece } from './map/PlayerPiece'

type Receipt = { preview: CreationPreview; id: string; maker: string; opponent: string; transactionId: string }
const receiptKey = 'yard:creation:' + endpoint + ':' + programId
const localOpponent = 'aleo1s3ws5tra87fjycnjrwsjcrnw2qxr8jfqqdugnf0xzqqw29q9m5pqem2u4t'
const localMaker = 'aleo1rhgdu77hgyqd3xjj8ucu3jj9r2krwz6mnzyd80gncr5fxcwlh5rsvzp9px'

function storeReceipt(maker: string, receipt: Receipt | null) {
  try {
    const accountKey = receiptKey + ':' + maker
    if (receipt) {
      // Preserve an older, unscoped receipt before another account submits.
      const previous = restoreReceipt()
      if (previous && previous.maker !== maker) {
        sessionStorage.setItem(receiptKey + ':' + previous.maker, JSON.stringify(previous))
      }
      const json = JSON.stringify(receipt)
      sessionStorage.setItem(accountKey, json)
      sessionStorage.setItem(receiptKey, json)
    } else {
      sessionStorage.removeItem(accountKey)
      if (restoreReceipt()?.maker === maker) sessionStorage.removeItem(receiptKey)
    }
  } catch { /* The in-memory receipt still works. */ }
}

function restoreReceipt(maker = ''): Receipt | null {
  try {
    const saved = maker ? sessionStorage.getItem(receiptKey + ':' + maker) : null
    const value = JSON.parse(saved ?? sessionStorage.getItem(receiptKey) ?? 'null')
    if (maker && value?.maker !== maker) return null
    if (value && value.preview?.id === value.id && Array.isArray(value.preview.starts) &&
        Array.isArray(value.preview.detectives) && value.preview.detectives.length === 4 &&
        [...value.preview.starts, ...value.preview.detectives].every((id: number) => Number.isInteger(id) && id >= 1 && id <= 199) &&
        /^\d+$/.test(value.id) && typeof value.transactionId === 'string' &&
        validOpponent(value.opponent, value.maker) && validOpponent(value.maker, value.opponent)) return value
  } catch { /* Start without a receipt when storage is unavailable. */ }
  return null
}

export function useGameSetup(enabled: boolean, connection: ReturnType<typeof useShield>) {
  const { address: maker, reconnect } = connection
  const [savedReceipt, setReceipt] = useState<Receipt | null>(() => restoreReceipt(maker))
  const receipt = !maker || savedReceipt?.maker === maker ? savedReceipt : null
  useEffect(() => {
    setReceipt(restoreReceipt(maker))
  }, [maker])
  const [nextPreview, setPreview] = useState<CreationPreview>(firstSetup)
  const preview = receipt?.preview ?? nextPreview
  const [live, setLive] = useState(false)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [revision, setRevision] = useState(0)
  const [choice, setChoice] = useState<{ game: string; station: number } | null>(null)
  const [opponent, setOpponent] = useState(endpoint === localNode ? localOpponent : '')
  const [working, setWorking] = useState(false)
  const request = useRef(false)
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const locked = connection.busy || working || Boolean(receipt) || confirmed !== null
  const starts = preview.starts.filter(id => !preview.detectives.includes(id))
  const station = choice?.game === preview.id && starts.includes(choice.station) ? choice.station : null

  useEffect(() => {
    if (!enabled || locked) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function read() {
      try {
        const next = await api.creationPreview(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
        if (controller.signal.aborted) return
        setPreview(next)
        setChoice(current => current?.game === next.id ? current : null)
        setLive(true)
        setLoadError(null)
      } catch (e) {
        if (controller.signal.aborted) return
        setLive(false)
        setLoadError(e instanceof Error ? e : new Error('Could not reach the ledger.'))
      }
      timer = setTimeout(read, 10000)
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [enabled, revision, locked])

  useEffect(() => {
    if (!enabled || !receipt) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function check(pending: Receipt) {
      try {
        if (maker !== pending.maker || wallet.account?.address !== pending.maker || wallet.network !== Network.TESTNET) {
          setStatus('Reconnect the submitting Mr. X account to check confirmation.')
          return
        }
        const result = await wallet.transactionStatus(pending.transactionId)
        if (controller.signal.aborted) return
        if (isSuccessfulTransactionStatus(result.status)) {
          const game = await api.getGame(pending.id, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
          if (controller.signal.aborted) return
          if (game) {
            if (game.misterx.addr === pending.maker && game.detectives[0].addr === pending.opponent && game.map_id === londonMapId) {
              setConfirmed(pending.id)
            } else {
              setError('Another game took this ID. Choose a start for the next game.')
              setChoice(null)
            }
            storeReceipt(pending.maker, null)
            setReceipt(null)
            return
          }
        } else if (isTerminalTransactionStatus(result.status)) {
          storeReceipt(pending.maker, null)
          setReceipt(null)
          setError('Shield reported ' + result.status + '. Review your setup and try again.')
          return
        }
        setStatus('Waiting for confirmation on testnet…')
      } catch (e) {
        if (controller.signal.aborted || handleShieldLock(e, maker)) return
        setStatus('Checking the ledger again shortly. You can also check Shield.')
      }
      timer = setTimeout(() => void check(pending), 4000)
    }
    void check(receipt)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [receipt, enabled, maker])

  function choose(id: number) {
    if (locked || !starts.includes(id)) return
    setChoice({ game: preview.id, station: id })
    setError('')
  }

  async function submit() {
    if (request.current || receipt || !shieldEnabled || !live || station === null) return
    if (!maker) return reconnect()
    request.current = true
    setWorking(true)
    setError('')
    try {
      const other = opponent.trim()
      if (!validOpponent(other, maker)) throw new Error('Enter another player’s Aleo address.')
      const next = await api.creationPreview(AbortSignal.timeout(12000))
      setPreview(next)
      if (next.id !== preview.id || !next.starts.includes(station) || next.detectives.includes(station)) {
        setChoice(null)
        throw new Error('The setup changed. Choose a secret station for the new game.')
      }
      const { transactionId } = await createWithShield(maker, next.id, station, other)
      const pending = { preview: next, id: next.id, opponent: other, maker, transactionId }
      logSubmission(next.id, transactionId, maker, 'Create game')
      storeReceipt(maker, pending)
      setStatus('Waiting for confirmation on testnet…')
      setReceipt(pending)
    } catch (e) {
      if (!handleShieldLock(e, maker)) setError(e instanceof Error ? e.message : 'Shield could not complete the request.')
    } finally {
      request.current = false
      setWorking(false)
    }
  }

  function startAgain() {
    setChoice(null)
    setConfirmed(null)
    setLive(false)
    setRevision(n => n + 1)
  }

  return { preview, live, loadError, starts, station, choose, maker, opponent, setOpponent, receipt,
    confirmed, locked, working: working || connection.busy, error, status, submit, reconnect,
    startAgain, refresh: () => setRevision(n => n + 1) }
}

export function CreateGamePanel({ setup }: { setup: ReturnType<typeof useGameSetup> }) {
  const { preview, station, live, locked, opponent, maker, receipt, confirmed } = setup
  const local = endpoint === localNode
  const other = opponent.trim()
  const valid = validOpponent(other, local ? localMaker : maker)
  return <section className="piece-panel creation">
    <div className="file-heading"><h2>Case file</h2><span>{live || receipt || confirmed !== null ? 'Game #' + preview.id : 'Setup preview'}</span></div>
    <div className="role-card">
      <div><span className="field-caption">Your role</span><strong>Mr. X</strong></div>
      <img src={portrait} width="480" height="480" alt=""/>
    </div>
    <div className="file-body">
    {confirmed !== null ? <><p role="status">Game #{confirmed} is confirmed. You have the first move.</p>
      <a className="case-link" href={'/games/' + confirmed}>Open game #{confirmed} →</a>
      <button className="create-button" onClick={setup.startAgain}>Set up another game</button></>
    : receipt ? <><p role="status">Game #{receipt.id} submitted. {setup.status}</p>
      <small className="receipt">Shield receipt · {receipt.transactionId}</small>
      {!maker && <button className="finish-moving" disabled={setup.working} onClick={() => void setup.reconnect()}>Reconnect Shield to check status</button>}</>
    : <>
      <div className="deployment">
        <h3 className="field-caption">Detective positions</h3>
        <ul>{preview.detectives.map(id => <li key={id}><svg viewBox="-16 -16 32 36" aria-hidden="true"><PlayerPiece role="detective"/></svg>{id}</li>)}</ul>
      </div>
      <h3 className="start-title">Choose your hideout</h3>
      <p aria-live="polite">{station === null ? `Pick one of the ${setup.starts.length} dark-ringed stations on the map.` : 'Secret starting station · ' + station}</p>
      {station !== null && <label className="setup-label">Detective’s Aleo address
        <input value={opponent} onChange={event => setup.setOpponent(event.target.value)} placeholder="aleo1…" disabled={locked}
          autoComplete="off" autoCapitalize="none" spellCheck={false}/>
      </label>}
      {shieldEnabled && (live || maker) && <button className="create-button" disabled={!live || station === null || locked || Boolean(maker && !valid)}
        onClick={() => void setup.submit()}>{setup.working ? 'Waiting for Shield…' : maker ? 'Create game' : 'Connect Shield'}</button>}
      {station !== null && other && !valid && <p className="error">Enter another player’s Aleo address.</p>}
      {local && live && station !== null && valid && <details><summary>Create on localhost</summary>
        <p>Run from the repository root with the local test account.</p>
        <code>python3 contracts/scripts/local_node.py --create {preview.id} {station} {other}</code>
      </details>}
      {!live && <p className="setup-note" role="status">{setup.loadError
        ? <>Preview only. {setup.loadError.message} <button onClick={setup.refresh}>Refresh</button></>
        : 'Reading the next setup from the ledger…'}</p>}
    </>}
    {setup.error && <p className="error" role="alert">{setup.error}</p>}
    </div>
  </section>
}
