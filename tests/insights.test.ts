import { describe, expect, it } from 'vitest'
import { recentGames } from '../src/insights'
import type { GameRecord, Puzzle } from '../src/types'

const puzzle = (p: Partial<Puzzle>) => p as Puzzle
const game = (id: string, playedAt: number, status = 'done') => ({ id, playedAt, status }) as GameRecord

describe('progress', () => {
  it('shows the newest analyzed games, oldest first, including clean ones', () => {
    const list = recentGames([game('c', 3), game('a', 1), game('b', 2), game('d', 4, 'pending')], [puzzle({ gameId: 'c' }), puzzle({ gameId: 'c' }), puzzle({ gameId: 'a' })], 2)
    expect(list.map((r) => [r.game.id, r.count])).toEqual([['b', 0], ['c', 2]])
  })
})
