import { positionAfter } from '../chess'
import { chooseAfterLoading, chooseAll, MAX_BATCH } from '../choice'
import { between, isFiltered, lastDays, matcher, openingStats, speedOf, SPEEDS, type Dates, type Filter, type Speed, type Stats } from '../filter'
import { SITE_NAME } from '../importer'
import { outcome } from '../outcome'
import { dayKey, daysUntil } from '../schedule'
import { analyzeChosen, closeList, loadOlder, session, stop } from '../session'
import type { GameRecord } from '../types'
import { chooseLine, type NamedLine } from './bymoves'
import { h, openDialog, plural } from './dom'
import { icon, type IconName } from './icons'
import { miniBoard } from './miniboard'
import { resultBar } from './results'

export function dayOf(playedAt: number): string {
  const date = new Date(playedAt)
  const ago = -daysUntil(dayKey(date))
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: ago > 300 ? 'numeric' : undefined })
}
const timeOf = (playedAt: number) => new Date(playedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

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
  const kind = speedOf(g.speed)
  return kind && h('span', { class: `speed ${kind}` }, icon(kind), h('span', {}, g.speed!))
}

/** Cards drawn at a time. Each one replays its game, so hundreds at once would make a phone wait. */
const SHOWN = 20
const STEP = 10
const KINDS = [...new Set(Object.values(SPEEDS))]

/** Every opening the player has had, with how it went. Gives null when cancelled. */
async function chooseOpening(stats: Stats[]): Promise<string | null> {
  const row = (s: Stats) => h('li', {}, h('button', { value: s.name, class: 'opening' }, h('strong', {}, s.name), h('span', { class: 'date' }, plural(s.games, 'game')), resultBar(s)))
  const answer = await openDialog('sheet', 'Openings', '', [h('button', { value: '', class: 'button tonal' }, 'Cancel')], [h('div', { class: 'chooser', tabindex: '-1', autofocus: true }, h('ul', {}, ...stats.map(row)))])
  return answer || null
}

const PRESETS = [[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30 days'], [365, 'Last year']] as const
type NamedDates = Dates & { name: string }

/** A few usual periods, or the player's own dates. Gives null when cancelled. */
async function chooseDates(now: Dates | null): Promise<NamedDates | null> {
  const close = (event: Event) => (event.currentTarget as HTMLButtonElement).closest('dialog')!.close((event.currentTarget as HTMLButtonElement).value)
  // Not submit buttons, or Enter in a date field would press the first one.
  const preset = ([days, name]: (typeof PRESETS)[number]) => h('button', { type: 'button', value: days, class: 'button tonal', onclick: close }, name)
  const field = (name: string, at: number | null) => h('input', { type: 'date', 'aria-label': name, max: dayKey(), value: at && dayKey(new Date(at)) })
  const from = field('From', now?.from ?? null)
  const to = field('To', now?.to ? now.to - 1 : null)
  const answer = await openDialog('sheet', 'Dates', '', [
    h('button', { type: 'button', value: '', class: 'button tonal', onclick: close }, 'Cancel'),
    h('button', { value: 'own', class: 'button' }, 'Show games'),
  ], [h('div', { class: 'chooser dates', tabindex: '-1', autofocus: true }, ...PRESETS.map(preset), h('label', {}, h('span', { class: 'detail' }, 'From'), from), h('label', {}, h('span', { class: 'detail' }, 'To'), to))])
  if (answer !== 'own') {
    const chosen = PRESETS.find(([days]) => String(days) === answer)
    return chosen ? { ...lastDays(chosen[0]), name: chosen[1] } : null
  }
  const dates = between(from.value, to.value)
  if (!dates) return null
  const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  const first = dates.from !== null && day(dates.from)
  const last = dates.to !== null && day(dates.to - 1)
  return { ...dates, name: !last ? `Since ${first}` : !first ? `Until ${last}` : first === last ? first : `${first} – ${last}` }
}

/** Search and filters on top, then the newest game ready to analyze with one tap, and the others below to tick. */
export function gamePicker() {
  let done: ReadonlySet<string> = new Set()
  let chosen = new Set<string>()
  let filter: Filter & { dates: NamedDates | null; line: NamedLine | null } = { text: '', speeds: new Set(), opening: null, dates: null, line: null }
  /** The newest game that isn't analyzed yet. */
  let first: GameRecord | null = null
  /** The games that match, without `first` while it has its own place, and how many of them to draw. */
  let found: GameRecord[] = []
  let limit = SHOWN
  let opened = false
  let growing = false
  /** Waiting to start: going back as far as the chosen dates, or to the very first game. */
  let asked: 'dates' | 'all' | null = null
  /** What is loading now, or loaded last, was asked for up here. */
  let fromTop = false
  const tiles = new Map<string, { li: HTMLElement; box: HTMLInputElement | null }>()

  const search = h('input', { type: 'search', placeholder: 'Opponent or opening', 'aria-label': 'Search games', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', oninput: () => setFilter({ text: search.value }) })
  const speeds = h('div', { class: 'speeds', role: 'group', 'aria-label': 'Kind of game' })
  const speedButtons = new Map(KINDS.map((kind) => [kind, h('button', { type: 'button', class: `speed ${kind}`, onclick: () => onSpeed(kind) }, icon(kind), h('strong', {}), h('span', {}, kind))] as const))
  speeds.append(...speedButtons.values())
  /** A filter that is chosen in a sheet, and cleared with the cross that comes with it. */
  const sheetFilter = (name: IconName, title: string, all: string, open: () => void, clear: () => void) => {
    const text = h('span', {})
    const button = h('button', { type: 'button', class: 'filter-button', onclick: open }, icon(name), text)
    const cross = h('button', { type: 'button', class: 'icon-button', 'aria-label': all, onclick: () => (clear(), button.focus()) }, icon('cross'))
    const root = h('div', { class: 'sheet-filter' }, button, cross)
    const show = (value: string | null) => {
      root.classList.toggle('active', value !== null)
      text.textContent = value ?? title
      cross.hidden = value === null
    }
    return { root, show }
  }
  const opening = sheetFilter('opening', 'Openings', 'Show all openings', () => void onOpening(), () => setFilter({ opening: null }))
  const dates = sheetFilter('dates', 'Dates', 'Show all dates', () => void onDates(), () => setFilter({ dates: null }))
  const line = sheetFilter('moves', 'Moves', 'Show games with any moves', () => void onLine(), () => setFilter({ line: null }))
  const filters = h('div', { class: 'filters' }, h('label', { class: 'search' }, icon('search'), search), speeds, h('div', { class: 'sheet-filters' }, opening.root, line.root, dates.root))

  const checking = h('div', { class: 'checking', role: 'status' })
  const amount = h('span', { class: 'detail' })
  const all = h('button', { type: 'button', class: 'text-button', onclick: onAll })
  const amountRow = h('div', { class: 'between amount' }, amount, all)
  const heroHeading = h('h2', { class: 'headline' })
  const hero = h('div', { class: 'last-game' })
  const heroButton = h('button', { type: 'button', class: 'button', onclick: onHero })
  const newest = h('div', { class: 'newest' }, heroHeading, hero, heroButton)
  const heading = h('h2', { class: 'headline', 'aria-live': 'polite' })
  const toggle = h('button', { type: 'button', class: 'text-button', onclick: () => choose(chosen.size ? new Set() : chooseAll(listed(), done)) })
  const full = h('p', { class: 'detail', role: 'status' })
  const rows = h('ul', { class: 'games' })
  const more = h('button', { type: 'button', class: 'button tonal', onclick: onMore })
  const end = h('p', { class: 'detail end', tabindex: '-1' }, 'That’s every standard game.')
  /** For a failed check at the top, and for older games next to the button that asked. */
  const topProblem = h('div', { role: 'alert' })
  const problem = h('div', { role: 'alert' })
  const analyze = h('button', { type: 'button', class: 'button', onclick: () => void analyzeChosen(chosen) })
  const actions = h('div', { class: 'picker-actions' }, analyze)
  /** Sits in the top bar, so it stays in reach however far the list is scrolled. */
  const cancel = h('button', { type: 'button', class: 'text-button bar-action', onclick: () => void closeList() })
  const root = h('div', { class: 'picker' }, filters, amountRow, checking, topProblem, newest, h('div', { class: 'between' }, heading, toggle), full, rows, problem, more, end, actions)

  const games = () => session.list?.games ?? []
  const drawn = () => found.slice(0, limit)
  /** Every game on the screen, the newest one included. */
  const listed = () => (first && !newest.hidden ? [first, ...drawn()] : drawn())

  function setFilter(patch: Partial<typeof filter>) {
    filter = { ...filter, ...patch }
    limit = SHOWN
    draw()
  }

  function onSpeed(kind: Speed) {
    const next = new Set(filter.speeds)
    if (!next.delete(kind)) next.add(kind)
    setFilter({ speeds: next })
  }

  async function onLine() {
    const line = await chooseLine(games().filter(matcher({ ...filter, line: null })), filter.line)
    if (line) setFilter({ line })
  }

  async function onDates() {
    const dates = await chooseDates(filter.dates)
    if (!dates) return
    asked = 'dates'
    setFilter({ dates })
    fetchAsked()
  }

  const oldest = () => games().at(-1)?.playedAt ?? 0
  /** Everything from the chosen dates is here, so older games can't match. */
  const covered = () => filter.dates !== null && filter.dates.from !== null && oldest() < filter.dates.from

  function onAll() {
    if (session.phase !== 'idle' && !session.list?.checking) return void stop()
    asked = asked === 'all' ? null : 'all'
    fetchAsked()
    drawMore()
  }

  /** Goes back to the first game, or as far as the chosen dates, however many games that takes. Clearing the dates ends it. */
  function fetchAsked() {
    if (!asked || session.phase !== 'idle') return
    const everything = asked === 'all'
    asked = null
    fromTop = true
    if (everything) return loadOlder(() => false, Infinity)
    const goal = filter.dates && (filter.dates.from ?? filter.dates.to)
    if (!goal || oldest() < goal || !session.list?.more) return
    const { dates } = filter
    growing = true
    loadOlder((older) => filter.dates !== dates || (older.at(-1)?.playedAt ?? Infinity) < goal, Infinity)
  }

  async function onOpening() {
    const opening = await chooseOpening(openingStats(games().filter(matcher({ ...filter, opening: null }))))
    if (opening) setFilter({ opening })
  }

  function onHero() {
    if (!first) return
    if (!chosen.size) return void analyzeChosen(new Set([first.id]))
    if (chosen.has(first.id)) chosen.delete(first.id)
    else if (chosen.size < MAX_BATCH) chosen.add(first.id)
    choose(chosen)
  }

  /** Shows more of the games that are here already, and asks the site only after those. */
  function onMore() {
    if (found.length > limit) {
      const before = listed()
      limit += STEP
      draw(before)
    } else if (session.phase === 'idle') {
      growing = true
      fromTop = false
      limit += STEP
      const matches = matcher(filter)
      loadOlder((older) => older.some(matches))
    }
  }

  /** Near the end of the list, more games come by themselves. A search only goes back further when asked, or it could run through years. */
  const nearEnd = new IntersectionObserver(([entry]) => {
    if (entry!.isIntersecting && (found.length > limit || !isFiltered(filter))) onMore()
  }, { rootMargin: '0px 0px 800px' })

  function drawHero(g: GameRecord) {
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
    const known = tiles.get(g.id)
    if (known) return known.li
    const isDone = done.has(g.id)
    const box = h('input', { type: 'checkbox', disabled: isDone })
    box.addEventListener('change', () => {
      if (box.checked) chosen.add(g.id)
      else chosen.delete(g.id)
      choose(chosen)
    })
    const li = h('li', {}, h('label', { class: `pick ${isDone ? 'analyzed' : ''}` },
      box, finalBoard(g),
      h('span', { class: 'about' },
        resultLine(g),
        h('span', { class: 'opponent' }, h('span', { class: 'sr-only' }, 'against '), g.opponent),
        h('span', { class: 'foot' }, speedTag(g), h('span', { class: 'date' }, isDone ? 'Analyzed' : dayOf(g.playedAt))))))
    tiles.set(g.id, { li, box: isDone ? null : box })
    return li
  }

  function drawFilters() {
    const all = games()
    filters.hidden = all.length < 2
    const others = all.filter(matcher({ ...filter, speeds: new Set() }))
    const played = new Set(all.map((g) => speedOf(g.speed)))
    speeds.hidden = played.size < 2
    for (const [kind, button] of speedButtons) {
      button.hidden = !played.has(kind)
      button.setAttribute('aria-pressed', String(filter.speeds.has(kind)))
      button.querySelector('strong')!.textContent = String(others.filter((g) => speedOf(g.speed) === kind).length)
    }
    opening.root.hidden = !all.some((g) => g.opening)
    opening.show(filter.opening)
    line.show(filter.line?.name ?? null)
    dates.show(filter.dates?.name ?? null)
  }

  /** `before` is what was listed, when this only adds games to it. */
  function draw(before?: GameRecord[]) {
    const all = games()
    const filtered = isFiltered(filter)
    const newestLeft = all.find((g) => !done.has(g.id)) ?? null
    if (newestLeft && newestLeft !== first) drawHero(newestLeft)
    first = newestLeft
    newest.hidden = !first || filtered
    heroHeading.textContent = first === all[0] ? 'Last game' : 'Not analyzed yet'
    found = all.filter(matcher(filter)).filter((g) => filtered || g !== first)
    drawFilters()

    // The same cards go back in, so a focused one needs its focus again.
    const focused = document.activeElement as HTMLElement | null
    const cards = drawn().map(tile)
    // Left alone when nothing changed, or a tap at that moment would be lost.
    if (cards.length !== rows.childElementCount || cards.some((card, i) => card !== rows.children[i])) rows.replaceChildren(...cards)
    if (focused && focused !== document.activeElement && rows.contains(focused)) focused.focus({ preventScroll: true })

    heading.parentElement!.hidden = !filtered && !found.length
    choose(before ? chooseAfterLoading(chosen, before, listed(), done) : chosen)
    // Observing again reports the button even if it never left the screen.
    nearEnd.unobserve(more)
    nearEnd.observe(more)
  }

  function choose(next: Set<string>) {
    chosen = next
    const isFull = chosen.size >= MAX_BATCH
    let free = first && !newest.hidden ? 1 : 0
    for (const g of drawn()) {
      const box = tiles.get(g.id)?.box
      if (!box) continue
      free++
      box.checked = chosen.has(g.id)
      box.disabled = isFull && !box.checked
    }
    toggle.hidden = !free && !chosen.size
    toggle.textContent = chosen.size ? 'Clear' : 'Select all'
    full.textContent = isFull && free > MAX_BATCH ? `${MAX_BATCH} selected, the most at once.` : ''
    if (first) {
      const included = chosen.has(first.id)
      heroButton.classList.toggle('tonal', chosen.size > 0)
      heroButton.replaceChildren(h('span', {}, !chosen.size ? 'Analyze this game' : included ? 'Included' : 'Include this game'))
      if (chosen.size) heroButton.setAttribute('aria-pressed', String(included))
      else heroButton.removeAttribute('aria-pressed')
      heroButton.disabled = isFull && !included
    }
    analyze.textContent = `Analyze ${plural(chosen.size, 'game')}`
    actions.hidden = !chosen.size
    cancel.textContent = first ? 'Cancel' : 'Done'
    drawMore()
  }

  function drawMore() {
    const list = session.list
    const hidden = found.length > limit
    const loading = session.phase !== 'idle' && !list?.checking
    const seeking = (loading || asked === 'dates') && filter.dates !== null
    heading.textContent = !isFiltered(filter) ? (first ? 'Other games' : 'All analyzed')
      : found.length ? plural(found.length, 'game')
      : seeking ? 'Looking…'
      : covered() || !list?.more ? 'No games match' : `None in your last ${plural(games().length, 'game')}`
    more.textContent = loading ? 'Loading…' : hidden ? 'Show more' : isFiltered(filter) ? 'Search older games' : 'Load older games'
    const count = games().length
    const plenty = `${count.toLocaleString()} ${count === 1 ? 'game' : 'games'}`
    const active = loading || asked === 'all'
    amountRow.hidden = !list?.more && !active
    amount.textContent = active ? `${plenty}, back to ${dayOf(oldest())}` : `${plenty} loaded`
    all.textContent = active ? 'Stop' : 'Load all'
    all.setAttribute('aria-label', active ? 'Stop loading games' : 'Load all games')
    // Not "disabled", which would drop keyboard focus. A second tap while loading does nothing.
    more.setAttribute('aria-disabled', String(!hidden && session.phase !== 'idle'))
    const hadFocus = document.activeElement === more
    more.hidden = !hidden && (!list?.more || covered())
    end.hidden = hidden || covered() || Boolean(list?.more)
    if (hadFocus && more.hidden) end.focus({ preventScroll: true })
  }

  /** Call when the fetched games or the analyzed ones change. */
  let last: GameRecord[] | null = null
  function update(analyzed: ReadonlySet<string>) {
    const { list } = session
    cancel.hidden = !list
    if (!list) {
      opened = false
      last = null
      first = null
      tiles.clear()
      return
    }
    if (!opened) {
      opened = true
      growing = false
      done = analyzed
      chosen = new Set()
      search.value = ''
      filter = { text: '', speeds: new Set(), opening: null, dates: null, line: null }
      asked = null
      fromTop = false
      limit = SHOWN
    }
    if (analyzed.size !== done.size) {
      done = analyzed
      chosen = new Set([...chosen].filter((id) => !done.has(id)))
      tiles.clear()
      last = null
    }
    if (list.games !== last) {
      const before = growing ? listed() : undefined
      last = list.games
      draw(before)
    } else drawMore()
    if (session.phase === 'idle') growing = false
    fetchAsked()
    const busy = session.phase === 'fetching' && (list.checking || fromTop)
    if (checking.childElementCount !== (busy ? 2 : 0)) checking.replaceChildren(...(busy ? [h('span', { class: 'sr-only' }, 'Looking for games'), h('div', { class: 'progress waiting', 'aria-hidden': 'true' }, h('span'))] : []))
    const failed = session.phase === 'idle' && session.notice?.kind === 'error' ? session.notice.text : ''
    const card = () => h('div', { class: 'card notice error' }, h('div', { class: 'notice-text' }, icon('alert'), h('p', {}, failed)))
    topProblem.replaceChildren(...(failed && (list.checking || fromTop) ? [card()] : []))
    problem.replaceChildren(...(failed && !list.checking && !fromTop ? [card()] : []))
  }

  return {
    root,
    cancel,
    update,
    title: 'Your games',
    lead: () => (session.list ? `${session.list.username} on ${SITE_NAME[session.list.site]}` : ''),
  }
}
