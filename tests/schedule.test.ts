import { describe, expect, it } from 'vitest'
import { addDays, dayKey, isDue, isSolved, review } from '../src/schedule'
import type { Puzzle } from '../src/types'

const now = new Date(2026, 0, 30, 23, 50)
const fresh = { stage: 0, due: '2026-01-30', lastReviewed: null } as Puzzle

describe('scheduling', () => {
  it('is done for good once solved on the first try', () => {
    const solved = review(fresh, true, now)
    expect(isSolved(solved)).toBe(true)
    expect(isDue(solved, new Date(2030, 0, 1))).toBe(false)
  })
  it('brings a miss back tomorrow until it is solved', () => {
    const missed = review(fresh, false, now)
    expect(missed).toMatchObject({ stage: 0, due: '2026-01-31' })
    expect(isDue(missed, now)).toBe(false)
    expect(isDue(missed, new Date(2026, 0, 31))).toBe(true)
    expect(isSolved(review(missed, true, new Date(2026, 0, 31)))).toBe(true)
  })
  it('counts puzzles answered right in older versions as solved', () => {
    expect(isDue({ ...fresh, stage: 3 }, now)).toBe(false)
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
