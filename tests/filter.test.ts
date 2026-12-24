import { describe, expect, it } from 'vitest'
import { between, lastDays, matcher, nextMoveStats, openingStats, type Filter } from '../src/filter'
import type { GameRecord } from '../src/types'

const game = (id: string, opponent: string, speed: string, opening?: string, result?: GameRecord['result']) => ({ id, opponent, speed, opening, result }) as GameRecord
const games = [
  game('a', 'Müller', 'blitz', 'Sicilian Defense: Alapin Variation', 'win'),
  game('b', 'rook_lift', 'ultrabullet', "Queen's Gambit Declined", 'loss'),
  game('c', 'rook_lift', 'correspondence', 'Sicilian Defense', 'draw'),
  game('d', 'sicilian_fan', 'rapid'),
]
const found = (patch: Partial<Filter>) => games.filter(matcher({ text: '', speeds: new Set(), opening: null, dates: null, line: null, ...patch })).map((g) => g.id).join('')

describe('filtering games', () => {
  it('searches opponents and openings, word by word', () => {
    expect(found({})).toBe('abcd')
    expect(found({ text: ' muller ' })).toBe('a')
    expect(found({ text: 'queens gambit' })).toBe('b')
    expect(found({ text: 'sicilian' })).toBe('acd')
    expect(found({ text: 'sicilian rook' })).toBe('c')
    expect(found({ text: 'SICILIAN-defense' })).toBe('ac')
    expect(found({ text: '(' })).toBe('')
  })
  it('combines kinds of games with an opening', () => {
    expect(found({ speeds: new Set(['bullet', 'daily']) })).toBe('bc')
    expect(found({ opening: 'Sicilian Defense' })).toBe('ac')
    expect(found({ opening: 'Sicilian Defense', speeds: new Set(['blitz']) })).toBe('a')
  })
  it('keeps the chosen days, both ends included, in local time', () => {
    const at = (...parts: [number, number, number, number?, number?]) => +new Date(...parts)
    const played = [at(2026, 2, 31, 23, 59), at(2026, 3, 1), at(2026, 3, 3, 23, 59), at(2026, 3, 4)].map((playedAt) => ({ playedAt }) as GameRecord)
    const kept = (dates: Filter['dates']) => played.map(matcher({ text: '', speeds: new Set(), opening: null, dates, line: null })).map(Number).join('')
    expect(kept(between('2026-04-01', '2026-04-03'))).toBe('0110')
    expect(kept(between('2026-04-03', '2026-04-01'))).toBe('0110')
    expect(kept(between('2026-04-03', ''))).toBe('0011')
    expect(kept(between('', '2026-03-31'))).toBe('1000')
    expect(between('', '')).toBeNull()
    expect(kept(lastDays(1, new Date(2026, 3, 4, 10)))).toBe('0001')
    expect(kept(lastDays(4, new Date(2026, 3, 4, 10)))).toBe('0111')
  })
  it('finds games by their first moves, for one side', () => {
    const played = (color: 'w' | 'b', result: GameRecord['result'], ...moves: string[]) => ({ color, result, moves }) as GameRecord
    const all = [played('w', 'win', 'e2e4', 'c7c5', 'g1f3'), played('w', 'loss', 'e2e4', 'e7e5'), played('b', 'win', 'e2e4', 'c7c5'), played('w', 'draw', 'd2d4'), played('w', 'win', 'e2e4')]
    const kept = (color: 'w' | 'b', ...moves: string[]) => all.filter(matcher({ text: '', speeds: new Set(), opening: null, dates: null, line: { color, moves } }))
    expect(kept('w')).toHaveLength(4)
    expect(kept('w', 'e2e4')).toEqual([all[0], all[1], all[4]])
    expect(kept('b', 'e2e4', 'c7c5')).toEqual([all[2]])
    expect(kept('w', 'e2e4', 'c7c5', 'g1f3', 'd7d6')).toEqual([])
    expect(nextMoveStats(kept('w', 'e2e4'), 1)).toEqual([
      { name: 'c7c5', games: 1, win: 1, draw: 0, loss: 0 },
      { name: 'e7e5', games: 1, win: 0, draw: 0, loss: 1 },
    ])
  })
  it('counts results per opening, variations included', () => {
    expect(openingStats(games)).toEqual([
      { name: 'Sicilian Defense', games: 2, win: 1, draw: 1, loss: 0 },
      { name: "Queen's Gambit Declined", games: 1, win: 0, draw: 0, loss: 1 },
    ])
  })
})
