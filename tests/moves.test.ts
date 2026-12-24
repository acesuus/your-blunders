import { Chess } from 'chess.js'
import { expect, it, vi } from 'vitest'

it('puts a position into words', async () => {
  vi.stubGlobal('navigator', { userAgent: '', maxTouchPoints: 0 })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('addEventListener', () => {})
  const { positionText } = await import('../src/ui/moves')
  expect(positionText(new Chess('6k1/8/8/8/8/8/7P/R3R1K1 w - - 0 1'))).toBe('White: king g1, rooks a1 e1, pawn h2. Black: king g8.')
})
