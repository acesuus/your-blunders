import { Chess } from 'chess.js'
import { queue } from '../schedule'
import type { GameRecord, Puzzle } from '../types'
import { h, openDialog, plural } from './dom'
import { icon } from './icons'
import { miniBoard } from './miniboard'
import { dayOf, resultLine, speedTag } from './picker'

/** Asks which games to take puzzles from. Gives the chosen games, null for all of them, or undefined when cancelled. */
export async function chooseGames(games: GameRecord[], puzzles: Puzzle[], now: ReadonlySet<string> | null): Promise<ReadonlySet<string> | null | undefined> {
  const byId = new Map(games.map((g) => [g.id, g]))
  const groups = new Map<string, Puzzle[]>()
  for (const p of queue(puzzles)) groups.set(p.gameId, [...(groups.get(p.gameId) ?? []), p])
  const boxes = new Map<string, HTMLInputElement>()

  const tile = ([id, own]: [string, Puzzle[]]) => {
    const p = own[0]!
    const g = byId.get(id)
    const box = h('input', { type: 'checkbox', checked: !now || now.has(id), onchange: update })
    boxes.set(id, box)
    // The puzzle's own position: replaying every game to its end takes seconds on a phone.
    return h('li', {}, h('label', { class: 'pick' },
      box, miniBoard(new Chess(p.fen), p.history.at(-1), p.color),
      h('span', { class: 'about' }, h('span', { class: 'ended' }, h('strong', {}, String(own.length)), ' ', h('span', {}, own.length === 1 ? 'blunder' : 'blunders')), h('span', { class: 'tick', 'aria-hidden': 'true' }, icon('pawn'))),
      h('span', { class: 'detail opponent' }, `vs ${p.opponent}`),
      g?.result && h('span', { class: 'about small' }, resultLine(g)),
      h('span', { class: 'about foot' }, g && speedTag(g), h('span', { class: 'date' }, dayOf(p.playedAt)))))
  }

  const toggle = h('button', { type: 'button', class: 'text-button', onclick: () => {
    const all = ticked().length < boxes.size
    for (const box of boxes.values()) box.checked = all
    update()
  } })
  const go = h('button', { value: 'go', class: 'button' })
  const ticked = () => [...boxes].filter(([, box]) => box.checked).map(([id]) => id)
  function update() {
    const ids = ticked()
    toggle.textContent = ids.length < boxes.size ? 'Select all' : 'Clear'
    go.disabled = !ids.length
    go.textContent = ids.length ? `Fix ${plural(ids.reduce((n, id) => n + groups.get(id)!.length, 0), 'blunder')}` : 'Choose a game'
  }
  const list = h('ul', { class: 'games' }, ...[...groups].sort(([, a], [, b]) => b[0]!.playedAt - a[0]!.playedAt).map(tile))
  update()

  const answer = await openDialog('sheet', 'Choose games', '', [h('button', { value: '', class: 'button tonal' }, 'Cancel'), go], [h('div', { class: 'chooser', tabindex: '-1', autofocus: true }, toggle, list)])
  if (answer !== 'go') return undefined
  const ids = ticked()
  return ids.length === boxes.size ? null : new Set(ids)
}
