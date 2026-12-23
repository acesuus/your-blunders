import { allGames, allPuzzles } from '../db'
import { on } from '../events'
import { SITE_NAME } from '../importer'
import { memoryOf, missedLast, recentGames, worstStretch, type Memory } from '../insights'
import { daysUntil, forecast } from '../schedule'
import type { GameRecord, Puzzle } from '../types'
import { h, label, plural, screen } from './dom'
import { icon } from './icons'
import { miniBoard } from './miniboard'

const MEMORY: [Memory, string][] = [['learned', 'Learned'], ['learning', 'Learning'], ['new', 'To learn']]
const shortDate = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** What is due now, with the week ahead below it. */
function today(all: Puzzle[]): HTMLElement {
  const week = forecast(all)
  const due = week[0]!.count
  const most = Math.max(...week.map((d) => d.count))
  const next = daysUntil(all.map((p) => p.due).sort()[0]!)
  return h('section', { class: 'card' },
    due
      ? h('div', { class: 'due' },
          h('h2', {}, h('span', { class: 'big' }, String(due)), ' ', h('span', { class: 'detail' }, due === 1 ? 'puzzle due today' : 'puzzles due today')),
          h('a', { class: 'button', href: '#puzzle' }, ...label('next', 'Start')))
      : h('div', {},
          h('h2', { class: 'headline' }, 'Nothing due today'),
          h('p', { class: 'detail' }, `Your next review is ${next === 1 ? 'tomorrow' : `in ${next} days`}.`)),
    most > 0 && h('ol', { class: 'bars week', 'aria-label': 'Puzzles due in the next 7 days' }, ...week.map(({ date, count }, i) =>
      h('li', {}, h('span', { class: 'count' }, String(count)), h('span', { class: 'column', style: `--part: ${count / most}` }), h('span', {}, i ? date.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today')))))
}

/** Every blunder is a square that fills in as it is learned. */
function memory(all: Puzzle[]): HTMLElement {
  const count = (kind: Memory) => all.filter((p) => memoryOf(p) === kind).length
  const across = all.length <= 40 ? 10 : all.length <= 150 ? 15 : all.length <= 400 ? 20 : 30
  return h('section', { class: 'card' },
    h('div', {},
      h('h2', { class: 'headline' }, `${count('learned')} of ${plural(all.length, 'blunder')} learned`),
      h('p', { class: 'detail' }, 'Learned means right 5 times in a row.')),
    h('div', { class: 'squares', 'aria-hidden': 'true', style: `--across: ${across}` },
      ...[...all].sort((a, b) => b.stage - a.stage).map((p) => h('span', { class: `square ${memoryOf(p)}` }))),
    h('ul', { class: 'key' }, ...MEMORY.map(([kind, name]) => h('li', {}, h('span', { class: `square ${kind}` }), h('span', {}, h('strong', {}, String(count(kind))), ` ${name}`)))))
}

function missed(puzzles: Puzzle[]): HTMLElement {
  const percent = (win: number) => `${Math.round(win * 100)}%`
  return h('section', { class: 'card' },
    h('h2', { class: 'headline' }, 'Missed last time'),
    h('ul', { class: 'missed' }, ...puzzles.slice(0, 3).map((p) =>
      h('li', {}, h('a', { class: 'missed-game', href: p.url, target: '_blank', rel: 'noopener noreferrer' },
        miniBoard([...p.history, p.playedUci], p.color),
        h('span', { class: 'row-text' },
          h('span', { class: 'opponent' }, `${p.playedSan}??`),
          h('span', { class: 'detail' }, `vs ${p.opponent}`),
          h('span', { class: 'detail' }, `Win chance ${percent(p.winBefore)} to ${percent(p.winAfter)}`)),
        icon('external'),
        h('span', { class: 'sr-only' }, ` View this game on ${SITE_NAME[p.site]} (opens a new tab)`))))),
    puzzles.length > 3 && h('p', { class: 'detail' }, `and ${puzzles.length - 3} more`))
}

function perGame(recent: { game: GameRecord; count: number }[], all: Puzzle[]): HTMLElement {
  const total = recent.reduce((sum, r) => sum + r.count, 0)
  const most = Math.max(...recent.map((r) => r.count), 1)
  const average = (total / recent.length).toLocaleString(undefined, { maximumFractionDigits: 1 })
  const worst = worstStretch(all)
  return h('section', { class: 'card' },
    h('div', {},
      h('h2', { class: 'headline' }, `${average} ${average === '1' ? 'blunder' : 'blunders'} a game`),
      h('p', { class: 'detail' }, `Average of your last ${recent.length} analyzed games`)),
    h('div', {},
      h('ol', { class: 'bars', 'aria-label': 'Blunders in each game, oldest first' }, ...recent.map(({ game, count }) =>
        h('li', {}, h('span', { class: 'count' }, String(count)), h('span', { class: 'column', style: `--part: ${count / most}` }), h('span', { class: 'sr-only' }, ` vs ${game.opponent}, ${shortDate(game.playedAt)}`)))),
      h('div', { class: 'between ends', 'aria-hidden': 'true' }, h('span', {}, shortDate(recent[0]!.game.playedAt)), h('span', {}, shortDate(recent.at(-1)!.game.playedAt)))),
    worst && h('p', { class: 'detail insight' }, `You blunder most ${worst.where}: ${worst.count} of ${all.length}.`))
}

export function progressScreen(): HTMLElement {
  const content = h('div', { class: 'stack' })
  const root = screen('Progress', content)

  async function render() {
    const [all, games] = await Promise.all([allPuzzles(), allGames()])
    const recent = recentGames(games, all)
    const importLink = h('a', { class: 'button', href: '#import' }, ...label('import', 'Import games'))
    if (!all.length) {
      content.replaceChildren(h('p', { class: 'lead' }, 'See what’s due and which blunders you’ve learned here once you have puzzles.'), importLink)
      return
    }
    const again = missedLast(all)
    content.replaceChildren(
      today(all),
      memory(all),
      ...(again.length ? [missed(again)] : []),
      // Fewer games than this say nothing about how someone plays.
      ...(recent.length >= 3 ? [perGame(recent, all)] : []),
      ...(all.some((p) => daysUntil(p.due) <= 0) ? [] : [importLink]),
    )
  }
  on('data', render)
  on('reset', render)
  root.addEventListener('shown', render)
  // An installed app can stay open past midnight.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void render())
  void render()
  return root
}
