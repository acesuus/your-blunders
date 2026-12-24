import { positionAfter } from '../chess'
import { chooseAfterLoading, chooseAll, MAX_BATCH } from '../choice'
import { SITE_NAME } from '../importer'
import { outcome } from '../outcome'
import { dayKey, daysUntil } from '../schedule'
import { analyzeChosen, closeList, loadOlder, session } from '../session'
import type { GameRecord } from '../types'
import { h, label, plural } from './dom'
import { icon, type IconName } from './icons'
import { miniBoard } from './miniboard'

export function dayOf(playedAt: number): string {
  const date = new Date(playedAt)
  const ago = -daysUntil(dayKey(date))
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: ago > 300 ? 'numeric' : undefined })
}
const timeOf = (playedAt: number) => new Date(playedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export const SPEED_ICON: Record<string, IconName> = { ultrabullet: 'bullet', bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'daily', daily: 'daily' }

/** Marks the player's king: a crown for a win, or how a loss came about. The text beside it says the same. */
function endBadge(g: GameRecord) {
  if (!g.result) return null
  const sign = g.result === 'draw' ? '½' : g.result === 'win' ? icon('crown') : g.ending === 'checkmate' ? '#' : icon(g.ending === 'time' ? 'clock' : g.ending === 'resignation' ? 'flag' : 'cross')
  return h('span', { class: `end-badge ${g.result}` }, sign)
}
const finalBoard = (g: GameRecord) =>
  miniBoard(positionAfter(g.moves), g.moves.at(-1), g.color, endBadge(g), g.result === 'loss' ? g.color : g.result === 'win' ? (g.color === 'w' ? 'b' : 'w') : null)

/** The result as one big word, with how it came about beside it. */
export function resultLine(g: GameRecord) {
  const [word, ...how] = outcome(g).split(' ')
  return h('span', { class: `ended ${g.result ?? ''}` }, h('strong', {}, word), ' ', h('span', {}, how.join(' ')))
}

/** The kind of game, in its own colour. */
export function speedTag(g: GameRecord) {
  const kind = g.speed && SPEED_ICON[g.speed]
  return kind && h('span', { class: `speed ${kind}` }, icon(kind), h('span', {}, g.speed!))
}

/** The newest game up front, ready to analyze with one tap, and earlier ones below to tick. */
export function gamePicker() {
  let listed: GameRecord[] = []
  let done: ReadonlySet<string> = new Set()
  let chosen = new Set<string>()
  /** The newest game that wasn't analyzed when the list opened. */
  let first: GameRecord | null = null
  const boxes = new Map<string, HTMLInputElement>()

  const hero = h('div', { class: 'last-game' })
  const heroButton = h('button', { type: 'button', class: 'button', onclick: onHero })
  const heading = h('h2', { class: 'headline' })
  const toggle = h('button', { type: 'button', class: 'text-button', onclick: () => choose(chosen.size ? new Set() : chooseAll(listed, done)) })
  const limit = h('p', { class: 'detail', role: 'status' })
  const rows = h('ul', { class: 'games' })
  const older = h('button', { type: 'button', class: 'button tonal', onclick: loadOlder })
  const end = h('p', { class: 'detail end', tabindex: '-1' }, 'That’s every standard game.')
  const problem = h('div', { role: 'alert' })
  const analyze = h('button', { type: 'button', class: 'button', onclick: () => analyzeChosen(chosen) })
  const actions = h('div', { class: 'picker-actions' }, analyze)
  /** Sits in the top bar, so it stays in reach however far the list is scrolled. */
  const cancel = h('button', { type: 'button', class: 'text-button bar-action', onclick: () => void closeList() })
  const root = h('div', { class: 'picker' }, hero, heroButton, h('div', { class: 'between' }, heading, toggle), limit, rows, problem, older, end, actions)

  function onHero() {
    if (!first) return
    if (!chosen.size) return analyzeChosen(new Set([first.id]))
    if (chosen.has(first.id)) chosen.delete(first.id)
    else if (chosen.size < MAX_BATCH) chosen.add(first.id)
    choose(chosen)
  }

  function drawHero() {
    hero.hidden = heroButton.hidden = !first
    if (!first) return
    const g = first
    hero.replaceChildren(
      finalBoard(g),
      h('div', {},
        resultLine(g),
        h('p', { class: 'detail' }, `vs ${g.opponent}`),
        h('p', { class: 'detail' }, plural(Math.ceil(g.moves.length / 2), 'move')),
        h('p', { class: 'detail' }, `${dayOf(g.playedAt)}, ${timeOf(g.playedAt)}`),
        speedTag(g)),
    )
  }

  function tile(g: GameRecord) {
    const isDone = done.has(g.id)
    const box = h('input', { type: 'checkbox', disabled: isDone })
    box.addEventListener('change', () => {
      if (box.checked) chosen.add(g.id)
      else chosen.delete(g.id)
      choose(chosen)
    })
    if (!isDone) boxes.set(g.id, box)
    return h('li', {}, h('label', { class: `pick ${isDone ? 'analyzed' : ''}` },
      box, finalBoard(g),
      h('span', { class: 'about' }, resultLine(g), h('span', { class: 'tick', 'aria-hidden': 'true' }, icon('pawn'))),
      h('span', { class: 'detail opponent' }, `vs ${g.opponent}`),
      h('span', { class: 'about foot' }, speedTag(g), h('span', { class: 'date' }, isDone ? 'Analyzed' : dayOf(g.playedAt)))))
  }

  function choose(next: Set<string>) {
    chosen = next
    const full = chosen.size >= MAX_BATCH
    const free = boxes.size + (first ? 1 : 0)
    for (const [id, box] of boxes) {
      box.checked = chosen.has(id)
      box.disabled = full && !box.checked
    }
    toggle.hidden = !boxes.size
    toggle.textContent = chosen.size ? 'Clear' : 'Select all'
    limit.textContent = full && free > MAX_BATCH ? `${MAX_BATCH} selected, the most at once.` : ''
    if (first) {
      const included = chosen.has(first.id)
      heroButton.classList.toggle('tonal', chosen.size > 0)
      heroButton.replaceChildren(...(!chosen.size ? [h('span', {}, 'Analyze this game')] : included ? label('pawn', 'Included') : [h('span', {}, 'Include this game')]))
      if (chosen.size) heroButton.setAttribute('aria-pressed', String(included))
      else heroButton.removeAttribute('aria-pressed')
      heroButton.disabled = full && !included
    }
    analyze.textContent = `Analyze ${plural(chosen.size, 'game')}`
    actions.hidden = !chosen.size
    cancel.textContent = free ? 'Cancel' : 'Done'
    setBusy()
  }

  function setBusy() {
    const loading = session.phase !== 'idle'
    analyze.disabled = loading
    if (!chosen.size) heroButton.disabled = loading
    older.textContent = loading ? 'Loading…' : 'Load older games'
    // Not "disabled", which would drop keyboard focus. A second tap while loading does nothing.
    older.setAttribute('aria-disabled', String(loading))
  }

  /** Call when the fetched games or the analyzed ones change. */
  function update(analyzed: ReadonlySet<string>) {
    const list = session.list
    cancel.hidden = !list
    if (!list) {
      listed = []
      return
    }
    const opened = !listed.length
    if (opened || analyzed.size !== done.size) {
      done = analyzed
      if (opened || (first && done.has(first.id))) first = list.games.find((g) => !done.has(g.id)) ?? null
      boxes.clear()
      rows.replaceChildren(...list.games.filter((g) => g !== first).map(tile))
      drawHero()
      const next = opened ? new Set<string>() : new Set([...chosen].filter((id) => !done.has(id)))
      listed = list.games
      choose(next)
    } else if (list.games !== listed) {
      const next = chooseAfterLoading(chosen, listed, list.games, done)
      rows.append(...list.games.slice(listed.length).map(tile))
      listed = list.games
      choose(next)
    }
    heading.textContent = !first ? 'Your games' : first === listed[0] ? 'Earlier games' : 'Other games'
    heading.parentElement!.hidden = !rows.childElementCount
    const hadFocus = document.activeElement === older
    older.hidden = !list.more
    end.hidden = list.more
    setBusy()
    if (hadFocus && older.hidden) end.focus({ preventScroll: true })
    const failed = session.phase === 'idle' && session.notice?.kind === 'error' ? session.notice.text : ''
    problem.replaceChildren(...(failed ? [h('div', { class: 'card notice error' }, h('div', { class: 'notice-text' }, icon('alert'), h('p', {}, failed)))] : []))
  }

  return {
    root,
    cancel,
    update,
    title: () => (!first ? 'All analyzed' : first === listed[0] ? 'Your last game' : 'Not analyzed yet'),
    lead: () => (session.list ? `${session.list.username} on ${SITE_NAME[session.list.site]}` : ''),
  }
}
