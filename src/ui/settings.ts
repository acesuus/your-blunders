import { forgetAccounts } from '../accounts'
import { createBackup, parseBackup } from '../backup'
import { allGames, allPuzzles, deleteAll, mergeBackup } from '../db'
import { emit } from '../events'
import { canPromptInstall, isInstalled, onInstallChange, platform, promptInstall } from '../platform'
import { dayKey } from '../schedule'
import { stop } from '../session'
import { confirmDanger, group, h, plural, screen, toast } from './dom'
import { icon, type IconName } from './icons'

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
      forgetAccounts()
      emit('reset')
      toast('All data deleted.')
    })

  const text = (label: string, detail = '') => h('span', { class: 'row-text' }, h('span', {}, label), detail && h('span', { class: 'detail' }, detail))
  const glyph = (name: IconName) => h('span', { class: `glyph glyph-${name}` }, icon(name))
  const button = (name: IconName, label: string, detail: string, onclick: () => void, kind = '') => h('button', { type: 'button', class: `row ${kind}`, onclick }, glyph(name), text(label, detail))
  const link = (name: IconName, href: string, label: string, detail = '') => h('a', { class: 'row', href, target: '_blank', rel: 'noopener noreferrer' }, glyph(name), text(label, detail), h('span', { class: 'chevron' }, icon('chevron')))

  const install = h('div')
  function renderInstall() {
    install.hidden = isInstalled()
    const steps = platform === 'ios'
      ? h('div', { class: 'row' }, glyph('upload'), text('Tap Share, then Add to Home Screen', 'Install before you import, because the installed app keeps its own puzzles.'))
      : h('div', { class: 'row' }, glyph('install'), text('Open the browser menu', 'Then tap Install app or Add to Home screen.'))
    install.replaceChildren(
      group('Install', 'Opens full screen and works offline.', canPromptInstall() ? button('install', 'Install app', 'Add Your Blunders to this device', () => void promptInstall()) : steps),
    )
  }
  onInstallChange(renderInstall)
  renderInstall()

  return screen(
    'Settings',
    install,
    group('Backup', 'Your puzzles live only on this device. Export a backup to keep them safe or move to another phone.',
      button('upload', 'Export backup', '', save), button('restore', 'Import backup', '', () => file.click()), file),
    group('Data', '', button('trash', 'Delete all data', '', erase, 'danger')),
    group('About', 'Your Blunders is free software under the GNU GPL, version 3 or later. It comes with no warranty.',
      SOURCE_URL && link('code', SOURCE_URL, 'Source code of this app'),
      link('engine', 'https://github.com/nmrugg/stockfish.js/tree/v19.0.2', 'Stockfish.js source code', 'The chess engine, version 19, under the GPL'),
      link('engine', 'https://github.com/official-stockfish/Stockfish', 'Original Stockfish source code'),
      link('document', 'licenses/GPL-3.0.txt', 'GPL licence'),
      link('document', 'licenses/THIRD-PARTY.txt', 'Other licences')),
  )
}
