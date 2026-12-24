import { describe, expect, it } from 'vitest'
import { positionAfter } from '../src/chess'
import type { Evaluation, Evaluator } from '../src/engine'
import { Explainer, outcomeOf, whyBad, whyGood } from '../src/explain'
import type { Puzzle } from '../src/types'

const uci = (moves: string) => {
  const chess = positionAfter([])
  return moves.split(' ').filter(Boolean).map((san) => chess.move(san).lan)
}
/** The outcome of `move` after `before`, with the moves the engine expects next. */
const outcome = (before: string, move: string, next = '', score: Evaluation['score'] = { type: 'cp', value: 0 }) => {
  const history = uci(before)
  const line = uci([before, move, next].filter(Boolean).join(' ')).slice(history.length)
  return outcomeOf(history, line[0]!, { score, line: line.slice(1) })
}

describe('explanations', () => {
  const start = 'e4 e5 Nf3 Nc6'
  const calm = outcome(start, 'Bb5', 'a6 Ba4 Nf6')

  it('names what a move loses and how', () => {
    const bad = outcome(start, 'Nxe5', 'Nxe5 d4 Nc6 d5', { type: 'cp', value: 250 })
    expect(whyBad(bad, calm, false)).toBe('loses a knight for a pawn after Nxe5. Your win chance drops from 50% to 28%.')
    expect(whyGood(calm, bad, null)).toBe('avoids losing a knight for a pawn.')
  })
  it('names what a move wins', () => {
    const good = outcome('e4 d5', 'exd5', 'Nf6 Nc3 a6')
    expect(whyGood(good, calm, null)).toBe('wins a pawn.')
  })
  it('says when a capture only takes back', () => {
    const back = outcome('e4 d5 exd5', 'Qxd5', 'Nc3 Qa5')
    expect(whyGood(back, calm, positionAfter(uci('e4 d5 exd5')).history({ verbose: true }).at(-1)!)).toBe('takes back after you lost a pawn.')
  })
  it('reads checkmates from the right side', () => {
    const allowed = outcome('f3 e5', 'g4', 'Qh4#', { type: 'mate', value: 1 })
    expect(whyBad(allowed, calm, true)).toBe('lets Black play Qh4#, which is checkmate.')
    expect(whyGood(calm, allowed, null)).toBe('stops the checkmate that g4 allowed.')
    expect(whyGood(outcomeOf(uci('f3 e5 g4'), 'd8h4', null), calm, null)).toBe('is checkmate.')
    expect(whyGood(outcome(start, 'Bc4', '', { type: 'mate', value: -3 }), calm, null)).toBe('forces checkmate in 3.')
  })
  it('does not claim material when the line stops in the middle of an exchange', () => {
    expect(outcome('e4 d5', 'exd5', 'Qxd5').material).toBeNull()
  })
  it('names an attack only when the attacker is safe', () => {
    const drop = { type: 'cp', value: 200 } as const
    expect(whyBad(outcome('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'a6', 'Nxf7', drop), calm, true)).toMatch(/^lets White play Nxf7/)
    expect(whyBad(outcome('e4 d5 exd5 Qxd5', 'a3', 'Qxg2', drop), calm, true)).not.toMatch(/attacking/)
  })
  it('shows the moves behind a claim, and stops where the claim does', () => {
    const line = (o: ReturnType<typeof outcome>) => o.line.map((m) => m.san).join(' ')
    expect(line(outcome(start, 'Nxe5', 'Nxe5 d4 Nc6 d5 Nb4'))).toBe('Nxe5 Nxe5 d4 Nc6')
    expect(line(outcome(start, 'Bb5', 'a6 Ba4 Nf6 O-O'))).toBe('Bb5 a6 Ba4 Nf6 O-O')
    expect(line(outcome('f3 e5', 'g4', 'Qh4#', { type: 'mate', value: 1 }))).toBe('g4 Qh4#')
  })
  it('does not show the answer inside the moves of a wrong try', async () => {
    const history = uci(start)
    const engine: Evaluator = { evaluate: async (moves) => ({ score: { type: 'cp', value: 0 }, best: 'a7a6', line: moves.at(-1) === 'a2a3' ? ['a7a6', 'f1b5'] : ['a7a6'] }) }
    const p = { id: 'x', history, playedUci: 'a2a3', playedSan: 'a3', bestUci: 'f1b5', bestSan: 'Bb5', winBefore: 1, winAfter: 0.4 } as Puzzle
    expect((await new Explainer(engine).explain(p, 'a2a3', false))[0]!.line.map((m) => m.san)).toEqual(['a3', 'a6'])
  })
  it('gives nothing away while the player can still try', async () => {
    const history = uci(start)
    const engine: Evaluator = { evaluate: async (moves) => ({ score: { type: 'mate', value: moves.at(-1) === 'f1b5' ? -2 : 5 }, best: 'a7a6', line: ['a7a6'] }) }
    const p = { id: 'x', history, playedUci: 'a2a3', playedSan: 'a3', bestUci: 'f1b5', bestSan: 'Bb5', winBefore: 1, winAfter: 0.4 } as Puzzle
    const explainer = new Explainer(engine)
    expect(JSON.stringify(await explainer.explain(p, 'a2a3', false))).not.toMatch(/Bb5|miss|forced/)
    expect(await explainer.explain(p, null, false)).toMatchObject([{ move: 'Bb5', text: 'forces checkmate in 2.' }, { move: 'a3??' }])
  })
})
