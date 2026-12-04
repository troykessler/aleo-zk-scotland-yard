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

test('only scheduled public sightings become pins and a repeat visit updates the existing station', async () => {
  const { publicSightings } = await import('../src/map/sightings.ts')
  const trace = Array(25).fill(0)
  trace[0] = 132
  trace[3] = 26
  trace[4] = 27
  trace[8] = 155
  trace[13] = 26
  assert.deepEqual(publicSightings(trace, 2), [])
  assert.deepEqual(publicSightings(trace, 3), [{ station:26, move:3, opacity:1 }])
  const [past] = publicSightings(trace, 4)
  assert.ok(past.opacity < 1)
  const [older, current] = publicSightings(trace, 8)
  assert.ok(older.opacity < past.opacity)
  assert.equal(current.opacity, 1)
  assert.deepEqual(publicSightings(trace, 13).map(pin => [pin.station,pin.move]), [[26,13],[155,8]])
})
