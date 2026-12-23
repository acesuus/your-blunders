import { allPuzzles } from '../db'
import { on } from '../events'
import { forecast } from '../schedule'
import { h, label, screen } from './dom'

export function progressScreen(): HTMLElement {
  const content = h('div', { class: 'stack' })
  const root = screen('Progress', content)

  async function render() {
    const all = await allPuzzles()
    const importLink = h('a', { class: 'button', href: '#import' }, ...label('import', 'Import games'))
    if (!all.length) {
      content.replaceChildren(h('p', { class: 'lead' }, 'Your review schedule shows up here once you have puzzles.'), importLink)
      return
    }
    const week = forecast(all)
    const due = week[0]!.count
    const most = Math.max(...week.map((d) => d.count), 1)
    const day = (date: Date, i: number) => (i ? date.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today')
    content.replaceChildren(
      h('section', { class: 'card due' },
        h('p', {}, h('span', { class: 'big' }, String(due)), ' ', h('span', { class: 'detail' }, due === 1 ? 'puzzle due today' : 'puzzles due today')),
        due > 0 && h('a', { class: 'button', href: '#puzzle' }, ...label('next', 'Start'))),
      h('section', { class: 'card' },
        h('h2', { class: 'headline' }, 'Next 7 days'),
        h('ol', { class: 'week' }, ...week.map(({ date, count }, i) =>
          h('li', {}, h('span', { class: 'count' }, String(count)), h('span', { class: 'column', style: `--part: ${count / most}` }), h('span', {}, day(date, i)))))),
      h('section', { class: 'card tight' },
        h('h2', { class: 'headline' }, `${all.filter((p) => p.solved).length} of ${all.length} solved`),
        h('p', { class: 'detail' }, 'At least once')),
      ...(due ? [] : [importLink]),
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
