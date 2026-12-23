import { describe, expect, it } from 'vitest'
import { accountsIn } from '../src/accounts'
import { forecast, todaysReviews } from '../src/schedule'
import type { GameRecord, Puzzle } from '../src/types'

const game = (site: GameRecord['site'], username: string, playedAt: number) => ({ site, username, playedAt }) as GameRecord

describe('saved accounts', () => {
  it('groups games by site and name whatever the letter case, last checked first', () => {
    const games = [game('lichess', 'Anna', 1), game('lichess', 'anna', 3), game('chesscom', 'anna', 9), game('chesscom', 'Bo', 2)]
    expect(accountsIn(games, { 'lichess:anna': 50 })).toEqual([
      { site: 'lichess', username: 'anna', games: 2, checkedAt: 50 },
      { site: 'chesscom', username: 'anna', games: 1, checkedAt: null },
      { site: 'chesscom', username: 'Bo', games: 1, checkedAt: null },
    ])
    expect(accountsIn([], {})).toEqual([])
  })
})

describe('summaries', () => {
  const now = new Date(2026, 0, 30, 12)
  const at = (due: string, stage = 0, reviewed: Date | null = null) => ({ due, stage, lastReviewed: reviewed?.getTime() ?? null }) as Puzzle
  it('scores only first tries made today', () => {
    const today = new Date(2026, 0, 30, 0, 5)
    const list = [at('2026-02-02', 2, today), at('2026-01-31', 0, today), at('2026-01-31', 1, new Date(2026, 0, 29, 23, 55)), at('2026-01-30')]
    expect(todaysReviews(list, now)).toEqual({ total: 2, right: 1 })
  })
  it('counts overdue puzzles as today and crosses the month', () => {
    const list = ['2026-01-02', '2026-01-30', '2026-01-31', '2026-02-05', '2026-02-06'].map((d) => at(d))
    expect(forecast(list, 7, now).map((d) => d.count)).toEqual([2, 1, 0, 0, 0, 0, 1])
  })
})
