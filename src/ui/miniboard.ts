import { positionAfter } from '../chess'
import type { Color } from '../types'
import { h } from './dom'

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

/** A small picture of the position after `moves`, seen from the player's side, with the last move marked. */
export function miniBoard(moves: string[], color: Color): HTMLElement {
  const place = (el: HTMLElement, file: number, rank: number) => {
    el.style.left = `${(color === 'w' ? file : 7 - file) * 12.5}%`
    el.style.top = `${(color === 'w' ? 7 - rank : rank) * 12.5}%`
    return el
  }
  const at = (square: string) => [square.charCodeAt(0) - 97, Number(square[1]) - 1] as const
  const last = moves.at(-1)
  const marks = last ? [last.slice(0, 2), last.slice(2, 4)].map((s) => place(h('span', { class: 'mark-square' }), ...at(s))) : []
  const pieces = positionAfter(moves).board().flat().flatMap((p) => {
    if (!p) return []
    const el = document.createElement('piece')
    el.className = `${NAMES[p.type]} ${p.color === 'w' ? 'white' : 'black'}`
    return place(el, ...at(p.square))
  })
  return h('span', { class: 'mini-board cg-wrap', 'aria-hidden': 'true' }, ...marks, ...pieces)
}
