import csv from '../../../maps/scotland_yard.csv?raw'
import { stationPositions } from './stations'

export const modes = [
  { bit: 1, name: 'Taxi', color: '#ffca26' },
  { bit: 2, name: 'Bus', color: '#22ad90' },
  { bit: 4, name: 'Underground', color: '#f14986' },
  { bit: 8, name: 'Ferry', color: '#294d67' },
] as const

export type Mode = typeof modes[number]['name']
export const edges = csv.trim().split(/\r?\n/).slice(1).map(row => {
  const [a, b, mask] = row.split(',').map(Number)
  if (!stationPositions[a] || !stationPositions[b] || mask < 1 || mask > 15) {
    throw new Error('Station layout and route CSV do not match at ' + row)
  }
  return { a, b, mask }
})

export const stationIds = [...new Set(edges.flatMap(({ a, b }) => [a, b]))].sort((a, b) => a - b)
export const stationServices = new Map<number, number>()
for (const { a, b, mask } of edges) {
  stationServices.set(a, (stationServices.get(a) ?? 0) | mask)
  stationServices.set(b, (stationServices.get(b) ?? 0) | mask)
}

export function connections(id: number) {
  return edges.filter(({ a, b }) => a === id || b === id)
    .map(({ a, b, mask }) => ({ id: a === id ? b : a, mask }))
    .sort((a, b) => a.id - b.id)
}
