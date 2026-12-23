import { describe, expect, it } from 'vitest'
import { accountsIn } from '../src/accounts'
import type { GameRecord } from '../src/types'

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
