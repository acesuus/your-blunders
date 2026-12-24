import type { Puzzle } from './types'

/** Local calendar day as YYYY-MM-DD, which also sorts correctly as text. */
export function dayKey(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

export function daysUntil(day: string, now = new Date()): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000)
}

/** "today", "yesterday" or "3 days ago". A clock that was set back still says "today". */
export function ago(time: number, now = new Date()): string {
  const days = -daysUntil(dayKey(new Date(time)), now)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

/** Right on the first try, once, is enough. A solved puzzle never comes back. */
export const isSolved = (p: Puzzle) => p.stage > 0

/** Unsolved puzzles in the order to ask them: new ones first, then the ones tried or skipped longest ago. `games` limits them to those games. */
export function queue(puzzles: Puzzle[], games?: ReadonlySet<string> | null): Puzzle[] {
  return puzzles
    .filter((p) => !isSolved(p) && (!games || games.has(p.gameId)))
    .sort((a, b) => (a.lastReviewed ?? 0) - (b.lastReviewed ?? 0) || b.playedAt - a.playedAt || a.id.localeCompare(b.id))
}

/** Applies the first try at a puzzle. Retries before moving on must not call this. */
export function review<T extends Puzzle>(p: T, correct: boolean, now = new Date()): T {
  return { ...p, stage: correct ? 1 : 0, lastReviewed: now.getTime() }
}
