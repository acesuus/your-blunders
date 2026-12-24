import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key } from '@lichess-org/chessground/types'
import { Chess, type Move } from 'chess.js'
import { playUci, positionAfter } from '../chess'
import type { Evaluation } from '../engine'
import { pawns, whiteChance } from '../readout'
import { engine } from '../session'
import type { Puzzle } from '../types'
import { h } from './dom'
import { icon } from './icons'
import { boardMove, destsOf, positionText, sideName, stepper, typedMove } from './moves'

/** A quick look first, then longer ones. Kept short, because a search can't be cut off when the player moves on. After the last the engine rests, to spare the battery. */
const PASSES_MS = [300, 500, 700]
/** The engine's best few moves, and how far to follow each. */
const LINES = 3
const AHEAD = 8

/** A board to try any move from a puzzle's position, for either side, with the engine's opinion. Works offline. */
export function explorer(onClose: () => void) {
  let puzzle: Puzzle | null = null
  /** The moves tried so far. Shortcut: one line only, a different move replaces what followed. Add branches if people miss them. */
  let line: Move[] = []
  let at = -1
  let ground: Api | null = null
  let thinking = false
  let failed = false
  const known = new Map<string, { evaluation: Evaluation; passes: number }>()

  const status = h('span', { class: 'played', role: 'status' })
  const title = h('h1', { class: 'bar-text', tabindex: '-1' }, h('span', { class: 'task' }, 'Analysis'), ' ', status)
  const keyboard = h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Type a move', onclick: () => void type() }, icon('keyboard'))
  const share = h('span')
  const score = h('b')
  const evalBar = h('div', { class: 'eval-bar', 'aria-hidden': 'true' }, share, score)
  const board = h('div', { class: 'board' })
  const position = h('p', { class: 'sr-only' })
  const steps = stepper((i) => show(i))
  const list = h('div', { class: 'engine-lines' })
  /** What the list shows, so it is only rebuilt when that changes and a tap isn't lost. */
  let listed = ''
  const root = h('div', { class: 'explore', hidden: true },
    h('div', { class: 'bar inline' }, title, keyboard),
    h('div', { class: 'arena' }, evalBar, board),
    position,
    h('div', { class: 'player', role: 'group', 'aria-label': 'Moves' }, ...steps.parts),
    list,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button tonal', onclick: () => history.back() }, 'Back to blunder')))

  const path = () => [...puzzle!.history, ...line.slice(0, at + 1).map((m) => m.lan)]
  const fen = () => line[at]?.after ?? puzzle!.fen

  function open(p: Puzzle) {
    puzzle = p
    line = []
    failed = false
    known.clear()
    root.hidden = false
    evalBar.classList.toggle('flipped', p.color === 'b')
    steps.setMoves(line)
    // Lets the phone's Back gesture close the board.
    history.pushState({ ...history.state, exploring: true }, '')
    show(-1)
    scrollTo(0, 0)
    title.focus({ preventScroll: true })
  }

  function close() {
    if (root.hidden) return
    root.hidden = true
    puzzle = null
    dropStep()
    onClose()
  }

  /** A step left in the history by a board that is no longer open would swallow the next Back. */
  function dropStep() {
    if (history.state?.exploring) history.replaceState({ ...history.state, exploring: false }, '')
  }
  // The page may have been reloaded with the board open.
  dropStep()

  addEventListener('popstate', () => {
    if (!history.state?.exploring) close()
    else if (root.hidden) dropStep()
  })

  function show(i: number) {
    at = i
    steps.show(i)
    draw()
    void think()
  }

  function play(move: Move) {
    if (line[at + 1]?.lan !== move.lan) {
      line = [...line.slice(0, at + 1), move]
      steps.setMoves(line)
    }
    show(at + 1)
  }

  async function onBoardMove(from: Key, to: Key) {
    const before = fen()
    const move = await boardMove(before, from, to)
    if (!puzzle || fen() !== before) return
    if (move) play(move)
    else draw()
  }

  async function type() {
    const before = fen()
    const move = await typedMove(before)
    if (move && puzzle && fen() === before) play(move)
  }

  function draw() {
    // A hidden board has no size, so arrows can't be placed. It is drawn again when the screen is shown.
    if (!puzzle || !board.clientWidth) return
    const chess = new Chess(fen())
    const turn = sideName(chess.turn())
    const evaluation = known.get(path().join())?.evaluation
    const last = path().at(-1)
    const config = {
      fen: fen(),
      orientation: sideName(puzzle.color),
      turnColor: turn,
      check: chess.isCheck(),
      lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined,
      animation: { enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 180 },
      movable: { free: false, color: turn, dests: destsOf(chess), rookCastle: false, events: { after: onBoardMove } },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      drawable: { enabled: false, visible: true, autoShapes: evaluation ? [{ orig: evaluation.best.slice(0, 2) as Key, dest: evaluation.best.slice(2, 4) as Key, brush: 'green' }] : [] },
    } as const
    if (!ground) ground = Chessground(board, config)
    else ground.set(config)
    ground.state.dom.bounds.clear()
    position.textContent = positionText(chess)
    describe(chess, evaluation)
  }

  /** `text` is for the bar, from White's side. */
  function setBar(white: number, text: string) {
    share.style.transform = `scaleY(${white})`
    score.textContent = text.replace(/^[+-]/, '')
    evalBar.classList.toggle('black-ahead', white < 0.5)
  }

  function note(text: string) {
    listed = text
    list.replaceChildren(h('p', { class: 'detail' }, text))
  }

  function describe(chess: Chess, evaluation: Evaluation | undefined) {
    const player = puzzle!.color
    const turn = chess.turn()
    const end = positionAfter(path())
    if (end.isCheckmate()) {
      setBar(turn === 'w' ? 0 : 1, '#')
      status.textContent = turn === player ? 'Checkmate. You lose here' : 'Checkmate. You win here'
      return note('')
    }
    if (end.isDraw()) {
      setBar(0.5, '½')
      status.textContent = 'This is a draw'
      return note('')
    }
    // The number stays up until the new one is in, so nothing flickers. The old lines would be wrong here.
    if (!evaluation) return note(failed ? 'The engine stopped. Make a move to try again.' : 'Thinking…')
    const white = whiteChance(evaluation.score, turn)
    setBar(white, pawns(evaluation.score, turn))
    status.textContent = `Your win chance is ${Math.round((player === 'w' ? white : 1 - white) * 100)}%`
    const lines = (evaluation.top ?? []).map((t) => {
      const next = new Chess(chess.fen())
      return { score: pawns(t.score, turn), moves: t.line.slice(0, AHEAD).flatMap((uci) => playUci(next, uci) ?? []) }
    })
    const key = `${path().join()} ${lines.map((l) => l.score + l.moves.map((m) => m.san).join()).join('|')}`
    if (key === listed) return
    listed = key
    list.replaceChildren(...lines.map((l) => h('div', { class: 'engine-line' },
      h('span', { class: `score ${l.score.startsWith('-') ? 'black' : 'white'}` }, l.score),
      h('div', { class: 'line' }, ...l.moves.map((m, i) => h('button', { type: 'button', onclick: () => follow(l.moves, i) }, m.san))))))
  }

  /** Puts one of the engine's lines on the board, up to the move tapped. The rest stays ahead, for the forward button. */
  function follow(moves: Move[], i: number) {
    const from = at + 1
    line = [...line.slice(0, from), ...moves]
    steps.setMoves(line)
    show(from + i)
  }

  /** Looks at the position on the board until it has had every pass. Moving on switches to the new one, one search at a time. */
  async function think() {
    if (thinking) return
    thinking = true
    failed = false
    while (puzzle && board.clientWidth) {
      const moves = path()
      const key = moves.join()
      const passes = known.get(key)?.passes ?? 0
      if (passes >= PASSES_MS.length || positionAfter(moves).isGameOver()) break
      try {
        const evaluation = await engine.evaluate(moves, PASSES_MS[passes]!, true, LINES)
        known.set(key, { evaluation, passes: passes + 1 })
      } catch {
        failed = true
      }
      if (puzzle && path().join() === key) draw()
      if (failed) break
    }
    thinking = false
  }

  /** Call when the screen is shown again. */
  function refresh() {
    if (!puzzle) return
    draw()
    ground?.redrawAll()
    void think()
  }

  return { root, open, close, refresh }
}
