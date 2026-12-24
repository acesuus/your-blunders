import { allGames, allPuzzles } from '../db'
import { on } from '../events'
import { recentGames } from '../insights'
import { setPracticeGames } from '../practice'
import { isSolved } from '../schedule'
import type { GameRecord, Puzzle } from '../types'
import { h, label, plural, screen } from './dom'

const shortDate = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** Every blunder is a square, filled in once it's solved. */
function solved(all: Puzzle[]): HTMLElement {
  const done = all.filter(isSolved).length
  const left = all.length - done
  const across = all.length <= 40 ? 10 : all.length <= 150 ? 15 : all.length <= 400 ? 20 : 30
  return h('section', { class: 'card solved-card' },
    h('h2', {}, h('span', { class: 'big' }, String(done)), ' ', h('span', { class: 'detail' }, `of ${plural(all.length, 'blunder')} fixed`)),
    h('div', { class: 'squares', 'aria-hidden': 'true', style: `--across: ${across}` },
      ...all.map((_, i) => h('span', { class: i < done ? 'square filled' : 'square' }))),
    left > 0 && h('a', { class: 'button', href: '#puzzle', onclick: () => setPracticeGames(null) }, ...label('next', `Fix ${plural(left, 'blunder')}`)))
}

function perGame(recent: { game: GameRecord; count: number }[]): HTMLElement {
  const total = recent.reduce((sum, r) => sum + r.count, 0)
  const most = Math.max(...recent.map((r) => r.count), 1)
  const average = (total / recent.length).toLocaleString(undefined, { maximumFractionDigits: 1 })
  return h('section', { class: 'card' },
    h('div', {},
      h('h2', { class: 'headline' }, `${average} ${average === '1' ? 'blunder' : 'blunders'} a game`),
      h('p', { class: 'detail' }, `Last ${recent.length} games`)),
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
    const importLink = h('a', { class: 'button', href: '#import' }, ...label('import', all.length ? 'Add more games' : 'Import games'))
    if (!all.length) {
      content.replaceChildren(
        h('section', { class: 'card solved-card' },
          h('p', { class: 'headline' }, 'Each blunder you fix fills a square'),
          h('div', { class: 'squares', 'aria-hidden': 'true', style: '--across: 10' }, ...Array.from({ length: 30 }, () => h('span', { class: 'square' })))),
        importLink)
      return
    }
    content.replaceChildren(
      solved(all),
      // Fewer games than this say nothing about how someone plays.
      ...(recent.length >= 3 ? [perGame(recent)] : []),
      ...(!all.every(isSolved) ? [] : [importLink]),
    )
  }
  on('data', render)
  on('reset', render)
  root.addEventListener('shown', render)
  void render()
  return root
}
