import { stationPositions } from './stations'

export const pieces = {
  misterX: { name: 'Mr. X', color: '#283337' },
  detective: { name: 'Detective', color: '#374e89' },
} as const

export type Piece = keyof typeof pieces
export type PlacedPiece = {
  role: Piece; station: number; number?: number
  planStatus?: 'Needs move' | 'Planned' | 'No legal move'
  historical?: boolean
  sighting?: { move: number; opacity: number }
}

// Prefer a pin above its stop. Try the other sides in crowded parts of the map.
const pinOffsets = [
  { dx: 0, dy: -25, angle: 0 }, { dx: 0, dy: 25, angle: 180 },
  { dx: -25, dy: 0, angle: -90 }, { dx: 25, dy: 0, angle: 90 },
]

export function placePins(positions: PlacedPiece[]) {
  const occupied: { x: number; y: number }[] = []
  return positions.map(piece => {
    const { station } = piece
    const [sx, sy] = stationPositions[station]
    const candidates = pinOffsets.map(({ dx, dy, angle }) => {
      const x = sx + dx, y = sy + dy
      const clearance = Math.min(x + 10, 1210 - x, y + 10, 860 - y,
        ...Object.values(stationPositions).map(([nx, ny]) => Math.hypot(nx - x, ny - y) - 10),
        ...occupied.map(pin => Math.hypot(pin.x - x, pin.y - y) - 13))
      return { x, y, angle, clearance }
    })
    const pin = candidates.find(p => p.clearance >= 14) ?? candidates.reduce((a, b) => a.clearance >= b.clearance ? a : b)
    occupied.push(pin)
    return { ...piece, ...pin }
  })
}

export function PlayerPiece({ role, angle = 0 }: { role: Piece; angle?: number }) {
  return <g strokeLinejoin="round" strokeLinecap="round">
    <path d="M0 17L-8 9a12 12 0 1 1 16 0Z" transform={`rotate(${angle})`}
      fill={pieces[role].color} stroke="#fff9e8" strokeWidth="1.8"/>
    {role === 'misterX'
      ? <g fill="#fff9e8"><path d="M-5-1l1.5-5 3.5 1 3.5-1L5-1zM-8 1q8-2 16 0v1q-8 2-16 0z"/></g>
      : <g fill="none" stroke="#fff9e8" strokeWidth="2.2"><circle cx="-1.7" cy="-2" r="4.3"/><path d="m1.5 1.3 4 4"/></g>}
  </g>
}
