import { forgetAccounts } from '../accounts'
import { allGames, allPuzzles, deleteAll } from '../db'
import { emit, on } from '../events'
import { canPromptInstall, isInstalled, onInstallChange, platform, promptInstall } from '../platform'
import { setPracticeGames } from '../practice'
import { isSolved } from '../schedule'
import { stop } from '../session'
import { confirmDanger, group, h, plural, screen, toast } from './dom'
import { icon, type IconName } from './icons'

const SOURCE_URL: string | undefined = import.meta.env.VITE_SOURCE_URL

export function settingsScreen(): HTMLElement {
  async function guarded(task: () => Promise<void>) {
    try {
      await task()
    } catch (error) {
      toast((error as Error).message)
    }
  }

  const erase = () =>
    guarded(async () => {
      const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
      const body = `This removes ${plural(puzzles.length, 'blunder')}, ${plural(games.length, 'game')} and your review history from this device. You can’t undo it.`
      if (!(await confirmDanger('Delete all data?', body, 'Delete', 'Cancel'))) return
      await stop()
      await deleteAll()
      forgetAccounts()
      setPracticeGames(null)
      emit('reset')
      toast('All data deleted.')
    })

  const text = (title: string, detail = '') => h('span', { class: 'row-text' }, h('span', {}, title), detail && h('span', { class: 'detail' }, detail))
  const glyph = (name: IconName) => h('span', { class: `glyph glyph-${name}` }, icon(name))
  const button = (name: IconName, title: string, detail: string, onclick: () => void, kind = '') => h('button', { type: 'button', class: `row ${kind}`, onclick }, glyph(name), text(title, detail))
  const link = (name: IconName, href: string, title: string, detail = '') => h('a', { class: 'row', href, target: '_blank', rel: 'noopener noreferrer' }, glyph(name), text(title, detail), h('span', { class: 'chevron' }, icon('chevron')))

  const saved = h('section', { class: 'card saved', 'aria-label': 'Saved on this device' })
  const eraseRow = button('trash', 'Delete all data', '', erase, 'danger')
  const data = group('Data', '', eraseRow)
  async function renderSaved() {
    const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
    const solved = puzzles.filter(isSolved).length
    data.hidden = saved.hidden = !games.length && !puzzles.length
    saved.replaceChildren(h('ul', { class: 'stats' }, ...([[puzzles.length, 'Blunders'], [solved, 'Fixed'], [games.length, 'Games']] as const).map(([n, name]) =>
      h('li', {}, h('strong', {}, n.toLocaleString()), ' ', h('span', { class: 'detail' }, name)))))
  }
  on('data', renderSaved)
  on('reset', renderSaved)
  void renderSaved()

  const install = h('div')
  function renderInstall() {
    install.hidden = isInstalled()
    const steps = platform === 'ios'
      ? h('div', { class: 'row' }, glyph('install'), text('Add to Home Screen', 'Tap Share to find it, then import your games again there.'))
      : h('div', { class: 'row' }, glyph('install'), text('Install app', 'Find it in your browser’s menu'))
    install.replaceChildren(
      group('Install', '', canPromptInstall() ? button('install', 'Install app', '', () => void promptInstall()) : steps),
    )
  }
  onInstallChange(renderInstall)
  renderInstall()

  return screen(
    'Settings',
    saved,
    data,
    install,
    group('About', 'Free software under the GNU GPL, version 3 or later. No warranty.',
      SOURCE_URL && link('code', SOURCE_URL, 'Source code'),
      h('details', {},
        h('summary', { class: 'row' }, glyph('document'), text('Licenses'), h('span', { class: 'chevron' }, icon('chevron'))),
        link('engine', 'https://github.com/nmrugg/stockfish.js/tree/v19.0.2', 'Stockfish.js source code'),
        link('engine', 'https://github.com/official-stockfish/Stockfish', 'Original Stockfish source code'),
        link('document', 'licenses/GPL-3.0.txt', 'GPL license'),
        link('document', 'licenses/THIRD-PARTY.txt', 'Other licenses'))),
  )
}
