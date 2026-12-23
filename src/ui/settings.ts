import { createBackup, parseBackup } from '../backup'
import { allGames, allPuzzles, deleteAll, mergeBackup } from '../db'
import { emit } from '../events'
import { dayKey } from '../schedule'
import { stop } from '../session'
import { ask, h, plural } from './dom'

const SOURCE_URL: string | undefined = import.meta.env.VITE_SOURCE_URL

export function settingsScreen(): HTMLElement {
  const status = h('div', { 'aria-live': 'polite' })
  const say = (text: string, kind = 'done') => status.replaceChildren(h('div', { class: `notice ${kind}` }, h('p', {}, text)))
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup file', onchange: () => void restore() })

  async function guarded(task: () => Promise<void>) {
    try {
      await task()
    } catch (error) {
      say((error as Error).message, 'error')
    }
  }

  const save = () =>
    guarded(async () => {
      const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
      const url = URL.createObjectURL(new Blob([JSON.stringify(createBackup(games, puzzles))], { type: 'application/json' }))
      h('a', { href: url, download: `your-blunders-${dayKey()}.json` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      say(`Backup created with ${plural(puzzles.length, 'puzzle')}.`)
    })

  const restore = () =>
    guarded(async () => {
      const chosen = file.files?.[0]
      if (!chosen) return
      const content = await chosen.text()
      file.value = ''
      const backup = parseBackup(content)
      await mergeBackup(backup.games, backup.puzzles)
      emit('data')
      say(`Backup imported with ${plural(backup.puzzles.length, 'puzzle')}.`)
    })

  const erase = () =>
    guarded(async () => {
      const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
      const answer = await ask('Delete all data?', `This removes ${plural(puzzles.length, 'puzzle')}, ${plural(games.length, 'game')} and your review history from this device. You can’t undo it.`, [{ label: 'Delete everything', value: 'delete', class: 'button danger' }], 'Keep my data')
      if (answer !== 'delete') return
      await stop()
      await deleteAll()
      localStorage.removeItem('your-blunders:last-user')
      emit('reset')
      say('All data deleted.')
    })

  const link = (href: string, text: string) => h('li', {}, h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text))
  return h(
    'section',
    { class: 'screen' },
    h('h1', {}, 'Settings'),
    status,
    h('h2', {}, 'Backup'),
    h('p', {}, 'Your puzzles live only on this device. Export a backup to keep them safe or move to another phone.'),
    h('div', { class: 'stack' },
      h('button', { type: 'button', class: 'button', onclick: save }, 'Export backup'),
      h('button', { type: 'button', class: 'button secondary', onclick: () => file.click() }, 'Import backup'), file),
    h('h2', {}, 'Install the app'),
    h('p', {}, 'iPhone: open this page in Safari, tap Share, then Add to Home Screen. Android: open the browser menu, then tap Install app or Add to Home screen.'),
    h('h2', {}, 'Delete data'),
    h('button', { type: 'button', class: 'button danger', onclick: erase }, 'Delete all data'),
    h('h2', {}, 'About'),
    h('p', {}, 'Your Blunders is free software under the GNU GPL, version 3 or later. It comes with no warranty. Chess analysis is by Stockfish 19, also under the GPL.'),
    h('ul', { class: 'links' },
      ...(SOURCE_URL ? [link(SOURCE_URL, 'Source code of this app')] : []),
      link('https://github.com/nmrugg/stockfish.js/tree/v19.0.2', 'Stockfish.js source code'),
      link('https://github.com/official-stockfish/Stockfish', 'Original Stockfish source code'),
      link('licenses/GPL-3.0.txt', 'GPL licence'),
      link('licenses/THIRD-PARTY.txt', 'Other licences')),
  )
}
