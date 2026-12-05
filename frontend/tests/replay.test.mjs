import test from 'node:test'
import assert from 'node:assert/strict'
import { readReplay, replayFrames, squadTurns } from '../src/aleo/replay.ts'

const player = (n, lost = false) => ({ticket_trace:Array(n).fill(1), lost})
test('replays a double before the squad, counts retirement once and supports a final partial double', () => {
  const game = {misterx:player(4), detectives:[player(1,true),player(2),player(0,true),player(2)]}
  assert.equal(squadTurns(game),2)
  assert.deepEqual(replayFrames(game,[2,3]).map(f => [f.x,f.squad]), [[0,0],[1,0],[2,0],[2,1],[3,1],[3,2],[4,2]])
  assert.throws(() => replayFrames(game,[1,2]))
  assert.throws(() => replayFrames(game,[2,2]))
})
test('regular turns and a game closed without moving need no archive', async () => {
  for (const n of [0,3]) {
    const game = {misterx:{...player(n),tickets_double_move:2},detectives:Array(4).fill(player(n))}
    const frames = await readReplay(game, 'unused', 'unused', new AbortController().signal)
    assert.equal(frames.length, n * 2 + 1)
    assert.deepEqual(frames.at(-1), {x:n,squad:n,actor:n ? 'detective' : 'start'})
  }
})
