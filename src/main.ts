import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { allPuzzles } from './db'
import { on } from './events'
import { isDue } from './schedule'
import { h } from './ui/dom'
import { importScreen } from './ui/import'
import { progressScreen } from './ui/progress'
import { puzzleScreen } from './ui/puzzle'
import { settingsScreen } from './ui/settings'

const ICONS = {
  import: 'M12 3v11m0 0 4-4m-4 4-4-4M4 17v3h16v-3',
  puzzle: 'M4 4h16v16H4zM12 4v16M4 12h16',
  progress: 'M5 20v-6m7 6V4m7 16v-9',
  settings: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5v5M8.5 14.5v5',
}
type Tab = keyof typeof ICONS
const LABELS: Record<Tab, string> = { import: 'Import', puzzle: 'Puzzle', progress: 'Progress', settings: 'Settings' }
const TABS = Object.keys(ICONS) as Tab[]

function icon(path: string): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', path)
  svg.append(p)
  return svg
}

async function start() {
  const due = async () => (await allPuzzles()).filter((p) => isDue(p)).length
  if (!TABS.includes(location.hash.slice(1) as Tab)) history.replaceState(null, '', (await due()) ? '#puzzle' : '#import')

  const screens: Record<Tab, HTMLElement> = { import: importScreen(), puzzle: puzzleScreen(), progress: progressScreen(), settings: settingsScreen() }
  const badge = h('span', { class: 'badge', hidden: true })
  const links = Object.fromEntries(
    TABS.map((t) => [t, h('a', { href: `#${t}` }, icon(ICONS[t]), h('span', {}, LABELS[t]), t === 'puzzle' && badge)]),
  ) as unknown as Record<Tab, HTMLElement>
  const banner = h('div', { class: 'banner', role: 'status' })
  const main = h('main', {}, ...Object.values(screens))
  document.querySelector('#app')!.replaceChildren(banner, main, h('nav', { 'aria-label': 'Main' }, ...Object.values(links)))

  const show = () => {
    const hash = location.hash.slice(1) as Tab
    const tab = TABS.includes(hash) ? hash : 'import'
    for (const t of TABS) {
      screens[t].hidden = t !== tab
      if (t === tab) links[t].setAttribute('aria-current', 'page')
      else links[t].removeAttribute('aria-current')
    }
    document.title = `${LABELS[tab]} · Your Blunders`
    screens[tab].dispatchEvent(new Event('shown'))
    scrollTo(0, 0)
  }
  addEventListener('hashchange', show)
  show()

  const updateBadge = async () => {
    const n = await due()
    badge.hidden = !n
    badge.replaceChildren(n > 99 ? '99+' : String(n), h('span', { class: 'sr-only' }, ' due'))
  }
  on('data', updateBadge)
  on('reset', updateBadge)
  void updateBadge()

  const say = (text: string, button: string, action: () => void) =>
    banner.replaceChildren(h('p', {}, text), h('button', { type: 'button', class: 'button quiet', onclick: action }, button))
  const updateApp = registerSW({
    onOfflineReady: () => say('Ready to use offline.', 'Dismiss', () => banner.replaceChildren()),
    onNeedRefresh: () => say('An update is ready.', 'Reload', () => void updateApp(true)),
  })
}

start().catch((error: unknown) => {
  console.error(error)
  document.querySelector('#app')!.replaceChildren(
    h('main', {}, h('section', { class: 'screen' }, h('h1', {}, 'Couldn’t open your puzzles'), h('p', {}, 'This browser is blocking local storage. Leave private browsing or allow site data, then reload.'))),
  )
})
