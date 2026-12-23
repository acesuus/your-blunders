import { describe, expect, it } from 'vitest'
import { memoryOf, missedLast, recentGames, worstStretch } from '../src/insights'
import type { GameRecord, Puzzle } from '../src/types'

const puzzle = (p: Partial<Puzzle>) => ({ stage: 0, lastReviewed: null, winBefore: 0.6, winAfter: 0.3, history: [], gameId: 'a', ...p }) as Puzzle
const game = (id: string, playedAt: number, status = 'done') => ({ id, playedAt, status }) as GameRecord
const at = (...plies: number[]) => plies.map((n) => puzzle({ history: Array(n).fill('e2e4') }))

describe('progress', () => {
  it('counts a blunder as learned after five right answers in a row', () => {
    expect([0, 1, 4, 5, 9].map((stage) => memoryOf(puzzle({ stage })))).toEqual(['new', 'learning', 'learning', 'learned', 'learned'])
  })
  it('lists only reviewed misses, the most costly first', () => {
    const list = missedLast([puzzle({ id: 'new' }), puzzle({ id: 'small', lastReviewed: 1 }), puzzle({ id: 'big', lastReviewed: 1, winAfter: 0 }), puzzle({ id: 'right', lastReviewed: 1, stage: 1 })])
    expect(list.map((p) => p.id)).toEqual(['big', 'small'])
  })
  it('shows the newest analyzed games, oldest first, including clean ones', () => {
    const list = recentGames([game('c', 3), game('a', 1), game('b', 2), game('d', 4, 'pending')], [puzzle({ gameId: 'c' }), puzzle({ gameId: 'c' }), puzzle({ gameId: 'a' })], 2)
    expect(list.map((r) => [r.game.id, r.count])).toEqual([['b', 0], ['c', 2]])
  })
  it('names the worst stretch by full move number', () => {
    // Plies 19 and 20 are Black's move 10 and White's move 11.
    expect(worstStretch(at(0, 19, 19, 20, 40, 60, 80, 200))).toEqual({ where: 'in the first 10 moves', count: 3 })
    expect(worstStretch(at(20, 39, 20, 39, 0, 0, 0, 80))).toEqual({ where: 'on moves 11 to 20', count: 4 })
  })
  it('stays silent on a tie or too few blunders', () => {
    expect(worstStretch(at(0, 0, 0, 0, 20, 20, 20, 20))).toBeNull()
    expect(worstStretch(at(0, 0, 0))).toBeNull()
  })
})
