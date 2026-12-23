import { pendingGames } from '../db'
import { on } from '../events'
import { normalizeUsername } from '../importer'
import { platform } from '../platform'
import { onSession, resumeAnalysis, session, startImport, stop } from '../session'
import type { Site } from '../types'
import { h, label, plural, screen } from './dom'
import { icon } from './icons'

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
    id: 'username', name: 'username', type: 'text', value: saved.name, required: true, maxlength: 31, autocomplete: 'username', enterkeyhint: 'go',
    autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: platform === 'ios' ? 'Required' : null, 'aria-describedby': 'username-error',
  })
  const fieldError = h('p', { id: 'username-error', class: 'field-error', role: 'alert' })
  const form = h(
    'form',
    { novalidate: true, onsubmit: submit },
    h('fieldset', { class: 'segmented' }, h('legend', { class: 'sr-only' }, 'Where do you play?'), h('div', {}, radio('lichess', 'Lichess'), radio('chesscom', 'Chess.com'))),
    h('div', { class: 'field' }, h('label', { for: 'username' }, 'Username'), input),
    fieldError,
    h('button', { class: 'button' }, ...label('search', 'Find my blunders')),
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
    localStorage.setItem(REMEMBER, JSON.stringify({ site, name }))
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

  function render() {
    const s = session
    const busy = s.phase !== 'idle'
    form.hidden = busy
    progress.hidden = !busy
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
    notice.replaceChildren()
    if (s.notice && !busy) {
      notice.append(
        h('div', { class: `card notice ${s.notice.kind}` }, h('div', { class: 'notice-text' }, icon(s.notice.kind === 'error' ? 'alert' : s.notice.kind === 'done' ? 'solved' : 'info'), h('p', {}, s.notice.text)), s.found > 0 && h('a', { class: 'button', href: '#puzzle' }, ...label('next', 'Solve puzzles'))),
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
        h('div', { class: 'card notice info' }, h('p', {}, `${plural(left, 'game')} still to analyze. This works offline.`),
          h('button', { class: 'button tonal', type: 'button', onclick: resumeAnalysis }, 'Continue analysis')),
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
  const lead = h('p', { class: 'lead' }, 'Turn the mistakes in your latest 10 games into puzzles.')
  return screen('Import', lead, notice, resume, progress, form)
}

/** Avoids repeating the same text to screen readers on every move. */
function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text
}
