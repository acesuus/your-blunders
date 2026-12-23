import type { Puzzle } from './types'

export const INTERVALS = [1, 3, 7, 16, 35] as const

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

export const isDue = (p: Puzzle, now = new Date()) => p.due <= dayKey(now)

/** Applies the first attempt of a review. Later attempts must not call this. */
export function review<T extends Puzzle>(p: T, correct: boolean, now = new Date()): T {
  const days = correct ? INTERVALS[Math.min(p.stage, INTERVALS.length - 1)]! : 1
  return { ...p, stage: correct ? p.stage + 1 : 0, due: addDays(now, days), lastReviewed: now.getTime() }
}

/** Puzzles reviewed today. A miss resets the stage to 0, so a higher stage means the first try was right. */
export function todaysReviews(puzzles: Puzzle[], now = new Date()): { total: number; right: number } {
  const today = puzzles.filter((p) => p.lastReviewed !== null && dayKey(new Date(p.lastReviewed)) === dayKey(now))
  return { total: today.length, right: today.filter((p) => p.stage > 0).length }
}

/** How many puzzles are due on each of the next days. Overdue ones count as today. */
export function forecast(puzzles: Puzzle[], days = 7, now = new Date()): { date: Date; count: number }[] {
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const count = puzzles.filter((p) => (i ? p.due === dayKey(date) : isDue(p, now))).length
    return { date, count }
  })
}
