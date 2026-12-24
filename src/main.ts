import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './styles/base.css'
import './styles/ios.css'
import './styles/android.css'
import { registerSW } from 'virtual:pwa-register'
import { allPuzzles } from './db'
import { on } from './events'
import { platform } from './platform'
import { isSolved } from './schedule'
import { h, toast } from './ui/dom'
import { icon } from './ui/icons'
import { importScreen } from './ui/import'
import { progressScreen } from './ui/progress'
import { puzzleScreen } from './ui/puzzle'
import { enableRipples } from './ui/ripple'
import { settingsScreen } from './ui/settings'

const LABELS = { puzzle: 'Blunders', import: 'Import', progress: 'Progress', settings: 'Settings' }
type Tab = keyof typeof LABELS
const TABS = Object.keys(LABELS) as Tab[]
const START: Tab = 'puzzle'

const root = document.documentElement
root.dataset.platform = platform

const tabIn = (hash: string): Tab | null => TABS.find((t) => `#${t}` === hash) ?? null

/**
 * Tabs don't pile up in the history. On Android, Back goes to the first tab and then leaves the app;
 * on iOS an edge swipe shouldn't step back through tabs at all.
 */
function navigate(to: Tab) {
  const from = tabIn(location.hash)
  if (to === from) return scrollTo({ top: 0, behavior: 'smooth' })
  if (platform === 'android' && from === START) history.pushState({ fromStart: true }, '', `#${to}`)
  else if (platform === 'android' && to === START && history.state?.fromStart) return history.back()
  else history.replaceState(history.state, '', `#${to}`)
  dispatchEvent(new Event('navigated'))
}

/** The status bar takes the colour of the bar below it. */
function syncStatusBar() {
  const name = platform === 'android' && root.hasAttribute('data-scrolled') ? '--bar-scrolled' : '--bg'
  const color = getComputedStyle(root).getPropertyValue(name).trim()
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color))
}

async function start() {
  const due = async () => (await allPuzzles()).filter((p) => !isSolved(p)).length
  if (!tabIn(location.hash)) history.replaceState(null, '', (await due()) ? '#puzzle' : '#import')

  const screens: Record<Tab, HTMLElement> = { puzzle: puzzleScreen(), import: importScreen(), progress: progressScreen(), settings: settingsScreen() }
  const badge = h('span', { class: 'badge', hidden: true })
  const tab = (t: Tab) => h('a', { href: `#${t}` }, h('span', { class: 'tab-icon' }, icon(t), icon(`${t}On`), t === 'puzzle' && badge), h('span', { class: 'tab-label' }, LABELS[t]))
  const links: Record<Tab, HTMLElement> = { puzzle: tab('puzzle'), import: tab('import'), progress: tab('progress'), settings: tab('settings') }
  document.querySelector('#app')!.replaceChildren(
    h('main', {}, ...Object.values(screens)),
    h('div', { id: 'toast', role: 'status' }),
    h('nav', { 'aria-label': 'Main' }, ...Object.values(links)),
  )

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return
    const to = tabIn((event.target as Element).closest('a')?.getAttribute('href') ?? '')
    if (!to) return
    event.preventDefault()
    navigate(to)
  })

  let current: Tab | null = null
  const show = () => {
    const next = tabIn(location.hash) ?? 'import'
    if (next === current) return
    current = next
    for (const t of TABS) {
      screens[t].hidden = t !== next
      if (t === next) links[t].setAttribute('aria-current', 'page')
      else links[t].removeAttribute('aria-current')
    }
    document.title = next === START ? 'Your Blunders' : `${LABELS[next]} · Your Blunders`
    screens[next].dispatchEvent(new Event('shown'))
    scrollTo(0, 0)
  }
  for (const name of ['navigated', 'popstate', 'hashchange']) addEventListener(name, show)
  show()

  const onScroll = () => {
    if (root.toggleAttribute('data-scrolled', scrollY > 4) !== scrolled) {
      scrolled = !scrolled
      syncStatusBar()
    }
    root.toggleAttribute('data-collapsed', scrollY > 44)
  }
  let scrolled = false
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncStatusBar)
  syncStatusBar()
  addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  const updateBadge = async () => {
    const n = await due()
    badge.hidden = !n
    badge.replaceChildren(n > 99 ? '99+' : String(n), h('span', { class: 'sr-only' }, ' to fix'))
    // Shows on the app icon where the system allows it.
    void (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch(() => {})
  }
  on('data', updateBadge)
  on('reset', updateBadge)
  void updateBadge()

  const updateApp = registerSW({
    onOfflineReady: () => toast('Ready to use offline.'),
    onNeedRefresh: () => toast('An update is ready.', { label: 'Reload', run: () => void updateApp(true) }),
  })
}

if (platform === 'android') enableRipples()

start().catch((error: unknown) => {
  console.error(error)
  document.querySelector('#app')!.replaceChildren(
    h('main', {}, h('section', { class: 'screen' }, h('h1', { class: 'large-title' }, 'Couldn’t open your blunders'), h('p', {}, 'This browser is blocking local storage. Leave private browsing or allow site data, then reload.'))),
  )
})
