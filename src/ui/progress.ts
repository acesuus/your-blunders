import { allPuzzles } from '../db'
import { on } from '../events'
import { isDue } from '../schedule'
import { h } from './dom'

export function progressScreen(): HTMLElement {
  const stats = h('dl', { class: 'stats' })
  const action = h('div')
  const root = h('section', { class: 'screen' }, h('h1', {}, 'Progress'), stats, action)

  async function render() {
    const all = await allPuzzles()
    const due = all.filter((p) => isDue(p)).length
    const stat = (label: string, value: number, note: string) => h('div', {}, h('dt', {}, label), h('dd', {}, String(value)), h('dd', { class: 'note' }, note))
    stats.replaceChildren(
      stat('Due today', due, 'Ready to solve now'),
      stat('Total', all.length, 'Blunders turned into puzzles'),
      stat('Solved', all.filter((p) => p.solved).length, 'Solved at least once'),
    )
    action.replaceChildren(h('a', { class: 'button', href: due ? '#puzzle' : '#import' }, due ? 'Solve due puzzles' : 'Import games'))
  }
  on('data', render)
  on('reset', render)
  root.addEventListener('shown', render)
  void render()
  return root
}
