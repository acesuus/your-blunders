import { expect, it } from 'vitest'
import { pawns, whiteChance } from '../src/readout'
import { parseRank } from '../src/score'

it('writes scores from White’s side, whoever is to move', () => {
  expect(pawns({ type: 'cp', value: 123 }, 'w')).toBe('+1.2')
  expect(pawns({ type: 'cp', value: 123 }, 'b')).toBe('-1.2')
  expect(pawns({ type: 'cp', value: -4 }, 'w')).toBe('0.0')
  expect(pawns({ type: 'mate', value: 3 }, 'w')).toBe('M3')
  expect(pawns({ type: 'mate', value: 3 }, 'b')).toBe('-M3')
  expect(whiteChance({ type: 'cp', value: 300 }, 'b')).toBeCloseTo(0.25, 1)
})
it('tells the engine’s lines apart', () => {
  expect(parseRank('info depth 9 seldepth 12 multipv 2 score cp 14 nodes 100 pv e2e4')).toBe(2)
  expect(parseRank('info depth 9 score cp 14 pv e2e4')).toBe(1)
})
