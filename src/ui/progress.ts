import { allPuzzles } from '../db'
import { on } from '../events'
import { isDue } from '../schedule'
import { h, screen } from './dom'

export function progressScreen(): HTMLElement {
  const stats = h('dl', { class: 'stats' })
  const action = h('div')
  const root = screen('Progress', stats, action)

  async function render() {
    const all = await allPuzzles()
    const due = all.filter((p) => isDue(p)).length
    const stat = (label: string, value: number, note: string) => h('div', { class: 'card' }, h('dt', {}, label), h('dd', { class: 'value' }, String(value)), h('dd', { class: 'detail' }, note))
    stats.replaceChildren(
      stat('Due today', due, due ? 'Ready to solve now' : 'Nothing to review'),
      stat('Total', all.length, 'Puzzles saved'),
      stat('Solved', all.filter((p) => p.solved).length, 'At least once'),
    )
    action.replaceChildren(h('a', { class: 'button', href: due ? '#puzzle' : '#import' }, due ? 'Solve due puzzles' : 'Import games'))
  }
  on('data', render)
  on('reset', render)
  root.addEventListener('shown', render)
  void render()
  return root
}
