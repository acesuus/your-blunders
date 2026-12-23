import type { GameRecord, Puzzle } from './types'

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
