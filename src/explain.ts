import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { playUci, positionAfter } from './chess'
import type { Evaluation, Evaluator } from './engine'
import { winChanceForMover, type Score } from './score'
import type { Puzzle } from './types'

const EXPLAIN_MS = 500
/** How far to follow the expected moves. Further ahead they are guesses. */
const HORIZON = 8
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

/** What a move leads to, read from the moves the engine expects next. */
export interface Outcome {
  move: Move
  /** Win chance (0 to 1) for the player who made the move. */
  win: number
  /** Moves until checkmate. Above 0 when this player mates, below 0 when they get mated. */
  mate: number | null
  checkmate: boolean
  reply: Move | null
  /** Pieces each side ends up having taken, equal ones left out. Null when the line stops mid-exchange. */
  material: { won: PieceSymbol[]; lost: PieceSymbol[]; net: number } | null
  /** The moves that show why, starting with `move`. */
  line: Move[]
}

export interface Reason {
  move: string
  text: string
  /** The moves that show why, starting with `move`. */
  line: Move[]
}

export function outcomeOf(history: string[], uci: string, after: Pick<Evaluation, 'score' | 'line'> | null): Outcome {
  const chess = positionAfter(history)
  const move = playUci(chess, uci)!
  if (chess.isGameOver()) {
    const checkmate = chess.isCheckmate()
    return { move, win: checkmate ? 1 : 0.5, mate: null, checkmate, reply: null, material: exchange([move]), line: [move] }
  }
  const moves = [move]
  for (const next of after?.line ?? []) {
    const played = playUci(chess, next)
    if (!played) break
    moves.push(played)
  }
  const score: Score = after!.score
  // The score is the opponent's, who is to move. The mating move itself has already been played.
  const mate = score.type === 'mate' ? -score.value : null
  const material = exchange(moves)
  // A claim about material ends where the count does. Later captures would seem to contradict it.
  const line = mate !== null ? moves : material?.net ? untilCalm(moves).moves : moves.slice(0, HORIZON)
  return { move, win: winChanceForMover(score), mate, checkmate: false, reply: moves[1] ?? null, material, line }
}

/** The moves up to where two in a row neither take nor give check. */
function untilCalm(line: Move[]): { moves: Move[]; settled: boolean } {
  let quiet = 0
  for (const [i, m] of line.slice(0, HORIZON).entries()) {
    quiet = m.captured || m.san.includes('+') ? 0 : quiet + 1
    if (quiet >= 2) return { moves: line.slice(0, i + 1), settled: true }
  }
  return { moves: line.slice(0, HORIZON), settled: false }
}

/** Adds up what is taken until the position calms down. */
function exchange(line: Move[]): Outcome['material'] {
  const won: PieceSymbol[] = []
  const lost: PieceSymbol[] = []
  const { moves, settled } = untilCalm(line)
  for (const [i, m] of moves.entries()) {
    const mine = i % 2 === 0
    if (m.promotion) return null
    if (m.captured) (mine ? won : lost).push(m.captured)
  }
  if (!settled && moves.length > 1 && moves.at(-1)!.captured) return null
  for (const piece of [...won]) {
    const same = lost.findIndex((other) => VALUE[other] === VALUE[piece])
    if (same < 0) continue
    lost.splice(same, 1)
    won.splice(won.indexOf(piece), 1)
  }
  const sum = (list: PieceSymbol[]) => list.reduce((n, p) => n + VALUE[p], 0)
  return { won, lost, net: sum(won) - sum(lost) }
}

/** For example "a rook and two pawns". */
function pieces(list: PieceSymbol[]): string {
  const count = ['', 'a', 'two', 'three']
  return (['q', 'r', 'b', 'n', 'p'] as const)
    .map((type) => [type, list.filter((p) => p === type).length] as const)
    .filter(([, n]) => n)
    .map(([type, n]) => `${count[n]} ${NAME[type]}${n > 1 ? 's' : ''}`)
    .join(' and ')
}

/** For example "a rook for a knight", or just "material" when it is too tangled to say simply. */
function trade(won: PieceSymbol[], lost: PieceSymbol[]): string {
  const simple = (list: PieceSymbol[]) => list.length <= 3 && new Set(list).size <= 2
  if (!won.length || !simple(won) || !simple(lost)) return 'material'
  return lost.length ? `${pieces(won)} for ${pieces(lost)}` : pieces(won)
}

const percent = (win: number) => `${Math.round(win * 100)}%`

/** Whether a piece can be taken for a gain: nothing guards it, or something cheaper attacks it. */
function inDanger(chess: Chess, square: Square): boolean {
  const piece = chess.get(square)
  if (!piece || piece.type === 'k') return false
  const attackers = chess.attackers(square, piece.color === 'w' ? 'b' : 'w')
  if (!attackers.length) return false
  return !chess.attackers(square, piece.color).length || attackers.some((from) => VALUE[chess.get(from)!.type] < VALUE[piece.type])
}

/** What the moved piece safely attacks, most valuable first. Pawns only count next to something bigger. */
function targets(move: Move): string[] {
  const chess = new Chess(move.after)
  // An attacker that can simply be taken threatens nothing.
  if (inDanger(chess, move.to)) return []
  const hit = chess.board().flat().filter((p) => p && p.color !== move.color && chess.attackers(p.square, move.color).includes(move.to) && (p.type === 'k' || (p.type !== 'p' && inDanger(chess, p.square))))
  return [...new Set(hit.map((p) => p!.type))].sort((a, b) => (a === 'k' ? -1 : b === 'k' ? 1 : VALUE[b] - VALUE[a])).map((t) => NAME[t]).slice(0, 2)
}

const doubleAttack = ({ move }: Outcome) => {
  const hit = targets(move)
  return hit.length === 2 ? `the ${hit.join(' and ')}` : null
}

/** What a quiet move does for a piece that could have been taken: moves it away or guards it. */
function rescue(move: Move): string | null {
  const before = new Chess(move.before)
  const after = new Chess(move.after)
  if (move.captured) return null
  if (inDanger(before, move.from) && !inDanger(after, move.to)) return `moves your ${NAME[move.piece]} out of danger`
  const saved = before.board().flat().filter((p) => p && p.color === move.color && p.type !== 'p' && p.square !== move.from && inDanger(before, p.square) && !inDanger(after, p.square) && after.attackers(p.square, move.color).includes(move.to))
  return saved.length ? `protects your ${NAME[saved.sort((a, b) => VALUE[b!.type] - VALUE[a!.type])[0]!.type]}` : null
}

/** Why a move is good. `blunder` is what was played in the game, to compare with. */
export function whyGood(o: Outcome, blunder: Outcome, previous: Move | null): string {
  if (o.checkmate) return 'is checkmate.'
  if (o.mate !== null && o.mate > 0) return `forces checkmate in ${o.mate}.`
  const net = o.material?.net ?? 0
  const takesBack = previous?.captured && previous.to === o.move.to && o.move.captured ? previous.captured : null
  if (takesBack && net <= VALUE[takesBack]) return `takes back after you lost a ${NAME[takesBack]}.`
  if (o.material && net > 0) {
    const what = trade(o.material.won, o.material.lost)
    const both = doubleAttack(o)
    return both ? `attacks ${both} at the same time and wins ${what}.` : `wins ${what}.`
  }
  const loss = blunder.material
  if (blunder.mate !== null && blunder.mate < 0) return `stops the checkmate that ${blunder.move.san} allowed.`
  if (o.material && loss && loss.net < 0 && net === 0) {
    const hit = blunder.reply
    // The piece the blunder left to be taken is the one that moves away here.
    if (hit?.captured && hit.to === o.move.from && !o.move.captured) return `moves your ${NAME[o.move.piece]} out of danger.`
    return `avoids losing ${trade(loss.lost, loss.won)}.`
  }
  const chance = `keeps your win chance at ${percent(o.win)}`
  const saves = rescue(o.move)
  if (saves) return `${saves} and ${chance}.`
  const hit = targets(o.move).filter((name) => name !== 'king')
  if (hit.length) return `attacks the ${hit.join(' and ')} and ${chance}.`
  return `${chance}.`
}

/** Why a move is bad. Pass `hideAnswer` while the player can still try, so it gives nothing away. */
export function whyBad(o: Outcome, best: Outcome, hideAnswer: boolean): string {
  const them = o.move.color === 'w' ? 'Black' : 'White'
  const drop = `Your win chance drops from ${percent(best.win)} to ${percent(o.win)}.`
  if (o.reply?.san.endsWith('#')) return `lets ${them} play ${o.reply.san}, which is checkmate.`
  if (o.mate !== null && o.mate < 0) return `lets ${them} force checkmate in ${-o.mate}${o.reply ? `, starting with ${o.reply.san}` : ''}.`
  const mine = o.material
  if (mine && mine.net < 0 && mine.net < (best.material?.net ?? 0) && o.reply) {
    const what = trade(mine.lost, mine.won)
    return `loses ${what} after ${o.reply.san}. ${drop}`
  }
  if (!hideAnswer) {
    if (best.checkmate || (best.mate !== null && best.mate > 0)) return `misses a forced checkmate. ${drop}`
    const missed = best.material
    if (missed && missed.net > 0 && missed.net > (mine?.net ?? 0)) return `misses the chance to win ${trade(missed.won, missed.lost)}. ${drop}`
  }
  if (!o.reply) return `is a mistake. ${drop}`
  const hit = targets(o.reply)
  const threat = hit.length === 2 ? `, attacking your ${hit.join(' and ')} at the same time` : hit.length && hit[0] !== 'king' ? `, attacking your ${hit[0]}` : ''
  return `lets ${them} play ${o.reply.san}${threat}. ${drop}`
}

/** Works out a puzzle's explanations, asking the engine once per move. */
export class Explainer {
  private known = new Map<string, Outcome>()
  constructor(private engine: Evaluator) {}

  private async outcome(p: Puzzle, uci: string): Promise<Outcome> {
    const key = `${p.id} ${uci}`
    const saved = this.known.get(key)
    if (saved) return saved
    const line = [...p.history, uci]
    const after = positionAfter(line).isGameOver() ? null : await this.engine.evaluate(line, EXPLAIN_MS, true)
    const outcome = outcomeOf(p.history, uci, after)
    // The numbers saved with the puzzle come from a longer search.
    if (uci === p.playedUci) outcome.win = p.winAfter
    if (uci === p.bestUci) outcome.win = p.winBefore
    this.known.set(key, outcome)
    return outcome
  }

  /** `uci` is the move just tried, or null when the answer was shown. */
  async explain(p: Puzzle, uci: string | null, correct: boolean): Promise<Reason[]> {
    const best = await this.outcome(p, p.bestUci)
    if (uci && !correct) {
      const tried = await this.outcome(p, uci)
      // Stop before the answer, in case it turns up later in the line.
      const answer = tried.line.findIndex((m) => m.lan === p.bestUci)
      return [{ move: tried.move.san, text: whyBad(tried, best, true), line: answer < 0 ? tried.line : tried.line.slice(0, answer) }]
    }
    const played = await this.outcome(p, p.playedUci)
    const before = p.history.length ? positionAfter(p.history).history({ verbose: true }).at(-1)! : null
    const good = { move: p.bestSan, text: whyGood(best, played, before), line: best.line }
    if (uci && uci !== p.bestUci) {
      const tried = await this.outcome(p, uci)
      return [{ move: tried.move.san, text: whyGood(tried, played, before), line: tried.line }, good]
    }
    return [good, { move: `${p.playedSan}??`, text: whyBad(played, best, false), line: played.line }]
  }
}

