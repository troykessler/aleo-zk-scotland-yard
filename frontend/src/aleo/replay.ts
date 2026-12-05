import { decodeGame, type Game } from './games.ts'

export type ReplayFrame = { x: number; squad: number; actor: 'start' | 'misterX' | 'detective' }
const played = (trace: number[]) => trace.filter(Boolean).length
export function squadTurns(game: Game) {
  // Retirement is permanent and consumes a squad turn without adding a ticket.
  return Math.max(...game.detectives.map(p => played(p.ticket_trace) + Number(p.lost)))
}

export function replayFrames(game: Game, squadAfter: number[]): ReplayFrame[] {
  const total = played(game.misterx.ticket_trace)
  let x = 0, squad = 0
  const frames: ReplayFrame[] = [{x, squad, actor:'start'}]
  for (const stop of squadAfter) {
    if (!Number.isInteger(stop) || stop <= x || stop > x + 2 || stop > total) throw new Error('Invalid squad turn history.')
    while (x < stop) frames.push({x:++x, squad, actor:'misterX'})
    frames.push({x, squad:++squad, actor:'detective'})
  }
  if (squad !== squadTurns(game) || total - x > 1) throw new Error('Incomplete squad turn history.')
  // A losing second leg can leave one recorded Mr. X move after the final squad turn.
  if (x < total) frames.push({x:++x, squad, actor:'misterX'})
  return frames
}

type Transition = { program: string; function: string; inputs: {value?: string}[] }
type Transaction = { execution?: { transitions: Transition[] } }
export async function readReplay(game: Game, endpoint: string, program: string, signal: AbortSignal) {
  const rounds = squadTurns(game)
  if (game.misterx.tickets_double_move === 2 || !rounds) {
    return replayFrames(game, Array.from({length:rounds}, (_, i) => i + 1))
  }
  const stops = new Map<number, number>()
  function collect(tx: Transaction) {
    for (const t of tx.execution?.transitions ?? []) {
      if (t.program !== program || t.function !== 'move_detectives' || t.inputs[0]?.value !== game.id + 'u64') continue
      const before = decodeGame(game.id, t.inputs[1].value!)
      const round = 1 + Math.max(...before.detectives.map(p => played(p.ticket_trace)))
      stops.set(round, played(before.misterx.ticket_trace))
    }
  }
  async function get(url: string) {
    const response = await fetch(url, {signal:AbortSignal.any([signal, AbortSignal.timeout(15000)])})
    if (!response.ok) throw new Error('Could not read the public turn history.')
    return response.json()
  }
  if (endpoint === 'https://api.explorer.provable.com/v1/testnet') {
    const base = 'https://api.provable.com/v2/testnet'
    const query = new URLSearchParams({limit:'20'})
    while (stops.size < rounds) {
      const page = await get(base + '/programs/' + encodeURIComponent(program) + '/latest-calls/paginated?' + query)
      const calls = page.calls.filter((c: {function_id:string; status:string}) => c.function_id === 'move_detectives' && c.status === 'Accepted')
      for (let i = 0; i < calls.length && stops.size < rounds; i += 4) {
        const txs = await Promise.all(calls.slice(i,i+4).map((c: {transaction_id:string}) => get(base + '/transaction/' + encodeURIComponent(c.transaction_id))))
        txs.forEach(collect)
      }
      const cursor = page.next_cursor
      if (page.calls.length < 20 || !cursor || cursor.transition_id === query.get('cursor_transition_id')) break
      query.set('cursor_block_number', String(cursor.block_number))
      query.set('cursor_transition_id', cursor.transition_id)
    }
  } else {
    // Local nodes expose blocks directly without Provable's program-call index.
    let end = Number(await get(endpoint + '/block/height/latest')) + 1
    while (end > 0 && stops.size < rounds) {
      const start = Math.max(0, end - 20)
      const blocks = await get(endpoint + '/blocks?start=' + start + '&end=' + end)
      for (const block of blocks) for (const entry of block.transactions) {
        if (entry.status === 'accepted' && entry.transaction) collect(entry.transaction)
      }
      end = start
    }
  }
  return replayFrames(game, Array.from({length:rounds}, (_, i) => stops.get(i + 1) ?? 0))
}
