import bends from './routeBends.json'
import { edges, modes } from './network'
import { stationPositions } from './stations'

type Point = readonly [number, number]
const waypoints: Record<string, number[][]> = bends

// Endpoints and available modes always come from the CSV. Intermediate points
// are drawing geometry, including pass-through stations where a service cannot stop.
function streetPath(points: Point[], lane: number) {
  const first = points[0], last = points[points.length - 1]
  const dx = last[0] - first[0], dy = last[1] - first[1]
  const side = Math.sign(Math.abs(dx) >= Math.abs(dy) ? dx : dy)
  // Offset both adjacent segments by the same perpendicular distance at a bend.
  // Limit sharp miters so they stay inside the street at tight corners.
  const normals = points.slice(1).map(([x, y], i): Point => {
    const [u, v] = points[i]
    const length = Math.hypot(x - u, y - v)
    return [(v - y) / length, (x - u) / length]
  })
  const line = points.map(([x, y], i): Point => {
    const a = normals[Math.max(0, i - 1)], b = normals[Math.min(i, normals.length - 1)]
    const distance = side * lane / Math.max(0.75, 1 + a[0] * b[0] + a[1] * b[1])
    return [x + distance * (a[0] + b[0]), y + distance * (a[1] + b[1])]
  })
  let d = 'M' + line[0].join(',')
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[i - 1], p = line[i], b = line[i + 1]
    const before = Math.hypot(a[0] - p[0], a[1] - p[1])
    const after = Math.hypot(b[0] - p[0], b[1] - p[1])
    if (!before || !after) continue
    const bend = Math.min(before / 2, after / 2, 6)
    const inset = (q: Point, length: number) =>
      p.map((v, axis) => (v + (q[axis] - v) * bend / length).toFixed(1)).join(',')
    d += ' L' + inset(a, before) + ' Q' + p.map(v => v.toFixed(1)).join(',') + ' ' + inset(b, after)
  }
  return d + ' L' + line[line.length - 1].join(',')
}

const routes = edges.flatMap(({ a, b, mask }) =>
  modes.filter(mode => mask & mode.bit).map(mode => {
    const key = [a, b, mode.bit].join('-')
    const via = waypoints[key]
    if (!via) throw new Error('Missing board route geometry for ' + key)
    const trace: Point[] = [stationPositions[a], ...via.map(([x, y]): Point => [x, y]), stationPositions[b]]
    const points = trace.filter(([x, y], i) => !i || x !== trace[i - 1][0] || y !== trace[i - 1][1])
    const lane = mode.bit === 2 ? 4.2 : mode.bit === 4 ? -4.8 : 0
    // Both lines bend back at the southern edge. Choose lane sides that stay
    // continuous with the bus lane approaching 187 from station 128.
    const reverse = key === '128-185-4' || key === '185-187-2'
    return { key, a, b, mode, d: streetPath(points, reverse ? -lane : lane) }
  }),
)

export function routeForMove(from: number, to: number, mask: number) {
  const low = Math.min(from, to), high = Math.max(from, to)
  return routes.find(r => r.a === low && r.b === high && (r.mode.bit & mask))
}

export const surfaceStreets = [...new Set(routes.filter(route => route.mode.bit <= 2).map(route => route.d))].join(' ')

const [taxi, bus, underground, ferry] = modes
function layer(mode: typeof modes[number]) {
  return { mode, routes: routes.filter(route => route.mode === mode) }
}
export const ferryLayer = layer(ferry)
export const landLayers = [underground, bus, taxi].map(layer)
