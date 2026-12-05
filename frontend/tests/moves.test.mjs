import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import tree from '../src/aleo/londonTree.json' with {type:'json'}
import { amendSquad, detectiveDestinations, detectiveStations, destinations, moveLiteral, resolveSquad, retire } from '../src/aleo/moves.ts'

const roads = readFileSync(new URL('../../maps/scotland_yard.csv', import.meta.url), 'utf8').trim()
  .split(/\r?\n/).slice(1).map(row => {const [a,b,mask] = row.split(',').map(Number); return {a,b,mask}})
  .sort((a,b) => a.a - b.a || a.b - b.b)
test('every London edge yields the same nine Merkle siblings in either direction', () => {
  assert.deepEqual(tree.map(l => l.length), [512,256,128,64,32,16,8,4,2,1])
  assert.equal(tree[9][0], '1471082107008040752700863898781691133555468500434209567185051232019715679767')
  roads.forEach(({a,b,mask}, index) => {
    for (const [from,to] of [[a,b],[b,a]]) {
      const literal = moveLiteral(from, {to,ticket:8}, roads, tree)
      assert.ok(literal.includes('leaf_index: ' + index + 'u16'))
      assert.ok(literal.includes('transport_mask: ' + mask + 'u8'))
      const siblings = Array.from(literal.matchAll(/(\d+)field/g), m => m[1])
      assert.deepEqual(siblings, tree.slice(0,9).map((lvl, n) => lvl[(index >> n) ^ 1]))
    }
  })
  assert.equal(moveLiteral(0, retire, roads, tree).match(/0field/g).length,9)
})

test('inventory, concealed ferries, double fares and squad occupancy constrain destinations', () => {
  const player = {tickets_taxi:1,tickets_bus:0,tickets_underground:0,tickets_concealed:1}
  const edges = [{a:1,b:2,mask:3},{a:1,b:3,mask:8},{a:1,b:4,mask:1}]
  assert.deepEqual(destinations(edges, 1, player, [4]).map(d => d.tickets), [[1,8],[8]])
  assert.deepEqual(destinations(edges, 1, player, [4], 8), [{id:2,mask:1,tickets:[1]}])
  const squad = {detectives:[1,2,3,4].map(pos => ({position_trace:[pos,0]}))}
  assert.deepEqual(detectiveStations(squad,[{to:5,ticket:1},retire],2), [5,2,3,4])
})

test('out-of-order plans reserve destinations and undo only clears dependent moves', () => {
  const squad = {detectives:[1,2,3,4].map(pos => ({
    position_trace:[pos], lost:false, tickets_taxi:10, tickets_bus:8, tickets_underground:4, tickets_concealed:0,
  }))}
  const streets = [[1,5],[2,5],[1,2],[3,6],[4,7]].map(([a,b]) => ({a,b,mask:1}))
  const leg = to => ({to,ticket:1})
  let {next} = amendSquad(squad, [], 3, leg(7))
  next = amendSquad(squad, next, 1, leg(5)).next
  assert.deepEqual(detectiveDestinations(streets, squad, next, 0), [])
  next = amendSquad(squad, next, 1).next
  next = amendSquad(squad, next, 0, leg(5)).next
  assert.deepEqual(detectiveDestinations(streets, squad, next, 1).map(o => o.id), [1])
  next = amendSquad(squad, next, 1, leg(1)).next
  const undone = amendSquad(squad, next, 0, retire)
  assert.deepEqual(undone.cleared, [2])
  assert.equal(undone.next[1], undefined)
  assert.deepEqual(undone.next[3], leg(7))
})

test('only unavoidable no-moves are filled in, respecting contract order and the full trace', () => {
  const game = {detectives:[1, 2, 3, 4].map(pos => ({
    position_trace:[pos], ticket_trace:[], tickets_taxi:1, tickets_bus:0, tickets_underground:0, tickets_concealed:0,
  }))}
  const roads = [[1,5],[1,2],[3,5]].map(([a,b]) => ({a,b,mask:1}))
  const toFive = {to:5,ticket:1}
  assert.deepEqual(resolveSquad(roads, game, []), [undefined, undefined, undefined, retire])
  assert.deepEqual(resolveSquad(roads, game, [toFive]), [toFive, undefined, retire, retire])
  assert.deepEqual(resolveSquad(roads, game, [undefined, undefined, toFive]), [undefined, undefined, toFive, retire])
  game.detectives[0].tickets_taxi = 0
  assert.deepEqual(resolveSquad(roads, game, []), [retire, retire, undefined, retire])
  game.detectives[2].ticket_trace = Array(24).fill(1)
  assert.deepEqual(resolveSquad(roads, game, []), Array(4).fill(retire))
})
