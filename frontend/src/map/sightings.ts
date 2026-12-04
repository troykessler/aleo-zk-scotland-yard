export const revealMoves = [3, 8, 13, 18, 24] as const

/** Keep the most recent public sighting at each station, including mid-double reveals. */
export function publicSightings(publicTrace: number[], completedMoves: number) {
  const stations = new Map<number, number>()
  for (const move of revealMoves) {
    if (move <= completedMoves && publicTrace[move]) stations.set(publicTrace[move], move)
  }
  return Array.from(stations, ([station, move]) => ({
    station, move, opacity: move === completedMoves ? 1 : Math.max(0.38, 0.74 - (completedMoves - move) * 0.035),
  }))
}
