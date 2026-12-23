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
