import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key } from '@lichess-org/chessground/types'
import { Chess, type Move } from 'chess.js'
import { playUci } from '../chess'
import { follows, nextMoveStats, type Line } from '../filter'
import type { Color, GameRecord } from '../types'
import { h, openDialog, plural } from './dom'
import { icon } from './icons'
import { boardMove, destsOf, positionText, sideName, stepper, typedMove } from './moves'
import { resultBar } from './results'

export type NamedLine = Line & { name: string }

/** A board to play the first moves on, with what came next in the player's own games. Gives null when cancelled. */
export async function chooseLine(games: GameRecord[], now: Line | null): Promise<NamedLine | null> {
  let color: Color = now?.color ?? 'w'
  const start = new Chess()
  let line: Move[] = (now?.moves ?? []).flatMap((uci) => playUci(start, uci) ?? [])
  let at = line.length - 1
  let ground: Api | null = null

  const board = h('div', { class: 'board' })
  const position = h('p', { class: 'sr-only', role: 'status' })
  const steps = stepper((i) => show(i))
  const next = h('ul', { class: 'next-moves', 'aria-label': 'Next moves' })
  const go = h('button', { value: 'go', class: 'button' })
  const side = (value: Color, name: string) => h('label', {}, h('input', { type: 'radio', name: 'side', value, checked: color === value, onchange: () => ((color = value), draw()) }), h('span', {}, name))
  const content = h('div', { class: 'chooser by-moves', tabindex: '-1', autofocus: true },
    h('fieldset', { class: 'segmented' }, h('legend', { class: 'sr-only' }, 'Your side'), h('div', {}, side('w', 'White'), side('b', 'Black'))),
    board,
    position,
    h('div', { class: 'player', role: 'group', 'aria-label': 'Moves' }, ...steps.parts, h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Type a move', onclick: () => void type() }, icon('keyboard'))),
    next)

  const fen = () => line[at]?.after ?? new Chess().fen()
  const played = () => line.slice(0, at + 1)

  function show(i: number) {
    at = i
    steps.show(i)
    draw()
  }

  function play(move: Move) {
    if (line[at + 1]?.lan !== move.lan) {
      line = [...played(), move]
      steps.setMoves(line)
    }
    show(at + 1)
  }

  async function onBoardMove(from: Key, to: Key) {
    const move = await boardMove(fen(), from, to)
    if (move) play(move)
    else draw()
  }

  async function type() {
    const move = await typedMove(fen())
    if (move) play(move)
  }

  function draw() {
    const chess = new Chess(fen())
    const turn = sideName(chess.turn())
    const last = line[at]
    const config = {
      fen: fen(),
      orientation: sideName(color),
      turnColor: turn,
      check: chess.isCheck(),
      lastMove: last ? [last.from as Key, last.to as Key] : undefined,
      animation: { enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 180 },
      movable: { free: false, color: turn, dests: destsOf(chess), rookCastle: false, events: { after: onBoardMove } },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      drawable: { enabled: false },
    } as const
    if (!ground) ground = Chessground(board, config)
    else ground.set(config)
    // It remembers where it was on the screen, and the sheet slides in.
    ground.state.dom.bounds.clear()
    position.textContent = positionText(chess)

    const matching = games.filter((g) => follows(g, { color, moves: played().map((m) => m.lan) }))
    next.replaceChildren(...nextMoveStats(matching, at + 1).flatMap((s) => {
      const move = playUci(new Chess(fen()), s.name)
      return move ? [h('li', {}, h('button', { type: 'button', class: 'next-move', onclick: () => play(move) }, h('strong', {}, move.san), resultBar(s), h('span', { class: 'date' }, plural(s.games, 'game'))))] : []
    }))
    next.scrollTop = 0
    go.disabled = !matching.length
    go.textContent = matching.length ? `Show ${plural(matching.length, 'game')}` : 'No games'
  }

  const answer = openDialog('sheet', 'Moves', '', [
    h('button', { type: 'button', class: 'button tonal', onclick: (e: Event) => (e.currentTarget as Element).closest('dialog')!.close('') }, 'Cancel'),
    go,
  ], [content])
  // The board can only be drawn once it has a size.
  steps.setMoves(line)
  show(at)
  content.closest('dialog')!.addEventListener('animationend', () => ground!.state.dom.bounds.clear())
  const chosen = (await answer) === 'go'
  ground!.destroy()
  if (!chosen) return null
  const moves = played()
  const text = moves.map((m, i) => (i % 2 ? m.san : `${i / 2 + 1}. ${m.san}`)).join(' ')
  return { color, moves: moves.map((m) => m.lan), name: [color === 'w' ? 'White' : 'Black', text].filter(Boolean).join(', ') }
}
