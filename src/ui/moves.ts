import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess, type Move } from 'chess.js'
import { playUci } from '../chess'
import { h, openDialog } from './dom'
import { icon } from './icons'

export const sideName = (color: 'w' | 'b') => (color === 'w' ? 'white' : 'black')

const PIECES = [['k', 'king'], ['q', 'queen'], ['r', 'rook'], ['b', 'bishop'], ['n', 'knight'], ['p', 'pawn']] as const

/** The position in words, for screen readers. For example "White: king g1, rooks a1 f1. Black: king g8." */
export function positionText(chess: Chess): string {
  const side = (color: 'w' | 'b') =>
    PIECES.flatMap(([type, name]) => {
      const squares = chess.findPiece({ type, color })
      return squares.length ? [`${name}${squares.length > 1 ? 's' : ''} ${squares.join(' ')}`] : []
    }).join(', ')
  return `White: ${side('w')}. Black: ${side('b')}.`
}

/** Where each piece can go, in the form the board wants. */
export function destsOf(chess: Chess): Dests {
  const dests: Dests = new Map()
  for (const m of chess.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to])
  return dests
}

/** The move made on the board, after asking what a pawn promotes to. Null when that is cancelled. */
export async function boardMove(fen: string, from: Key, to: Key): Promise<Move | null> {
  const chess = new Chess(fen)
  const options = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to)
  if (options.length < 2) return options[0] ?? null
  const piece = await openDialog('sheet', 'Promote to', '', [
    ...(['queen', 'rook', 'bishop', 'knight'] as const).map((role) => {
      const art = document.createElement('piece')
      art.className = `${role} ${sideName(chess.turn())}`
      return h('button', { value: role === 'knight' ? 'n' : role[0], class: 'piece-choice' }, h('span', { class: 'cg-wrap', 'aria-hidden': 'true' }, art), `${role[0]!.toUpperCase()}${role.slice(1)}`)
    }),
    h('button', { value: '', class: 'text-button' }, 'Cancel'),
  ])
  return options.find((m) => m.promotion === piece) ?? null
}

function legalMove(fen: string, text: string): Move | null {
  const move = playUci(new Chess(fen), text.toLowerCase())
  if (move) return move
  try {
    return new Chess(fen).move(text)
  } catch {
    return null
  }
}

/** A way to move without the board, for keyboards and screen readers. Null when cancelled. */
export async function typedMove(fen: string): Promise<Move | null> {
  const input = h('input', { id: 'typed-move', type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', autofocus: true, 'aria-describedby': 'typed-error' })
  const error = h('p', { id: 'typed-error', class: 'field-error', role: 'alert' })
  input.addEventListener('input', () => (error.textContent = ''))
  const answer = openDialog('alert', 'Type a move', 'For example Nf3 or g1f3.', [
    h('button', { type: 'button', class: 'text-button', onclick: (e: Event) => (e.target as Element).closest('dialog')!.close('') }, 'Cancel'),
    h('button', { value: 'play', class: 'text-button strong' }, 'Play move'),
  ], [h('div', { class: 'field' }, h('label', { for: 'typed-move' }, 'Move'), input), error])
  input.form!.addEventListener('submit', (event) => {
    if (legalMove(fen, input.value.trim())) return
    event.preventDefault()
    error.textContent = input.value.trim() ? `“${input.value.trim()}” isn’t a legal move here.` : 'Enter a move first.'
    input.focus()
  })
  return (await answer) === 'play' ? legalMove(fen, input.value.trim()) : null
}

/** Back, the moves, and forward. `onStep` gets the move to show, or -1 for the position before the first one. */
export function stepper(onStep: (i: number) => void) {
  let at = -1
  let moves: HTMLButtonElement[] = []
  const list = h('div', { class: 'line' })
  const control = (name: string, by: number) =>
    h('button', { type: 'button', class: `icon-button ${by < 0 ? 'back' : ''}`, 'aria-label': name, onclick: () => onStep(Math.max(-1, Math.min(moves.length - 1, at + by))) }, icon('chevron'))
  const back = control('Previous move', -1)
  const forward = control('Next move', 1)
  return {
    parts: [back, list, forward],
    setMoves(line: Move[]) {
      moves = line.map((m, i) => h('button', { type: 'button', onclick: () => onStep(i) }, m.san))
      list.replaceChildren(...moves)
    },
    show(i: number) {
      at = i
      for (const [n, button] of moves.entries()) {
        if (n === i) button.setAttribute('aria-current', 'step')
        else button.removeAttribute('aria-current')
      }
      // Not "disabled", which would drop keyboard focus.
      back.setAttribute('aria-disabled', String(i < 0))
      forward.setAttribute('aria-disabled', String(i === moves.length - 1))
      const current = moves[Math.max(i, 0)]
      if (current) list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2
    },
  }
}
