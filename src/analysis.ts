import { Chess } from 'chess.js'
import { finishedWinChance, playUci } from './chess'
import type { Evaluator } from './engine'
import { dayKey } from './schedule'
import { isAcceptable, isBlunder, isCandidate, winChance, winChanceForMover } from './score'
import type { GameRecord, Puzzle } from './types'

export const QUICK_MS = 150
export const CONFIRM_MS = 700

/** The user's win chance (0 to 1) before and after one of their moves. */
export interface CheckedMove {
  ply: number
  before: number
  after: number
  blunder: boolean
}

export interface AnalysisHooks {
  signal?: AbortSignal
  /** Before a move of the user's is checked. */
  onCheck?: (ply: number) => void
  onMove?: (done: number, total: number, move: CheckedMove) => void
  onPuzzle?: (puzzle: Puzzle) => void
}

/** Checks each of the user's moves and returns a puzzle for every confirmed blunder. */
export async function findBlunders(game: GameRecord, engine: Evaluator, hooks: AnalysisHooks = {}): Promise<Puzzle[]> {
  const puzzles: Puzzle[] = []
  const chess = new Chess()
  const offset = game.color === 'w' ? 0 : 1
  const total = Math.ceil((game.moves.length - offset) / 2)
  let done = 0

  for (const [ply, uci] of game.moves.entries()) {
    const fen = chess.fen()
    const mine = ply % 2 === offset
    const move = playUci(chess, uci)
    if (!move) throw new Error(`Illegal move ${uci} in ${game.id}`)
    if (!mine) continue

    hooks.signal?.throwIfAborted()
    hooks.onCheck?.(ply)
    const checked: CheckedMove = { ply, before: 1, after: 1, blunder: false }
    const history = game.moves.slice(0, ply)
    const finished = finishedWinChance(chess)

    const compare = async (ms: number) => {
      const before = await engine.evaluate(history, ms)
      hooks.signal?.throwIfAborted()
      const winBefore = winChance(before.score)
      // The engine's own choice cannot be a blunder, so skip the second search.
      if (before.best === uci) return { best: before.best, winBefore, winAfter: winBefore }
      const winAfter = finished ?? winChanceForMover((await engine.evaluate([...history, uci], ms)).score)
      hooks.signal?.throwIfAborted()
      return { best: before.best, winBefore, winAfter }
    }

    // Checkmate is never a mistake.
    if (finished !== 1) {
      const quick = await compare(QUICK_MS)
      Object.assign(checked, { before: quick.winBefore, after: quick.winAfter })
      if (isCandidate(quick.winBefore, quick.winAfter)) {
        const sure = await compare(CONFIRM_MS)
        Object.assign(checked, { before: sure.winBefore, after: sure.winAfter })
        const best = sure.best !== uci && isBlunder(sure.winBefore, sure.winAfter) ? playUci(new Chess(fen), sure.best) : null
        if (best) {
          const puzzle: Puzzle = {
            id: `${game.id}:${ply}`,
            gameId: game.id,
            site: game.site,
            color: game.color,
            opponent: game.opponent,
            playedAt: game.playedAt,
            url: game.url,
            fen,
            history,
            playedUci: uci,
            playedSan: move.san,
            bestUci: best.lan,
            bestSan: best.san,
            winBefore: sure.winBefore,
            winAfter: sure.winAfter,
            stage: 0,
            due: dayKey(),
            solved: false,
            lastReviewed: null,
          }
          puzzles.push(puzzle)
          checked.blunder = true
          hooks.onPuzzle?.(puzzle)
        }
      }
    }
    hooks.onMove?.(++done, total, checked)
  }
  return puzzles
}

export type Verdict = 'correct' | 'original' | 'worse'

/** Judges an answer. `uci` must be legal in the puzzle position. */
export async function judge(puzzle: Puzzle, uci: string, engine: Evaluator): Promise<Verdict> {
  if (uci === puzzle.playedUci) return 'original'
  if (uci === puzzle.bestUci) return 'correct'
  const chess = new Chess()
  for (const m of [...puzzle.history, uci]) if (!playUci(chess, m)) throw new Error(`Illegal move ${m}`)
  const after =
    finishedWinChance(chess) ??
    winChanceForMover((await engine.evaluate([...puzzle.history, uci], CONFIRM_MS, true)).score)
  return isAcceptable(puzzle.winBefore, after) ? 'correct' : 'worse'
}
