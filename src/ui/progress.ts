import { allGames, allPuzzles } from '../db'
import { on } from '../events'
import { recentGames } from '../insights'
import { isDue, isSolved } from '../schedule'
import type { GameRecord, Puzzle } from '../types'
import { h, label, plural, screen } from './dom'

const shortDate = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** Every blunder is a square, filled in once it's solved. */
function solved(all: Puzzle[]): HTMLElement {
  const done = all.filter(isSolved).length
  const due = all.filter((p) => isDue(p)).length
  const left = all.length - done
  const across = all.length <= 40 ? 10 : all.length <= 150 ? 15 : all.length <= 400 ? 20 : 30
  return h('section', { class: 'card solved-card' },
    h('h2', {}, h('span', { class: 'big' }, String(done)), ' ', h('span', { class: 'detail' }, `of ${plural(all.length, 'blunder')} solved`)),
    h('div', { class: 'squares', 'aria-hidden': 'true', style: `--across: ${across}` },
      ...all.map((_, i) => h('span', { class: i < done ? 'square filled' : 'square' }))),
    due > 0
      ? h('a', { class: 'button', href: '#puzzle' }, ...label('next', `Solve ${plural(due, 'puzzle')}`))
      : h('p', { class: 'detail' }, left ? `${left} left. Back tomorrow.` : 'All solved. Import more games after you play.'))
}

function perGame(recent: { game: GameRecord; count: number }[]): HTMLElement {
  const total = recent.reduce((sum, r) => sum + r.count, 0)
  const most = Math.max(...recent.map((r) => r.count), 1)
  const average = (total / recent.length).toLocaleString(undefined, { maximumFractionDigits: 1 })
  return h('section', { class: 'card' },
    h('div', {},
      h('h2', { class: 'headline' }, `${average} ${average === '1' ? 'blunder' : 'blunders'} a game`),
      h('p', { class: 'detail' }, `Average of your last ${recent.length} analyzed games`)),
    h('div', {},
      h('ol', { class: 'bars', 'aria-label': 'Blunders in each game, oldest first' }, ...recent.map(({ game, count }) =>
        h('li', {}, h('span', { class: 'count' }, String(count)), h('span', { class: 'column', style: `--part: ${count / most}` }), h('span', { class: 'sr-only' }, ` vs ${game.opponent}, ${shortDate(game.playedAt)}`)))),
      h('div', { class: 'between ends', 'aria-hidden': 'true' }, h('span', {}, shortDate(recent[0]!.game.playedAt)), h('span', {}, shortDate(recent.at(-1)!.game.playedAt)))))
}

export function progressScreen(): HTMLElement {
  const content = h('div', { class: 'stack' })
  const root = screen('Progress', content)

  async function render() {
    const [all, games] = await Promise.all([allPuzzles(), allGames()])
    const recent = recentGames(games, all)
    const importLink = h('a', { class: 'button', href: '#import' }, ...label('import', 'Import games'))
    if (!all.length) {
      content.replaceChildren(h('p', { class: 'lead' }, 'See how many blunders you’ve solved here once you have puzzles.'), importLink)
      return
    }
    content.replaceChildren(
      solved(all),
      // Fewer games than this say nothing about how someone plays.
      ...(recent.length >= 3 ? [perGame(recent)] : []),
      ...(all.some((p) => isDue(p)) ? [] : [importLink]),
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
