import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import bends from '../src/map/routeBends.json' with { type: 'json' }
import { stationPositions } from '../src/map/stations.ts'

test('the street atlas covers every CSV station and every permitted transport connection', () => {
  const csv = readFileSync(new URL('../../maps/scotland_yard.csv', import.meta.url), 'utf8')
  const rows = csv.trim().split(/\r?\n/).slice(1).map(row => row.split(',').map(Number))
  const stations = new Set(rows.flatMap(([a, b]) => [String(a), String(b)]))
  assert.deepEqual(new Set(Object.keys(stationPositions)), stations)
  const services = rows.flatMap(([a, b, mask]) =>
    [1, 2, 4, 8].filter(bit => mask & bit).map(bit => [a, b, bit].join('-')))
  assert.deepEqual(Object.keys(bends).sort(), services.sort())
  for (const [key, points] of Object.entries(bends)) {
    assert.ok(points.every(p => p.length === 2 && p.every(Number.isFinite)), key)
  }
})
