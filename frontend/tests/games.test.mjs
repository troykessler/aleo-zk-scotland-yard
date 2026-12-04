import assert from 'node:assert/strict'
import test from 'node:test'
import { createGameQueries } from '../src/aleo/games.ts'

const misterx = 'aleo1rhgdu77hgyqd3xjj8ucu3jj9r2krwz6mnzyd80gncr5fxcwlh5rsvzp9px'
const detective = 'aleo1s3ws5tra87fjycnjrwsjcrnw2qxr8jfqqdugnf0xzqqw29q9m5pqem2u4t'

function piece(addr, start) {
  const pos = [start + 'u8', ...Array(24).fill('0u8')]
  return `{addr: ${addr}, position_trace: [${pos}], ticket_trace: [${Array(24).fill('0u8')}],
    tickets_taxi: 10u8, tickets_bus: 8u8, tickets_underground: 4u8,
    tickets_concealed: 0u8, tickets_double_move: 0u8, lost: false}`
}

function board(status = 0, turn = 0) {
  const detectives = [13, 26, 34, 50].map(start => piece(detective, start))
  return `{map_id: 18446744073709551615u64, status: ${status}u8, turn: ${turn}u8,
    misterx: ${piece(misterx, 0)}, detectives: [${detectives}]}`
}

function client(t, entries, signal) {
  const base = 'https://test.invalid/testnet/program/scotlandyard.aleo/'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.startsWith(base))
    assert.equal(options.signal, signal)
    const key = decodeURIComponent(url.slice(base.length))
    assert.ok(Object.hasOwn(entries, key), 'Unexpected request ' + key)
    return Response.json(entries[key])
  })
  return createGameQueries({ endpoint: 'https://test.invalid/testnet/' })
}

test('reads nested public state and keeps u64 precision across archive pages', async t => {
  const signal = new AbortController().signal
  const plaintext = board()
  const entries = {
    'mapping/game_counter__/false': '9007199254740994u64',
    'mapping/games/9007199254740993u64': plaintext,
    'mapping/games/9007199254740992u64': board(2, 1),
    'mapping/games/0u64': plaintext,
  }
  const api = client(t, entries, signal)
  const page = await api.getGamesPage({ limit: 1, signal })
  assert.equal(page.nextBefore, '9007199254740993')
  const [game] = page.games
  assert.equal(game.id, page.nextBefore)
  assert.equal(game.map_id, '18446744073709551615')
  assert.equal(game.plaintext, plaintext)
  assert.deepEqual(game.detectives.map(p => p.position_trace[0]), [13, 26, 34, 50])
  assert.equal(game.misterx.position_trace[0], 0)
  entries['mapping/game_counter__/false'] = '9007199254740995u64'
  const older = await api.getGamesPage({ before: page.nextBefore, limit: 1, signal })
  assert.equal(older.games[0].id, '9007199254740992')
  assert.equal(older.games[0].status, 'detectives_won')
  assert.equal((await api.getGamesPage({ before: '1', signal })).nextBefore, null)
})

test('loads only wallet slots and handles a lobby shrinking between reads', async t => {
  const api = client(t, {
    ['mapping/active_count/' + detective]: '5u64',
    [`mapping/active_game/{player:${detective},slot:1u64}`]: '19u64',
    [`mapping/active_game/{player:${detective},slot:2u64}`]: '6u64',
    [`mapping/active_game/{player:${detective},slot:3u64}`]: null,
    'mapping/games/19u64': board(0, 1),
    'mapping/games/6u64': board(1, 1),
  })
  const { games, count, nextOffset } = await api.getActiveGames(detective, { offset: '1', limit: 3 })
  assert.equal(count, '5')
  assert.equal(nextOffset, '4')
  assert.deepEqual(games.map(({ game, yourTurn }) => [game.id, yourTurn]), [['19', true]])
})

test('distinguishes empty mappings, an old deployment and invalid values', async t => {
  const entries = {
    'mapping/game_counter__/false': null, 'mapping/games/0u64': null,
    ['mapping/active_count/' + misterx]: null, mappings: ['active_count'],
  }
  const api = client(t, entries)
  assert.deepEqual(await api.getGamesPage(), { games: [], nextBefore: null })
  assert.deepEqual(await api.getActiveGames(misterx), { games: [], count: '0', nextOffset: null })
  assert.equal(await api.getGame('0'), null)
  entries.mappings = ['games']
  await assert.rejects(api.getActiveGames(misterx), /missing the active-game index/)
  entries['mapping/games/0u64'] = board().replace('10u8', '256u8')
  await assert.rejects(api.getGame('0'), /Expected u8/)
  await assert.rejects(api.getGame('18446744073709551616'), /u64 ID/)
  await assert.rejects(api.getGamesPage({ limit: 0 }), /Page size/)
})

test('validates the London board and the atomic creation preview', async t => {
  const starts = [13,26,29,34,50,53,91,94,103,112,117,132,138,141,155,174,197,198]
  const snapshot = stops => `{game_id: 9007199254740993u64, starts: [${starts.map(n=>n+'u8')}], detectives: [${stops.map(n=>n+'u8')}]}`
  const key = 'mapping/creation_preview__/false'
  const entries = {
    [key]: snapshot([132,155,13,112]),
    'mapping/maps/0u64': '1471082107008040752700863898781691133555468500434209567185051232019715679767field',
  }
  const api = client(t, entries)
  assert.deepEqual(await api.creationPreview(), { id: '9007199254740993', starts, detectives: [132,155,13,112] })
  for (const invalid of [[132,132,13,112], [132,155,13,1]]) {
    entries[key] = snapshot(invalid)
    await assert.rejects(api.creationPreview(), /starting positions/)
  }
  entries[key] = null
  await assert.rejects(api.creationPreview(), /no published creation preview/)
  for (const root of [null, '12field']) {
    entries['mapping/maps/0u64'] = root
    await assert.rejects(api.creationPreview(), /London map/)
  }
})
