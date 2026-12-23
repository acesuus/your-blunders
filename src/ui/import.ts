import { pendingGames } from '../db'
import { on } from '../events'
import { normalizeUsername } from '../importer'
import { onSession, resumeAnalysis, session, startImport, stop } from '../session'
import type { Site } from '../types'
import { h, plural } from './dom'

const REMEMBER = 'your-blunders:last-user'

export function importScreen(): HTMLElement {
  let saved: { site?: Site; name?: string } = {}
  try {
    saved = JSON.parse(localStorage.getItem(REMEMBER) ?? '{}')
  } catch {
    // A damaged value only means the form starts empty.
  }

  const radio = (value: Site, label: string) =>
    h('label', {}, h('input', { type: 'radio', name: 'site', value, checked: (saved.site ?? 'lichess') === value }), h('span', {}, label))
  const input = h('input', {
    id: 'username', name: 'username', type: 'text', value: saved.name, required: true, maxlength: 31, autocomplete: 'username',
    autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-describedby': 'username-error',
  })
  const fieldError = h('p', { id: 'username-error', class: 'field-error', role: 'alert' })
  const form = h(
    'form',
    { novalidate: true, onsubmit: submit },
    h('fieldset', { class: 'segmented' }, h('legend', {}, 'Where do you play?'), h('div', {}, radio('lichess', 'Lichess'), radio('chesscom', 'Chess.com'))),
    h('label', { for: 'username', class: 'label' }, 'Username'),
    input,
    fieldError,
    h('button', { class: 'button' }, 'Find my blunders'),
    h('p', { class: 'hint' }, 'Checks your latest 10 standard games on this device. Your username is sent only to the site you pick.'),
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
    localStorage.setItem(REMEMBER, JSON.stringify({ site, name }))
    input.blur()
    startImport(site, name)
  }

  const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Analysis progress' })
  const step = h('p', { class: 'step', 'aria-live': 'polite' })
  const detail = h('p', { class: 'hint' })
  const count = h('p', { class: 'found' })
  const stopButton = h('button', { class: 'button secondary', type: 'button', onclick: () => void stop() }, 'Stop')
  const progress = h('section', { class: 'panel', 'aria-label': 'Analysis' }, step, bar, detail, count, stopButton)

  const notice = h('div', { 'aria-live': 'polite' })
  const resume = h('div')

  function render() {
    const s = session
    const busy = s.phase !== 'idle'
    form.hidden = busy
    progress.hidden = !busy
    stopButton.disabled = s.phase === 'stopping'
    stopButton.textContent = s.phase === 'stopping' ? 'Stopping…' : 'Stop'
    if (s.games) {
      setText(step, `Game ${s.game} of ${s.games}, against ${s.opponent}`)
      bar.value = (Math.max(s.game - 1, 0) + (s.moves ? s.move / s.moves : 0)) / s.games
      detail.textContent = s.moves ? `Move ${s.move} of ${s.moves}. Keep the app open.` : 'Starting the engine…'
      count.classList.toggle('none', !s.found)
      count.textContent = s.found ? `${plural(s.found, 'blunder')} found so far` : 'No blunders so far'
    } else {
      setText(step, 'Getting your games…')
      bar.removeAttribute('value')
      detail.textContent = ''
      count.textContent = ''
    }
    notice.replaceChildren()
    if (s.notice && !busy) {
      notice.append(
        h('div', { class: `notice ${s.notice.kind}` }, h('p', {}, s.notice.text), s.found > 0 && h('a', { class: 'button', href: '#puzzle' }, 'Solve puzzles')),
      )
    }
    if (busy) resume.replaceChildren()
    else void renderResume()
  }

  async function renderResume() {
    const left = (await pendingGames()).length
    if (session.phase !== 'idle') return
    resume.replaceChildren()
    if (left) {
      resume.append(
        h('div', { class: 'notice info' }, h('p', {}, `${plural(left, 'game')} still to analyze. This works offline.`),
          h('button', { class: 'button secondary', type: 'button', onclick: resumeAnalysis }, 'Continue analysis')),
      )
    }
  }

  onSession(render)
  on('data', () => session.phase === 'idle' && void renderResume())
  on('reset', () => {
    session.notice = null
    render()
  })
  render()
  return h('section', { class: 'screen' }, h('h1', {}, 'Learn from the moves you regret'), notice, resume, form, progress)
}

/** Avoids repeating the same text to screen readers on every move. */
function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text
}
