import type { GameRecord, Puzzle } from './types'

/** Right this many times in a row, so the last gap it survived was more than two weeks. */
export const LEARNED_STAGE = 5

export type Memory = 'learned' | 'learning' | 'new'

export const memoryOf = (p: Puzzle): Memory => (p.stage >= LEARNED_STAGE ? 'learned' : p.stage > 0 ? 'learning' : 'new')

/** Puzzles whose last review was a miss, the most costly blunder first. */
export function missedLast(puzzles: Puzzle[]): Puzzle[] {
  const cost = (p: Puzzle) => p.winBefore - p.winAfter
  return puzzles.filter((p) => p.lastReviewed !== null && p.stage === 0).sort((a, b) => cost(b) - cost(a))
}

/** Blunders in each of the newest analyzed games, oldest first so that time runs left to right. */
export function recentGames(games: GameRecord[], puzzles: Puzzle[], most = 10): { game: GameRecord; count: number }[] {
  const counts = new Map<string, number>()
  for (const p of puzzles) counts.set(p.gameId, (counts.get(p.gameId) ?? 0) + 1)
  return games
    .filter((g) => g.status === 'done')
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, most)
    .reverse()
    .map((game) => ({ game, count: counts.get(game.id) ?? 0 }))
}

const RANGES = ['in the first 10 moves', 'on moves 11 to 20', 'on moves 21 to 30', 'on moves 31 to 40', 'after move 40']

/** The stretch of a game with more blunders than any other. Null when there are too few to say, or a tie. */
export function worstStretch(puzzles: Puzzle[]): { where: string; count: number } | null {
  if (puzzles.length < 8) return null
  const counts = RANGES.map(() => 0)
  // Two entries in the history make one full move.
  for (const p of puzzles) counts[Math.min(Math.floor(p.history.length / 20), 4)]!++
  const count = Math.max(...counts)
  const at = counts.indexOf(count)
  return at === counts.lastIndexOf(count) ? { where: RANGES[at]!, count } : null
}
