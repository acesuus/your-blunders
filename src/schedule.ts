import type { Puzzle } from './types'

/** Local calendar day as YYYY-MM-DD, which also sorts correctly as text. */
export function dayKey(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

/** Calendar arithmetic, so daylight saving changes cannot shift the day. */
export function addDays(date: Date, days: number): string {
  return dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days))
}

export function daysUntil(day: string, now = new Date()): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000)
}

/** Right on the first try, once, is enough. A solved puzzle never comes back. */
export const isSolved = (p: Puzzle) => p.stage > 0

export const isDue = (p: Puzzle, now = new Date()) => !isSolved(p) && p.due <= dayKey(now)

/** Applies the first try at a puzzle. Later tries on the same day must not call this. */
export function review<T extends Puzzle>(p: T, correct: boolean, now = new Date()): T {
  return { ...p, stage: correct ? 1 : 0, due: correct ? p.due : addDays(now, 1), lastReviewed: now.getTime() }
}

/** Puzzles tried today, and how many of them were solved. */
export function todaysReviews(puzzles: Puzzle[], now = new Date()): { total: number; right: number } {
  const today = puzzles.filter((p) => p.lastReviewed !== null && dayKey(new Date(p.lastReviewed)) === dayKey(now))
  return { total: today.length, right: today.filter(isSolved).length }
}
