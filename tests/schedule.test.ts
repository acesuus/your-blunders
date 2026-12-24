import { describe, expect, it } from 'vitest'
import { ago, dayKey, daysUntil, isSolved, queue, review } from '../src/schedule'
import type { Puzzle } from '../src/types'

const puzzle = (id: string, more: Partial<Puzzle> = {}) => ({ id, stage: 0, lastReviewed: null, playedAt: 0, ...more }) as Puzzle
const ids = (list: Puzzle[]) => queue(list).map((p) => p.id)

describe('puzzle order', () => {
  it('is done for good once solved on the first try', () => {
    const solved = review(puzzle('a'), true)
    expect(isSolved(solved)).toBe(true)
    expect(ids([solved])).toEqual([])
  })
  it('sends a miss to the back of the line, not to another day', () => {
    const missed = review(puzzle('a', { playedAt: 9 }), false)
    expect(isSolved(missed)).toBe(false)
    expect(ids([missed, puzzle('b')])).toEqual(['b', 'a'])
    expect(ids([missed])).toEqual(['a'])
    expect(ids([review(missed, true)])).toEqual([])
  })
  it('asks the newest games first, then the oldest misses', () => {
    expect(ids([puzzle('old', { playedAt: 1 }), puzzle('late', { lastReviewed: 20 }), puzzle('new', { playedAt: 2 }), puzzle('early', { lastReviewed: 10 })])).toEqual(['new', 'old', 'early', 'late'])
  })
  it('can be limited to some games', () => {
    const list = [puzzle('a', { gameId: 'g1' }), puzzle('b', { gameId: 'g2' }), puzzle('c', { gameId: 'g1', stage: 1 })]
    expect(queue(list, new Set(['g1'])).map((p) => p.id)).toEqual(['a'])
    expect(queue(list, null)).toHaveLength(2)
  })
  it('counts puzzles answered right in older versions as solved', () => {
    expect(ids([puzzle('a', { stage: 3 })])).toEqual([])
  })
})

describe('calendar days', () => {
  it('uses the local day and is not shifted by clock changes', () => {
    expect(dayKey(new Date(2026, 0, 1, 0, 1))).toBe('2026-01-01')
    expect(daysUntil('2026-03-30', new Date(2026, 2, 28, 23, 30))).toBe(2)
  })
})

it('says how long ago something was by calendar day', () => {
  const now = new Date(2026, 2, 10, 0, 30)
  expect(ago(new Date(2026, 2, 10, 0, 1).getTime(), now)).toBe('today')
  expect(ago(new Date(2026, 2, 9, 23, 59).getTime(), now)).toBe('yesterday')
  expect(ago(new Date(2026, 1, 28).getTime(), now)).toBe('10 days ago')
  expect(ago(new Date(2026, 2, 11).getTime(), now)).toBe('today')
})
