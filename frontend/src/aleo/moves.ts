import type { Game, Player } from './games'

export const tickets = [
  { bit: 1, name: 'Taxi', balance: 'tickets_taxi' },
  { bit: 2, name: 'Bus', balance: 'tickets_bus' },
  { bit: 4, name: 'Underground', balance: 'tickets_underground' },
  { bit: 8, name: 'Concealed', balance: 'tickets_concealed' },
] as const

export interface Leg { to: number; ticket: number }
export interface Road { a: number; b: number; mask: number }

export const retire: Leg = { to: 0, ticket: 0 }
export const maxMoves = 24
export const lastStation = (player: Player) => player.position_trace.filter(Boolean).at(-1) ?? 0
export const steps = (player: Player) => player.ticket_trace.filter(Boolean).length
export const ticketName = (bit: number) => tickets.find(ticket => ticket.bit === bit)?.name ?? '—'

export function destinations(roads: Road[], from: number, player: Player, occupied: number[], spent: number = 0) {
  return roads.filter(road => road.a === from || road.b === from).flatMap(({a, b, mask}) => {
    const id = a === from ? b : a
    if (occupied.includes(id)) return []
    const available = tickets.filter(t => (t.bit === 8 || (t.bit & mask)) && player[t.balance] > Number(t.bit === spent))
    if (!available.length) return []
    const visibleMask = available.reduce((bits, t) => bits | (t.bit === 8 ? mask : t.bit), 0)
    return [{ id, mask: visibleMask, tickets: available.map(t => t.bit) }]
  }).sort((a, b) => a.id - b.id)
}

export function detectiveStations(game: Game, draft: (Leg | undefined)[], before: number) {
  return game.detectives.map((p, i) => (i < before && draft[i]?.to) || lastStation(p))
}

// Earlier detectives can free a station before a later detective moves.
// Later reservations affect planning, but cannot force an earlier detective out.
export function resolveSquad(roads: Road[], game: Game, draft: (Leg | undefined)[]) {
  const occupied = game.detectives.map(lastStation)
  return game.detectives.map((player, index) => {
    if (player.lost || steps(player) >= maxMoves) return retire
    const leg = draft[index]
    if (leg) {
      occupied[index] = leg.to || occupied[index]
      return leg
    }
    if (!destinations(roads, occupied[index], player, occupied).length) return retire
    occupied[index] = 0
    return undefined
  })
}

export function detectiveDestinations(roads: Road[], game: Game, draft: (Leg | undefined)[], slot: number) {
  const player = game.detectives[slot]
  if (player.lost) return []
  const occupied = detectiveStations(game, draft, slot).filter((_, i) => i !== slot)
  // Reserve destinations already picked for detectives who resolve later.
  for (const leg of draft.slice(slot + 1)) if (leg?.to) occupied.push(leg.to)
  return destinations(roads, lastStation(player), player, occupied)
}

export function amendSquad(game: Game, draft: (Leg | undefined)[], slot: number, leg?: Leg) {
  const next = [...draft]
  next[slot] = leg
  const positions = game.detectives.map(lastStation)
  const cleared: number[] = []
  for (let i = 0; i < next.length; i++) {
    const move = next[i]
    if (!move?.to) continue
    if (positions.some((station, other) => other !== i && station === move.to)) {
      next[i] = undefined
      cleared.push(i + 1)
    } else positions[i] = move.to
  }
  return { next, cleared }
}

// Leaves follow the generator's numeric (low, high) sort. Both directions use the same path.
export function moveLiteral(from: number, leg: Leg, roads: Road[], tree: string[][]) {
  const low = Math.min(from, leg.to), high = Math.max(from, leg.to)
  const index = leg.to ? roads.findIndex(e => e.a === low && e.b === high) : 0
  if (index < 0) throw new Error('The selected stations have no direct route.')
  const mask = leg.to ? roads[index].mask : 0
  let cursor = index
  const proof = tree.slice(0, -1).map(level => {
    const sibling = leg.to ? level[cursor ^ 1] : '0'
    cursor >>>= 1
    return sibling + 'field'
  })
  return '{ leaf_index: ' + index + 'u16, merkle_proof: [' + proof.join(', ') +
    '], to_position: ' + leg.to + 'u8, transport_mask: ' + mask + 'u8, ticket: ' + leg.ticket + 'u8 }'
}
