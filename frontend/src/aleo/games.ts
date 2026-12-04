// The public Game mapping contains only Mister X's scheduled sightings during play.
export interface Player {
  addr: string
  position_trace: number[]
  ticket_trace: number[]
  tickets_taxi: number
  tickets_bus: number
  tickets_underground: number
  tickets_concealed: number
  tickets_double_move: number
  lost: boolean
}

export interface Game {
  id: string
  map_id: string
  status: 'ongoing' | 'misterx_won' | 'detectives_won'
  turn: 'misterx' | 'detectives'
  misterx: Player
  detectives: Player[]
  /** Original public Game argument for the move transitions. */
  plaintext: string
}

function struct(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected an Aleo struct.')
  }
  return value as Record<string, unknown>
}

function decimalId(value: string) {
  if (!/^(0|[1-9]\d{0,19})$/.test(value) || BigInt(value) > 18446744073709551615n) {
    throw new Error('Expected a decimal u64 ID.')
  }
  return value
}

function u64(value: unknown) {
  if (typeof value !== 'string' || !value.endsWith('u64')) throw new Error('Expected u64.')
  return decimalId(value.slice(0, -3))
}

function byte(value: unknown) {
  const match = typeof value === 'string' && /^(\d{1,3})u8$/.exec(value)
  if (!match || Number(match[1]) > 255) throw new Error('Expected u8.')
  return Number(match[1])
}

function array(value: unknown, length: number): unknown[] {
  if (!Array.isArray(value) || value.length !== length) throw new Error('Unexpected game array length.')
  return value
}

function address(value: unknown) {
  if (typeof value !== 'string' || !/^aleo1[a-z0-9]{58}$/.test(value)) throw new Error('Expected an Aleo address.')
  return value
}

function player(value: unknown): Player {
  const p = struct(value)
  if (typeof p.lost !== 'boolean') throw new Error('Expected a boolean lost flag.')
  return {
    addr: address(p.addr),
    position_trace: array(p.position_trace, 25).map(byte),
    ticket_trace: array(p.ticket_trace, 24).map(byte),
    tickets_taxi: byte(p.tickets_taxi),
    tickets_bus: byte(p.tickets_bus),
    tickets_underground: byte(p.tickets_underground),
    tickets_concealed: byte(p.tickets_concealed),
    tickets_double_move: byte(p.tickets_double_move),
    lost: p.lost,
  }
}

function decodeGame(id: string, plaintext: string): Game {
  // For this schema the only atoms are field names, typed integers, addresses
  // and booleans. Quoting the tokens preserves u64 precision and JSON nesting.
  const json = plaintext.replace(/\w+/g, atom =>
    atom === 'true' || atom === 'false' ? atom : JSON.stringify(atom))
  const game = struct(JSON.parse(json))
  const status = (['ongoing', 'misterx_won', 'detectives_won'] as const)[byte(game.status)]
  const turn = (['misterx', 'detectives'] as const)[byte(game.turn)]
  if (!status || !turn) throw new Error('Unknown game status or turn.')
  return {
    id, plaintext, map_id: u64(game.map_id), status, turn,
    misterx: player(game.misterx),
    detectives: array(game.detectives, 4).map(player),
  }
}

interface PageOptions {
  limit?: number
  signal?: AbortSignal
}

function pageLimit(limit = 8) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error('Page size must be 1–20.')
  return BigInt(limit)
}

export function createGameQueries({
  endpoint = 'https://api.explorer.provable.com/v1/testnet',
  programId = 'scotlandyard.aleo',
} = {}) {
  const base = endpoint.replace(/\/+$/, '') + '/program/' + encodeURIComponent(programId)

  async function read(path: string, signal?: AbortSignal): Promise<unknown> {
    const response = await fetch(base + path, { signal })
    if (!response.ok) throw new Error(`Game query failed (HTTP ${response.status}).`)
    return response.json()
  }

  async function mapping(name: string, key: string, signal?: AbortSignal) {
    const value = await read('/mapping/' + name + '/' + encodeURIComponent(key), signal)
    if (value !== null && typeof value !== 'string') throw new Error('Unexpected mapping value.')
    return value
  }

  async function nextGameId(signal?: AbortSignal) {
    const value = await mapping('game_counter__', 'false', signal)
    return value === null ? '0' : u64(value)
  }

  async function getGame(id: string, signal?: AbortSignal) {
    const plaintext = await mapping('games', decimalId(id) + 'u64', signal)
    return plaintext === null ? null : decodeGame(id, plaintext)
  }

  async function getGamesPage({ before, limit, signal }: PageOptions & { before?: string } = {}) {
    const size = pageLimit(limit)
    const end = BigInt(before === undefined ? await nextGameId(signal) : decimalId(before))
    const start = end > size ? end - size : 0n
    const games = await Promise.all(Array.from({ length: Number(end - start) }, async (_, i) => {
      const id = String(end - 1n - BigInt(i))
      const game = await getGame(id, signal)
      if (!game) throw new Error(`Game ${id} is missing from the archive.`)
      return game
    }))
    return { games, nextBefore: start === 0n ? null : String(start) }
  }

  async function getActiveGames(wallet: string, {
    offset = '0', limit, signal,
  }: PageOptions & { offset?: string } = {}) {
    const start = BigInt(decimalId(offset))
    const size = pageLimit(limit)
    const value = await mapping('active_count', address(wallet), signal)
    if (value === null) {
      // Some devnodes return null for both an empty key and an absent mapping.
      const names = await read('/mappings', signal)
      if (!Array.isArray(names) || !names.includes('active_count')) {
        throw new Error('This deployment is missing the active-game index.')
      }
    }
    const count = value === null ? 0n : BigInt(u64(value))
    const end = start + size < count ? start + size : count
    const slots = await Promise.all(Array.from({ length: Number(end > start ? end - start : 0n) }, (_, i) =>
      mapping('active_game', `{player:${wallet},slot:${start + BigInt(i)}u64}`, signal)))
    // Closing a game can remove or swap slots between these requests.
    const ids = new Set(slots.filter(slot => slot !== null).map(u64))
    const boards = await Promise.all(Array.from(ids, id => getGame(id, signal)))
    const games = boards.flatMap(game => {
      if (!game || game.status !== 'ongoing') return []
      const nextPlayer = game.turn === 'misterx' ? game.misterx.addr : game.detectives[0].addr
      return [{ game, yourTurn: wallet === nextPlayer }]
    })
    return { games, count: String(count), nextOffset: end < count ? String(end) : null }
  }

  return { nextGameId, getGame, getGamesPage, getActiveGames }
}
