import { chooseAfterLoading, chooseAll, MAX_BATCH } from '../choice'
import { SITE_NAME } from '../importer'
import { analyzeChosen, closeList, loadOlder, session } from '../session'
import type { GameRecord } from '../types'
import { h, label, plural } from './dom'
import { icon } from './icons'

const RESULT = { win: 'Win', loss: 'Loss', draw: 'Draw' }

/** The list of fetched games, where the user ticks the ones to analyze. */
export function gamePicker() {
  let listed: GameRecord[] = []
  let done: ReadonlySet<string> = new Set()
  let chosen = new Set<string>()
  const boxes = new Map<string, HTMLInputElement>()

  const count = h('p', { class: 'headline', role: 'status' })
  const toggle = h('button', { type: 'button', class: 'text-button', onclick: () => choose(chosen.size ? new Set() : chooseAll(listed, done)) })
  const rows = h('ul', { class: 'rows games' })
  const older = h('button', { type: 'button', class: 'button tonal', onclick: loadOlder })
  const end = h('p', { class: 'detail end', tabindex: '-1' }, 'That’s every standard game.')
  const problem = h('div', { role: 'alert' })
  const analyze = h('button', { type: 'button', class: 'button', onclick: () => analyzeChosen(chosen) })
  const cancel = h('button', { type: 'button', class: 'button tonal', onclick: () => void closeList() }, 'Cancel')
  const root = h('div', { class: 'picker' }, h('div', { class: 'between' }, count, toggle), rows, problem, older, end, h('div', { class: 'picker-actions' }, cancel, analyze))

  function row(g: GameRecord) {
    const isDone = done.has(g.id)
    const box = h('input', { type: 'checkbox', disabled: isDone })
    box.addEventListener('change', () => {
      if (box.checked) chosen.add(g.id)
      else chosen.delete(g.id)
      choose(chosen)
    })
    if (!isDone) boxes.set(g.id, box)
    const when = new Date(g.playedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    return h('li', {}, h('label', { class: `row pick ${isDone ? 'analyzed' : ''}` },
      box, h('span', { class: 'tick', 'aria-hidden': 'true' }, icon('check')),
      h('span', { class: 'row-text' }, h('span', { class: 'opponent' }, `vs ${g.opponent}`), h('span', { class: 'detail' }, isDone ? `${when}, analyzed` : when)),
      g.result && h('span', { class: `game-result ${g.result}` }, RESULT[g.result])))
  }

  function choose(next: Set<string>) {
    chosen = next
    const full = chosen.size >= MAX_BATCH
    for (const [id, box] of boxes) {
      box.checked = chosen.has(id)
      box.disabled = full && !box.checked
    }
    count.textContent = !boxes.size ? 'All analyzed' : full && boxes.size > MAX_BATCH ? `${MAX_BATCH} selected, the most at once` : `${chosen.size} of ${boxes.size} selected`
    toggle.hidden = !boxes.size
    toggle.textContent = chosen.size ? 'Clear' : 'Select all'
    analyze.replaceChildren(...label('search', chosen.size ? `Analyze ${plural(chosen.size, 'game')}` : 'Choose a game'))
    analyze.disabled = !chosen.size || session.phase !== 'idle'
    analyze.hidden = !boxes.size
    cancel.textContent = boxes.size ? 'Cancel' : 'Done'
  }

  /** Call when the fetched games or the analyzed ones change. */
  function update(analyzed: ReadonlySet<string>) {
    const list = session.list
    if (!list) {
      listed = []
      return
    }
    const loading = session.phase !== 'idle'
    const sameList = listed.length > 0 && list.games[0]!.id === listed[0]!.id
    if (!loading || !sameList) {
      const next = sameList ? chooseAfterLoading(chosen, listed, list.games, analyzed) : chooseAll(list.games, analyzed)
      const added = sameList && list.games.length > listed.length
      if (!sameList || added || analyzed.size !== done.size) {
        done = analyzed
        boxes.clear()
        rows.replaceChildren(...list.games.map(row))
      }
      listed = list.games
      choose(new Set([...next].filter((id) => boxes.has(id))))
    }
    const hadFocus = document.activeElement === older
    older.hidden = !list.more
    end.hidden = list.more
    older.textContent = loading ? 'Loading…' : 'Load older games'
    // Not "disabled", which would drop keyboard focus. A second tap while loading does nothing.
    older.setAttribute('aria-disabled', String(loading))
    if (hadFocus && older.hidden) end.focus({ preventScroll: true })
    analyze.disabled = !chosen.size || loading
    const failed = !loading && session.notice?.kind === 'error' ? session.notice.text : ''
    problem.replaceChildren(...(failed ? [h('div', { class: 'card notice error' }, h('div', { class: 'notice-text' }, icon('alert'), h('p', {}, failed)))] : []))
  }

  return { root, update, title: 'Choose games', lead: () => (session.list ? `${session.list.username} on ${SITE_NAME[session.list.site]}` : '') }
}
