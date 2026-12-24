import { describe, expect, it } from 'vitest'
import { accountsIn } from '../src/accounts'
import type { GameRecord, Puzzle } from '../src/types'

const game = (site: GameRecord['site'], username: string, playedAt: number) => ({ site, username, playedAt }) as GameRecord

describe('saved accounts', () => {
  it('groups games by site and name whatever the letter case, last checked first', () => {
    const games = [game('lichess', 'Anna', 1), game('lichess', 'anna', 3), game('chesscom', 'anna', 9), game('chesscom', 'Bo', 2)]
    expect(accountsIn(games, { 'lichess:anna': 50 })).toEqual([
      { site: 'lichess', username: 'anna', games: 2, puzzles: 0, unsolved: 0, checkedAt: 50 },
      { site: 'chesscom', username: 'anna', games: 1, puzzles: 0, unsolved: 0, checkedAt: null },
      { site: 'chesscom', username: 'Bo', games: 1, puzzles: 0, unsolved: 0, checkedAt: null },
    ])
    expect(accountsIn([], {})).toEqual([])
  })
  it('keeps an account that was fetched but has no games yet, and counts puzzles per account', () => {
    const games = [{ ...game('lichess', 'Anna', 1), id: 'a' }]
    const puzzles = [{ gameId: 'a', stage: 0 }, { gameId: 'a', stage: 1 }, { gameId: 'gone', stage: 0 }] as Puzzle[]
    expect(accountsIn(games, { 'lichess:anna': 1, 'chesscom:new_one': 9 }, puzzles)).toEqual([
      { site: 'chesscom', username: 'new_one', games: 0, puzzles: 0, unsolved: 0, checkedAt: 9 },
      { site: 'lichess', username: 'Anna', games: 1, puzzles: 2, unsolved: 1, checkedAt: 1 },
    ])
  })
})
