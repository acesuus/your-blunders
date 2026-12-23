import { describe, expect, it } from 'vitest'
import { addDays, dayKey, daysUntil, isDue, review } from '../src/schedule'
import type { Puzzle } from '../src/types'

const now = new Date(2026, 0, 30, 23, 50)
const fresh = { stage: 0, due: '2026-01-30', lastReviewed: null } as Puzzle

describe('scheduling', () => {
  it('spaces correct answers 1, 3, 7, 16, 35 days, then stays at 35', () => {
    let p = fresh
    const gaps = Array.from({ length: 6 }, () => daysUntil((p = review(p, true, now)).due, now))
    expect(gaps).toEqual([1, 3, 7, 16, 35, 35])
  })
  it('resets after a miss and brings the puzzle back tomorrow', () => {
    const missed = review({ ...fresh, stage: 4 }, false, now)
    expect(missed).toMatchObject({ stage: 0, due: '2026-01-31' })
    expect(review(missed, true, new Date(2026, 0, 31)).due).toBe('2026-02-01')
  })
  it('works in local calendar days across months and clock changes', () => {
    expect(addDays(now, 3)).toBe('2026-02-02')
    expect(addDays(new Date(2026, 2, 28, 23, 30), 1)).toBe('2026-03-29')
    expect(dayKey(new Date(2026, 0, 1, 0, 1))).toBe('2026-01-01')
    expect(isDue(fresh, now)).toBe(true)
    expect(isDue({ ...fresh, due: '2026-01-31' }, now)).toBe(false)
    expect(isDue({ ...fresh, due: '2026-01-31' }, new Date(2026, 0, 31, 0, 1))).toBe(true)
  })
})
