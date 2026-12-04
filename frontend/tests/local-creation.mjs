import assert from 'node:assert/strict'
import { createGameQueries } from '../src/aleo/games.ts'

const api = createGameQueries({ endpoint: 'http://127.0.0.1:3030/testnet' })
const maker = 'aleo1rhgdu77hgyqd3xjj8ucu3jj9r2krwz6mnzyd80gncr5fxcwlh5rsvzp9px'
const opponent = 'aleo1s3ws5tra87fjycnjrwsjcrnw2qxr8jfqqdugnf0xzqqw29q9m5pqem2u4t'
const preview = await api.creationPreview()
assert.equal(preview.id, await api.nextGameId())
assert.equal(preview.starts.length, 18)
assert.equal(preview.detectives.length, 4)
if (process.argv[2] === 'before') {
  assert.equal(preview.id, '0')
  assert.deepEqual(preview.detectives, [132, 155, 13, 112])
  console.log(JSON.stringify([preview.starts.find(id => !preview.detectives.includes(id)), preview.detectives[0]]))
} else {
  assert.equal(preview.id, '1')
  assert.deepEqual(preview.detectives, [103, 26, 13, 174])
  const tx = await (await fetch('http://127.0.0.1:3030/testnet/transaction/' + process.argv[3])).json()
  const transition = tx.execution.transitions[0]
  assert.equal(transition.function, 'create_game')
  assert.deepEqual(transition.inputs.map(i => i.type), ['private', 'private', 'public', 'public'])
  assert.deepEqual(transition.outputs.map(o => o.type), ['record', 'future'])
  const args = transition.outputs[1].value.replace(/\s/g, '').split('arguments:')[1]
  assert.equal(args, `[0u64,0u64,${opponent},[132u8,155u8,13u8,112u8],${maker}]}`)
  const game = await api.getGame('0')
  assert.equal(game.misterx.addr, maker)
  assert.ok(game.misterx.position_trace.every(n => n === 0))
  assert.deepEqual(game.detectives.map(p => p.position_trace[0]), [132, 155, 13, 112])
  assert.equal(game.turn, 'misterx')
  for (const address of [maker, opponent]) {
    const { games } = await api.getActiveGames(address)
    assert.equal(games.length, 1)
    assert.equal(games[0].game.id, '0')
  }
  assert.equal((await api.getGamesPage()).games.length, 1)
  console.log('Verified creation, secret trace privacy in public state, both player indexes, archive and next setup.')
}
