import { createRequire } from 'node:module'
import { afterAll, describe, expect, it } from 'vitest'
import { findBlunders, judge } from '../src/analysis'
import type { Evaluation, Evaluator } from '../src/engine'
import { isAcceptable, isBlunder, parseInfoScore, winChance, winChanceForMover, type Score } from '../src/score'
import type { GameRecord, Puzzle } from '../src/types'

const cp = (value: number): Score => ({ type: 'cp', value })
const mate = (value: number): Score => ({ type: 'mate', value })

const game = (moves: string, color: 'w' | 'b' = 'w'): GameRecord => ({
  id: `lichess:abc:${color}`, site: 'lichess', username: 'me', color, opponent: 'them', playedAt: 0,
  url: 'https://lichess.org/abc', moves: moves.split(' '), status: 'pending',
})

/** Answers by move list, optionally with a different answer for the long search. */
class FakeEngine implements Evaluator {
  calls: string[] = []
  constructor(private table: Record<string, [Score, string, Score?]>) {}
  async evaluate(moves: string[], ms: number): Promise<Evaluation> {
    const key = moves.join(' ')
    this.calls.push(`${key}@${ms}`)
    const [quick, best, long] = this.table[key] ?? [cp(0), 'a2a3']
    return { score: ms > 200 && long ? long : quick, best }
  }
}

describe('score perspective', () => {
  it('converts centipawns and mates', () => {
    expect(winChance(cp(0))).toBe(0.5)
    expect(winChance(cp(300))).toBeCloseTo(0.7511, 3)
    expect(winChance(mate(3))).toBe(1)
    expect(winChance(mate(-3))).toBe(0)
    expect(winChance(mate(0))).toBe(0)
  })
  it('flips the score after a move, when the opponent is to move', () => {
    expect(winChanceForMover(cp(300))).toBeCloseTo(1 - 0.7511, 3)
    expect(winChanceForMover(mate(-1))).toBe(1)
    expect(winChanceForMover(mate(2))).toBe(0)
  })
  it('reads UCI lines and ignores bounds', () => {
    expect(parseInfoScore('info depth 9 multipv 1 score cp -31 nodes 5 pv e2e4')).toEqual(cp(-31))
    expect(parseInfoScore('info depth 9 score mate -2 pv e2e4')).toEqual(mate(-2))
    expect(parseInfoScore('info depth 9 score cp 31 lowerbound nodes 5')).toBeNull()
    expect(parseInfoScore('bestmove e2e4')).toBeNull()
  })
  it('uses the exact thresholds', () => {
    expect(isBlunder(0.7, 0.5)).toBe(true)
    expect(isBlunder(0.7, 0.501)).toBe(false)
    expect(isAcceptable(0.7, 0.601)).toBe(true)
    expect(isAcceptable(0.7, 0.6)).toBe(false)
  })
})

describe('blunder detection', () => {
  it('saves a confirmed blunder, for White and for Black', async () => {
    const white = await findBlunders(game('e2e4 e7e5 d1h5'), new FakeEngine({ 'e2e4 e7e5': [cp(30), 'g1f3'], 'e2e4 e7e5 d1h5': [cp(500), 'b8c6'] }))
    expect(white).toHaveLength(1)
    expect(white[0]).toMatchObject({ playedSan: 'Qh5', bestSan: 'Nf3', bestUci: 'g1f3', history: ['e2e4', 'e7e5'], stage: 0, solved: false })
    expect(white[0]!.winBefore).toBeGreaterThan(white[0]!.winAfter)

    const black = await findBlunders(game('e2e4 f7f6', 'b'), new FakeEngine({ e2e4: [cp(-30), 'e7e5'], 'e2e4 f7f6': [cp(400), 'd2d4'] }))
    expect(black.map((p) => p.playedSan)).toEqual(['f6'])
  })
  it('drops a candidate the longer search does not confirm', async () => {
    const e = new FakeEngine({ '': [cp(30), 'd2d4'], e2e4: [cp(300), 'e7e5', cp(0)] })
    expect(await findBlunders(game('e2e4'), e)).toEqual([])
    expect(e.calls).toEqual(['@150', 'e2e4@150', '@700', 'e2e4@700'])
  })
  it('reports each move with the win chance around it', async () => {
    const seen: unknown[] = []
    const e = new FakeEngine({ 'e2e4 e7e5': [cp(30), 'g1f3'], 'e2e4 e7e5 d1h5': [cp(500), 'b8c6'] })
    await findBlunders(game('e2e4 e7e5 d1h5'), e, { onCheck: (ply) => seen.push(ply), onMove: (done, total, m) => seen.push([done, total, m.ply, m.blunder, m.after < m.before]) })
    expect(seen).toEqual([0, [1, 2, 0, false, false], 2, [2, 2, 2, true, true]])
  })
  it("only analyzes the user's moves", async () => {
    const e = new FakeEngine({})
    await findBlunders(game('e2e4 e7e5 g1f3', 'b'), e)
    expect(e.calls).toEqual(['e2e4@150', 'e2e4 e7e5@150'])
  })
  it('never flags checkmate, and does not search it', async () => {
    const e = new FakeEngine({ 'f2f3 e7e5 g2g4': [mate(1), 'd8h4'] })
    expect(await findBlunders(game('f2f3 e7e5 g2g4 d8h4', 'b'), e)).toEqual([])
    expect(e.calls.some((c) => c.includes('d8h4'))).toBe(false)
  })
  it('counts stalemate as a draw', async () => {
    // Sam Loyd's ten-move stalemate; White's last move ends the game.
    const moves = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'
    const before = moves.split(' ').slice(0, -1).join(' ')
    const e = new FakeEngine({ [before]: [cp(900), 'c8c7'] })
    const puzzles = await findBlunders(game(moves), e)
    expect(puzzles.map((p) => [p.playedSan, p.winAfter])).toEqual([['Qe6', 0.5]])
    expect(e.calls.some((c) => c.startsWith(moves))).toBe(false)
  })
  it('stops when asked', async () => {
    const stop = new AbortController()
    const run = findBlunders(game('e2e4 e7e5 g1f3'), new FakeEngine({}), { signal: stop.signal, onMove: () => stop.abort() })
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('judging answers', () => {
  const puzzle = { playedUci: 'd1h5', bestUci: 'g1f3', history: ['e2e4', 'e7e5'], winBefore: 0.55 } as Puzzle
  it('accepts the best move and close alternatives, never the blunder', async () => {
    const e = new FakeEngine({ 'e2e4 e7e5 b1c3': [cp(0), 'g8f6'], 'e2e4 e7e5 a2a4': [cp(150), 'g8f6'], 'e2e4 e7e5 d1h5': [cp(-900), 'g8f6'] })
    expect(await judge(puzzle, 'g1f3', e)).toBe('correct')
    expect(await judge(puzzle, 'b1c3', e)).toBe('correct')
    expect(await judge(puzzle, 'a2a4', e)).toBe('worse')
    expect(await judge(puzzle, 'd1h5', e)).toBe('original')
  })
})

describe('real Stockfish build', () => {
  const stockfish = createRequire(import.meta.url)('stockfish')
  let listener: (line: string) => void = () => {}
  const sf = stockfish('lite-single', (line: string) => listener(line))
  afterAll(() => sf.terminate())
  const engine: Evaluator = {
    evaluate: (moves, ms) =>
      new Promise((resolve) => {
        let score: Score = cp(0)
        listener = (line) => {
          score = parseInfoScore(line) ?? score
          if (line.startsWith('bestmove')) resolve({ score, best: line.split(' ')[1]! })
        }
        sf.processCommand(`position startpos moves ${moves.join(' ')}`)
        sf.processCommand(`go movetime ${ms}`)
      }),
  }
  it('finds the losing move in Fool’s Mate from White’s side only', async () => {
    const line = 'f2f3 e7e5 g2g4 d8h4'
    const white = await findBlunders(game(line), engine)
    expect(white.map((p) => p.playedSan)).toContain('g4')
    expect(white.at(-1)!.winAfter).toBe(0)
    expect(await findBlunders(game(line, 'b'), engine)).toEqual([])
  }, 30_000)
})
