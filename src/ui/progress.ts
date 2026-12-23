import { allPuzzles } from '../db'
import { on } from '../events'
import { isDue } from '../schedule'
import { h, label, screen } from './dom'
import { icon, type IconName } from './icons'

export function progressScreen(): HTMLElement {
  const stats = h('dl', { class: 'stats' })
  const action = h('div')
  const root = screen('Progress', stats, action)

  async function render() {
    const all = await allPuzzles()
    const due = all.filter((p) => isDue(p)).length
    const stat = (name: IconName, title: string, value: number, note: string) => h('div', { class: 'card' }, h('dt', {}, icon(name), title), h('dd', { class: 'value' }, String(value)), h('dd', { class: 'detail' }, note))
    stats.replaceChildren(
      stat('calendar', 'Due today', due, due ? 'Ready to solve now' : 'Nothing to review'),
      stat('puzzle', 'Total', all.length, 'Puzzles saved'),
      stat('solved', 'Solved', all.filter((p) => p.solved).length, 'At least once'),
    )
    action.replaceChildren(h('a', { class: 'button', href: due ? '#puzzle' : '#import' }, ...(due ? label('next', 'Solve due puzzles') : label('import', 'Import games'))))
  }
  on('data', render)
  on('reset', render)
  root.addEventListener('shown', render)
  void render()
  return root
}
