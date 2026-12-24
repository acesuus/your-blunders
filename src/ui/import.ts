import { accountsIn, forgetAccount, keyOf, loadChecked, loadLastUser, loadProfiles, saveLastUser, saveProfile, type Account } from '../accounts'
import { allGames, allPuzzles, deleteAccount } from '../db'
import { emit, on } from '../events'
import { speedOf } from '../filter'
import { normalizeUsername, SITE_NAME } from '../importer'
import { isInstalled, platform } from '../platform'
import { fetchProfile } from '../profile'
import { ago } from '../schedule'
import { onSession, resumeAnalysis, session, skipPending, startImport, stop } from '../session'
import type { Site } from '../types'
import { analyzingView } from './analyzing'
import { confirmDanger, h, label, plural, screen, toast } from './dom'
import { icon } from './icons'
import { gamePicker } from './picker'

export function importScreen(): HTMLElement {
  const saved = loadLastUser()
  /** Null until the stored games have been read. */
  let accounts: Account[] | null = null
  let pending = 0
  let analyzed: ReadonlySet<string> = new Set()
  /** The form is open to add one more account. */
  let adding = false

  const radio = (value: Site, label: string) =>
    h('label', {}, h('input', { type: 'radio', name: 'site', value, checked: (saved.site ?? 'lichess') === value }), h('span', {}, label))
  const input = h('input', {
    id: 'username', name: 'username', type: 'text', value: saved.name, required: true, maxlength: 31, autocomplete: 'username', enterkeyhint: 'go',
    autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: platform === 'ios' ? 'Required' : null, 'aria-describedby': 'username-error',
  })
  const fieldError = h('p', { id: 'username-error', class: 'field-error', role: 'alert' })
  const cancel = h('button', { type: 'button', class: 'button plain', onclick: () => openForm(false) }, 'Cancel')
  const form = h(
    'form',
    { novalidate: true, onsubmit: submit },
    h('fieldset', { class: 'segmented' }, h('legend', { class: 'sr-only' }, 'Where do you play?'), h('div', {}, radio('lichess', 'Lichess'), radio('chesscom', 'Chess.com'))),
    h('div', { class: 'field' }, h('label', { for: 'username' }, 'Username'), input),
    fieldError,
    h('button', { class: 'button' }, ...label('search', 'Find my blunders')),
    cancel,
  )

  input.addEventListener('input', () => setFieldError(''))
  function setFieldError(text: string) {
    fieldError.textContent = text
    input.setAttribute('aria-invalid', String(Boolean(text)))
  }

  function submit(event: Event) {
    event.preventDefault()
    const site = new FormData(form).get('site') as Site
    let name: string
    try {
      name = normalizeUsername(input.value)
    } catch (error) {
      setFieldError((error as Error).message)
      input.focus()
      return
    }
    saveLastUser(site, name)
    input.blur()
    startImport(site, name)
  }

  // While the games are being fetched there is nothing to show yet, only that it's working.
  const stopFetch = h('button', { class: 'button tonal', type: 'button', onclick: () => void stop() }, 'Stop')
  const fetchTitle = h('h2', { class: 'headline', role: 'status' })
  const fetching = h('section', { class: 'card', 'aria-label': 'Import' },
    fetchTitle,
    h('div', { class: 'progress waiting', 'aria-hidden': 'true' }, h('span')),
    stopFetch)
  const analyzing = analyzingView()

  const notice = h('div', { 'aria-live': 'polite' })
  const resume = h('div')
  const lead = h('p', { class: 'lead' })
  const step123 = (title: string) => h('li', {}, h('p', { class: 'headline' }, title))
  const intro = h('ol', { class: 'card steps' },
    step123('Choose your games'),
    step123('Stockfish finds your blunders'),
    step123('You find better moves'))
  const list = h('div', { class: 'stack' })
  /** Safari deletes a site's data after 7 days of use without a visit. Apps on the Home Screen are kept, but start with their own empty storage. */
  const atRisk = platform === 'ios' && !isInstalled()
  const warning = h('div')
  const picker = gamePicker()
  const root = screen('Import', lead, notice, resume, fetching, analyzing.root, picker.root, list, intro, form, warning)
  root.classList.add('import')
  const heading = root.querySelector('h1')!
  const topBar = root.querySelector<HTMLElement>('.bar')!
  topBar.append(picker.cancel)

  function openForm(open: boolean) {
    adding = open
    input.value = ''
    setFieldError('')
    session.notice = null
    render()
    if (open) input.focus()
    else list.querySelector<HTMLElement>('.plain')?.focus()
  }

  function accountCard(a: Account, main: boolean) {
    const count = (n: number, words: string) => h('span', { class: 'ended' }, h('strong', {}, String(n)), ' ', h('span', {}, words))
    const profile = loadProfiles()[keyOf(a.site, a.username)]
    const avatar = h('span', { class: 'avatar', 'aria-hidden': 'true' }, a.username[0]!.toUpperCase())
    // The letter stays when the picture can't load, for example offline.
    if (profile?.picture) {
      const picture = h('img', { src: profile.picture, alt: '', referrerpolicy: 'no-referrer', onload: () => avatar.replaceChildren(picture) })
    }
    const ratings = Object.entries(profile?.ratings ?? {}).flatMap(([speed, rating]) => {
      const kind = speedOf(speed)
      return kind ? [h('li', { class: `speed ${kind}` }, icon(kind), h('strong', {}, String(rating)), h('span', {}, speed === 'correspondence' ? 'daily' : speed))] : []
    })
    return h('section', { class: 'card' },
      h('div', { class: 'account' },
        avatar,
        h('div', {}, h('h2', { class: 'headline' }, profile?.title && h('span', { class: 'player-title' }, `${profile.title} `), a.username), h('p', { class: 'game' }, h('span', { class: 'opponent' }, SITE_NAME[a.site]), a.checkedAt !== null && h('span', { class: 'checked' }, `Checked ${ago(a.checkedAt)}`))),
        h('button', { type: 'button', class: 'icon-button', 'aria-label': `Remove ${a.username} on ${SITE_NAME[a.site]}`, onclick: () => void remove(a) }, icon('trash'))),
      ratings.length > 0 && h('ul', { class: 'ratings', 'aria-label': 'Ratings' }, ...ratings),
      h('p', { class: 'counts' }, ...(!a.games ? ['No games analyzed yet'] : [
        a.unsolved > 0 ? count(a.unsolved, `${a.unsolved === 1 ? 'blunder' : 'blunders'} to fix`) : a.puzzles > 0 && h('span', { class: 'ended win' }, h('strong', {}, 'All fixed')),
        count(a.games, a.games === 1 ? 'game' : 'games')])),
      h('button', { type: 'button', class: `button ${main ? '' : 'tonal'}`, onclick: () => startImport(a.site, a.username) },
        h('span', {}, 'Browse games'), h('span', { class: 'sr-only' }, ` of ${a.username} on ${SITE_NAME[a.site]}`)))
  }

  async function remove(a: Account) {
    const site = SITE_NAME[a.site]
    const data = a.games ? `This deletes its ${plural(a.games, 'game')} and ${plural(a.puzzles, 'blunder')} from this device, with your progress on them. You can’t undo it.` : 'It has no saved games or blunders.'
    if (!(await confirmDanger(`Remove ${a.username}?`, `${data} Your account on ${site} isn’t affected.`, 'Remove', 'Cancel'))) return
    try {
      await deleteAccount(a.site, a.username)
    } catch (error) {
      return toast(`Couldn’t remove ${a.username}. ${(error as Error).message}`)
    }
    forgetAccount(a.site, a.username)
    session.notice = null
    input.value = ''
    emit('data')
    await load()
    keepFocus()
    toast(`${a.username} removed.`)
  }

  /** Focus falls off the page when the button that had it goes away. A screen reader would start over from the top. */
  function keepFocus() {
    if (!root.hidden && !(document.activeElement as HTMLElement | null)?.offsetParent) heading.focus({ preventScroll: true })
  }

  function render() {
    const s = session
    const picking = Boolean(s.list)
    const busy = s.phase !== 'idle' && !picking
    const first = !accounts?.length
    const wasPicking = !picker.root.hidden
    picker.root.hidden = !picking
    picker.update(analyzed)
    heading.textContent = picking ? picker.title : adding && !busy ? 'Add an account' : first && !busy ? 'Learn from your blunders' : 'Import'
    lead.hidden = !picking
    lead.textContent = picker.lead()
    const replaying = busy && Boolean(s.current)
    const wasReplaying = !analyzing.root.hidden
    analyzing.root.hidden = !replaying
    topBar.hidden = heading.hidden = replaying
    fetching.hidden = !busy || replaying
    stopFetch.disabled = s.phase === 'stopping'
    const asked = s.account && `Getting ${s.account.username}’s games…`
    if (asked && fetchTitle.textContent !== asked) fetchTitle.textContent = asked
    analyzing.update()
    if (replaying !== wasReplaying && !root.hidden) {
      scrollTo(0, 0)
      ;(replaying ? analyzing.title : heading).focus({ preventScroll: true })
    }
    intro.hidden = busy || picking || !first
    form.hidden = busy || picking || !(first || adding)
    cancel.hidden = first
    list.hidden = busy || picking || first || adding
    warning.hidden = !atRisk || busy || picking || adding
    if (!warning.hidden) warning.replaceChildren(h('section', { class: 'card notice info' }, h('div', {},
      h('h2', { class: 'headline' }, first ? 'Add to Home Screen first' : 'Keep your progress safe'),
      h('p', { class: 'detail' }, first
        ? 'Tap Share, then Add to Home Screen. In a browser tab, your progress can be deleted after a week without a visit.'
        : 'In a browser tab, it can be deleted after a week without a visit. Tap Share, then Add to Home Screen, and import your games again there.'))))
    // Until the stored games are read, it isn't known which of these to show.
    if (!accounts) heading.textContent = 'Import'
    if (!accounts) intro.hidden = warning.hidden = form.hidden = true
    if (picking !== wasPicking && !root.hidden) {
      scrollTo(0, 0)
      heading.focus({ preventScroll: true })
    }

    // A name that doesn't work is explained at the field, the rest above.
    const atField = Boolean(s.notice?.field) && !form.hidden
    notice.replaceChildren()
    // The game list shows its own errors, next to the button that caused them.
    if (s.notice && !busy && !picking && !atField) {
      notice.append(
        h('div', { class: `card notice ${s.notice.kind}` }, h('div', { class: 'notice-text' }, icon(s.notice.kind === 'error' ? 'alert' : s.notice.kind === 'info' ? 'info' : s.found ? 'puzzleOn' : 'crown'), s.notice.kind === 'done' ? h('p', { class: 'headline' }, s.found ? plural(s.found, 'new blunder') : 'No blunders found') : h('p', {}, s.notice.text)), s.found > 0 && h('a', { class: 'button', href: '#puzzle' }, ...label('next', 'Fix blunders'))),
      )
    }
    resume.replaceChildren()
    if (pending && !busy && !picking && !adding) {
      resume.append(
        h('div', { class: 'card notice info' }, h('p', { class: 'headline' }, `${plural(pending, 'game')} still to analyze`),
          h('button', { class: 'button tonal', type: 'button', onclick: resumeAnalysis }, 'Continue analysis'),
          h('button', { class: 'button plain', type: 'button', onclick: () => void skipPending() }, `Skip ${pending === 1 ? 'it' : 'them'}`)),
      )
    }
    // One main button at a time: after an import that is "Fix blunders".
    const solveFirst = Boolean(s.notice && s.found)
    list.replaceChildren(
      ...(accounts ?? []).map((a, i) => accountCard(a, i === 0 && !solveFirst)),
      h('button', { type: 'button', class: 'button plain', onclick: () => openForm(true) }, 'Add another account'),
    )
  }

  async function load() {
    const [games, puzzles] = await Promise.all([allGames(), allPuzzles()])
    analyzed = new Set(games.filter((g) => g.status === 'done').map((g) => g.id))
    pending = games.filter((g) => g.status === 'pending').length
    const profiles = loadProfiles()
    accounts = accountsIn(games, loadChecked(), puzzles).map((a) => ({ ...a, username: profiles[keyOf(a.site, a.username)]?.name ?? a.username }))
    if (session.phase === 'idle') render()
    void updateProfiles()
  }

  /** Gets a profile the first time and after each check for new games. It's an extra, so a failure stays quiet until the next check or visit. */
  const asked = new Set<string>()
  let updating = false
  async function updateProfiles() {
    if (updating || !navigator.onLine) return
    updating = true
    for (const a of accounts ?? []) {
      const key = keyOf(a.site, a.username)
      const visit = `${key} ${a.checkedAt}`
      const known = loadProfiles()[key]
      if (asked.has(visit) || (known && known.at >= (a.checkedAt ?? 0))) continue
      asked.add(visit)
      const profile = await fetchProfile(a.site, a.username).catch(() => null)
      // The account may have been removed in the meantime.
      const account = accounts?.find((other) => keyOf(other.site, other.username) === key)
      if (!profile || !account || profile.name.toLowerCase() !== account.username.toLowerCase()) continue
      saveProfile(a.site, a.username, profile)
      account.username = profile.name
      if (session.phase === 'idle' && !session.list) render()
    }
    updating = false
  }

  let wasBusy = false
  onSession(() => {
    const busy = session.phase !== 'idle'
    const ended = wasBusy && !busy
    const began = busy && !wasBusy
    wasBusy = busy
    // Moves arrive several times a second, and only the replay changes with them.
    if (busy && session.current && !analyzing.root.hidden) return analyzing.update()
    if (!ended) {
      if (busy || !session.list) render()
      if (began && !session.list) keepFocus()
      return
    }
    // They may be solving puzzles by now.
    if (root.hidden && session.notice) toast(session.notice.text)
    // After an error the form stays open, so a mistyped name can be corrected.
    if (session.notice?.kind !== 'error') adding = false
    void load().then(() => {
      if (session.phase !== 'idle' || session.list) return
      if (session.notice?.field && !form.hidden) {
        setFieldError(session.notice.text)
        if (!root.hidden) input.focus()
      } else keepFocus()
    })
  })
  on('data', () => session.phase === 'idle' && void load())
  on('reset', () => {
    session.notice = null
    session.list = null
    adding = false
    input.value = ''
    void load()
  })
  root.addEventListener('shown', () => (session.phase === 'idle' ? void load() : analyzing.refresh()))
  heading.tabIndex = -1
  picker.root.hidden = analyzing.root.hidden = true
  render()
  void load()
  return root
}
