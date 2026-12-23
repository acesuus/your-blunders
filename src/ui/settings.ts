import { createBackup, parseBackup } from '../backup'
import { allGames, allPuzzles, deleteAll, mergeBackup } from '../db'
import { emit } from '../events'
import { canPromptInstall, isInstalled, onInstallChange, platform, promptInstall } from '../platform'
import { dayKey } from '../schedule'
import { stop } from '../session'
import { confirmDanger, group, h, icon, plural, screen, toast } from './dom'

const SOURCE_URL: string | undefined = import.meta.env.VITE_SOURCE_URL

export function settingsScreen(): HTMLElement {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup file', onchange: () => void restore() })

  async function guarded(task: () => Promise<void>) {
    try {
      await task()
    } catch (error) {
      toast((error as Error).message)
    }
  }

  const save = () =>
    guarded(async () => {
      const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
      const url = URL.createObjectURL(new Blob([JSON.stringify(createBackup(games, puzzles))], { type: 'application/json' }))
      h('a', { href: url, download: `your-blunders-${dayKey()}.json` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      toast(`Backup created with ${plural(puzzles.length, 'puzzle')}.`)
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
      toast(`Backup imported with ${plural(backup.puzzles.length, 'puzzle')}.`)
    })

  const erase = () =>
    guarded(async () => {
      const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
      const body = `This removes ${plural(puzzles.length, 'puzzle')}, ${plural(games.length, 'game')} and your review history from this device. You can’t undo it.`
      if (!(await confirmDanger('Delete all data?', body, 'Delete', 'Cancel'))) return
      await stop()
      await deleteAll()
      localStorage.removeItem('your-blunders:last-user')
      emit('reset')
      toast('All data deleted.')
    })

  const text = (label: string, detail = '') => h('span', { class: 'row-text' }, h('span', {}, label), detail && h('span', { class: 'detail' }, detail))
  const button = (label: string, detail: string, onclick: () => void, kind = '') => h('button', { type: 'button', class: `row ${kind}`, onclick }, text(label, detail))
  const link = (href: string, label: string, detail = '') => h('a', { class: 'row', href, target: '_blank', rel: 'noopener noreferrer' }, text(label, detail), icon('chevron'))

  const install = h('div')
  function renderInstall() {
    install.hidden = isInstalled()
    const steps = platform === 'ios'
      ? h('div', { class: 'row' }, icon('share'), text('Tap Share, then Add to Home Screen', 'Install before you import, because the installed app keeps its own puzzles.'))
      : h('div', { class: 'row' }, text('Open the browser menu', 'Then tap Install app or Add to Home screen.'))
    install.replaceChildren(
      group('Install', 'Opens full screen and works offline.', canPromptInstall() ? button('Install app', 'Add Your Blunders to this device', () => void promptInstall()) : steps),
    )
  }
  onInstallChange(renderInstall)
  renderInstall()

  return screen(
    'Settings',
    install,
    group('Backup', 'Your puzzles live only on this device. Export a backup to keep them safe or move to another phone.',
      button('Export backup', '', save), button('Import backup', '', () => file.click()), file),
    group('Data', '', button('Delete all data', '', erase, 'danger')),
    group('About', 'Your Blunders is free software under the GNU GPL, version 3 or later. It comes with no warranty.',
      SOURCE_URL && link(SOURCE_URL, 'Source code of this app'),
      link('https://github.com/nmrugg/stockfish.js/tree/v19.0.2', 'Stockfish.js source code', 'The chess engine, version 19, under the GPL'),
      link('https://github.com/official-stockfish/Stockfish', 'Original Stockfish source code'),
      link('licenses/GPL-3.0.txt', 'GPL licence'),
      link('licenses/THIRD-PARTY.txt', 'Other licences')),
  )
}
