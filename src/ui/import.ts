import { accountsIn, loadChecked, loadLastUser, saveLastUser, type Account } from '../accounts'
import { allGames } from '../db'
import { on } from '../events'
import { normalizeUsername, SITE_NAME } from '../importer'
import { platform } from '../platform'
import { dayKey, daysUntil } from '../schedule'
import { onSession, resumeAnalysis, session, skipPending, startImport, stop } from '../session'
import type { Site } from '../types'
import { h, label, plural, screen } from './dom'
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
    h('p', { class: 'footer' }, 'Analysis runs on this device. Your username is sent only to the site you pick.'),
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

  const fill = h('span')
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Analysis progress', 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill)
  const setBar = (done: number | null) => {
    bar.classList.toggle('waiting', done === null)
    fill.style.transform = done === null ? '' : `scaleX(${done})`
    if (done === null) bar.removeAttribute('aria-valuenow')
    else bar.setAttribute('aria-valuenow', String(Math.round(done * 100)))
  }
  const step = h('h2', { class: 'headline', 'aria-live': 'polite' })
  const against = h('p', { class: 'detail' })
  const detail = h('p', { class: 'detail' })
  const count = h('p', { class: 'found' })
  const stopButton = h('button', { class: 'button tonal', type: 'button', onclick: () => void stop() }, 'Stop')
  const progress = h('section', { class: 'card', 'aria-label': 'Analysis' }, h('div', {}, step, against), bar, h('div', { class: 'between' }, detail, count), stopButton, h('p', { class: 'detail' }, 'Keep the app open. Finished games are saved as you go.'))

  const notice = h('div', { 'aria-live': 'polite' })
  const resume = h('div')
  const lead = h('p', { class: 'lead' })
  const step123 = (title: string, detail: string) => h('li', {}, h('div', {}, h('p', { class: 'headline' }, title), h('p', { class: 'detail' }, detail)))
  const intro = h('ol', { class: 'card steps' },
    step123('Choose your games', 'One, a few or a whole batch'),
    step123('Stockfish finds your blunders', 'On this device, in a few minutes'),
    step123('Solve them as puzzles', 'Missed ones come back tomorrow'))
  const list = h('div', { class: 'stack' })
  const picker = gamePicker()
  const root = screen('Import', lead, notice, resume, progress, picker.root, list, intro, form)
  const heading = root.querySelector('h1')!
  root.querySelector('.bar')!.append(picker.cancel)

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
    const days = a.checkedAt === null ? null : -daysUntil(dayKey(new Date(a.checkedAt)))
    const status = days === null ? plural(a.games, 'game') : `checked ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`
    return h('section', { class: 'card' },
      h('div', { class: 'account' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, a.username[0]!.toUpperCase()),
        h('div', {}, h('h2', { class: 'headline' }, a.username), h('p', { class: 'detail' }, `${SITE_NAME[a.site]}, ${status}`))),
      h('button', { type: 'button', class: `button ${main ? '' : 'tonal'}`, onclick: () => startImport(a.site, a.username) },
        h('span', {}, 'Check for new games'), h('span', { class: 'sr-only' }, ` from ${a.username} on ${SITE_NAME[a.site]}`)))
  }

  function render() {
    const s = session
    const picking = Boolean(s.list)
    const busy = s.phase !== 'idle' && !picking
    const first = !accounts?.length
    const wasPicking = !picker.root.hidden
    picker.root.hidden = !picking
    picker.update(analyzed)
    heading.textContent = picking ? picker.title() : first && !busy ? 'Learn from your blunders' : 'Import'
    lead.hidden = first && !busy && !picking
    lead.textContent = picking ? picker.lead() : busy || adding ? 'Turn the mistakes in your games into puzzles.' : 'Your saved accounts'
    progress.hidden = !busy
    intro.hidden = busy || picking || !first
    form.hidden = busy || picking || !(first || adding)
    cancel.hidden = first
    list.hidden = busy || picking || first || adding
    // Until the stored games are read, it isn't known which of these to show.
    if (!accounts) heading.textContent = 'Import'
    if (!accounts) lead.hidden = intro.hidden = form.hidden = true
    renderProgress()
    if (picking !== wasPicking && !root.hidden) {
      scrollTo(0, 0)
      heading.focus({ preventScroll: true })
    }

    notice.replaceChildren()
    // The game list shows its own errors, next to the button that caused them.
    if (s.notice && !busy && !picking) {
      notice.append(
        h('div', { class: `card notice ${s.notice.kind}` }, h('div', { class: 'notice-text' }, icon(s.notice.kind === 'error' ? 'alert' : s.notice.kind === 'done' ? 'solved' : 'info'), h('p', {}, s.notice.text)), s.found > 0 && h('a', { class: 'button', href: '#puzzle' }, ...label('next', 'Solve puzzles'))),
      )
    }
    resume.replaceChildren()
    if (pending && !busy && !picking && !adding) {
      resume.append(
        h('div', { class: 'card notice info' }, h('p', {}, `${plural(pending, 'game')} still to analyze. This works offline.`),
          h('button', { class: 'button tonal', type: 'button', onclick: resumeAnalysis }, 'Continue analysis'),
          h('button', { class: 'button plain', type: 'button', onclick: () => void skipPending() }, `Skip ${pending === 1 ? 'it' : 'them'}`)),
      )
    }
    // One main button at a time: after an import that is "Solve puzzles".
    const solveFirst = Boolean(s.notice && s.found)
    list.replaceChildren(
      ...(accounts ?? []).map((a, i) => accountCard(a, i === 0 && !solveFirst)),
      h('button', { type: 'button', class: 'button plain', onclick: () => openForm(true) }, 'Add another account'),
    )
  }

  function renderProgress() {
    const s = session
    stopButton.disabled = s.phase === 'stopping'
    stopButton.textContent = s.phase === 'stopping' ? 'Stopping…' : 'Stop'
    if (s.games) {
      setText(step, `Game ${s.game} of ${s.games}`)
      against.textContent = `vs ${s.opponent}`
      setBar((Math.max(s.game - 1, 0) + (s.moves ? s.move / s.moves : 0)) / s.games)
      detail.textContent = s.moves ? `Move ${s.move} of ${s.moves}` : 'Starting the engine…'
      count.classList.toggle('none', !s.found)
      count.textContent = s.found ? `${plural(s.found, 'blunder')} found` : 'No blunders yet'
    } else {
      setText(step, 'Getting your games…')
      against.textContent = ''
      setBar(null)
      detail.textContent = ''
      count.textContent = ''
    }
  }

  async function load() {
    const games = await allGames()
    analyzed = new Set(games.filter((g) => g.status === 'done').map((g) => g.id))
    pending = games.filter((g) => g.status === 'pending').length
    accounts = accountsIn(games, loadChecked())
    if (session.phase === 'idle') render()
  }

  let wasBusy = false
  onSession(() => {
    const busy = session.phase !== 'idle'
    const ended = wasBusy && !busy
    wasBusy = busy
    if (!ended) return busy || !session.list ? render() : undefined
    // After an error the form stays open, so a mistyped name can be corrected.
    if (session.notice?.kind !== 'error') adding = false
    void load()
  })
  on('data', () => session.phase === 'idle' && void load())
  on('reset', () => {
    session.notice = null
    session.list = null
    adding = false
    input.value = ''
    void load()
  })
  root.addEventListener('shown', () => session.phase === 'idle' && void load())
  heading.tabIndex = -1
  picker.root.hidden = true
  render()
  void load()
  return root
}

/** Avoids repeating the same text to screen readers on every move. */
function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text
}
