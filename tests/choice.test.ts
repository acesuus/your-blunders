import { describe, expect, it } from 'vitest'
import { chooseAfterLoading, chooseAll, MAX_BATCH } from '../src/choice'
import type { GameRecord } from '../src/types'

const games = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `g${i}` }) as GameRecord)

describe('choosing games', () => {
  it('starts with every new game and stops at one batch', () => {
    expect([...chooseAll(games(3), new Set(['g1']))]).toEqual(['g0', 'g2'])
    expect(chooseAll(games(60), new Set(['g0'])).size).toBe(MAX_BATCH)
  })
  it('extends a full choice to older games but leaves a hand-made one alone', () => {
    expect(chooseAfterLoading(new Set(['g0', 'g1']), games(2), games(4), new Set()).size).toBe(4)
    expect([...chooseAfterLoading(new Set(['g1']), games(2), games(4), new Set())]).toEqual(['g1'])
    expect([...chooseAfterLoading(new Set(), games(1), games(2), new Set(['g0']))]).toEqual(['g1'])
  })
})
