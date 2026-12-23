import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess, type Move } from 'chess.js'
import { judge } from '../analysis'
import { playUci } from '../chess'
import { allGames, allPuzzles, savePuzzle } from '../db'
import { emit, on } from '../events'
import { SITE_NAME } from '../importer'
import { daysUntil, isDue, review } from '../schedule'
import { engine } from '../session'
import type { Puzzle } from '../types'
import { haptic } from '../platform'
import { h, icon, openDialog, plural, topBar } from './dom'

type Phase = 'ask' | 'checking' | 'wrong' | 'solved' | 'revealed' | 'error'

export function puzzleScreen(): HTMLElement {
  let puzzle: Puzzle | null = null
  let phase: Phase = 'ask'
  /** Only the first attempt at a puzzle may change its schedule. */
  let attempted = false
  let tried = ''
  let failure = ''
  let ground: Api | null = null
  let loading = false

  const title = h('h1', { tabindex: '-1' })
  const opponent = h('span', { class: 'bar-title' })
  const played = h('span', { class: 'bar-subtitle' })
  const gameLink = h('a', { class: 'icon-button', target: '_blank', rel: 'noopener noreferrer' }, icon('external'))
  const board = h('div', { class: 'board' })
  const feedback = h('div', { class: 'feedback', role: 'status' })
  const actions = h('div', { class: 'actions' })
  const typed = h('input', { id: 'typed-move', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'go' })
  const typedError = h('p', { class: 'field-error', role: 'alert' })
  const typeForm = h(
    'details',
    { class: 'type-move' },
    h('summary', {}, 'Type a move instead'),
    h('form', { onsubmit: submitTyped }, h('div', { class: 'field' }, h('label', { for: 'typed-move' }, 'Move'), typed), typedError, h('p', { class: 'footer' }, 'For example Nf3 or g1f3.'), h('button', { class: 'button tonal' }, 'Play move')),
  )
  const play = h(
    'div',
    { class: 'play' },
    h('div', { class: 'bar inline' }, h('div', { class: 'bar-text' }, opponent, played), gameLink),
    title, board, feedback, actions, typeForm,
  )
  const empty = h('div', { class: 'empty' })
  const root = h('section', { class: 'screen puzzle' }, play, empty)

  async function next() {
    if (loading) return
    loading = true
    const all = await allPuzzles()
    loading = false
    const due = all.filter((p) => isDue(p)).sort((a, b) => a.due.localeCompare(b.due) || b.playedAt - a.playedAt || a.id.localeCompare(b.id))
    puzzle = due[0] ?? null
    attempted = false
    play.hidden = !puzzle
    empty.hidden = Boolean(puzzle)
    if (!puzzle) return renderEmpty(all)
    typed.value = ''
    typedError.textContent = ''
    typeForm.open = false
    if (!root.hidden) scrollTo(0, 0)
    setPhase('ask')
  }

  async function renderEmpty(all: Puzzle[]) {
    if (!all.length) {
      const analyzed = (await allGames()).some((g) => g.status === 'done')
      empty.replaceChildren(
        topBar('Puzzles'),
        h('h1', { class: 'large-title' }, analyzed ? 'No blunders to solve' : 'No puzzles yet'),
        h('p', {}, analyzed ? 'Your analyzed games had no big mistakes. Import more games after you play.' : 'Import your games and each blunder becomes a puzzle here.'),
        h('a', { class: 'button', href: '#import' }, 'Import games'),
      )
      return
    }
    const day = all.map((p) => p.due).sort()[0]!
    const left = daysUntil(day)
    empty.replaceChildren(
      topBar('Puzzles'),
      h('h1', { class: 'large-title' }, 'All done for today'),
      h('p', {}, `${plural(all.filter((p) => p.due === day).length, 'puzzle')} will be ready ${left === 1 ? 'tomorrow' : `in ${left} days`}.`),
      h('a', { class: 'button', href: '#import' }, 'Import more games'),
    )
  }

  function setPhase(to: Phase) {
    phase = to
    const p = puzzle!
    title.replaceChildren('You played ', h('strong', {}, `${p.playedSan}??`), ' here. Find a better move.')
    const date = new Date(p.playedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    opponent.textContent = `vs ${p.opponent}`
    played.textContent = date
    gameLink.href = p.url
    gameLink.setAttribute('aria-label', `View this game on ${SITE_NAME[p.site]} (opens a new tab)`)
    feedback.className = `feedback ${to}`
    const mark = to === 'solved' ? 'check' : to === 'wrong' || to === 'error' ? 'cross' : null
    feedback.replaceChildren(...(mark ? [icon(mark)] : []), h('p', {}, ...message(p)))
    actions.replaceChildren(...buttons())
    typeForm.hidden = to !== 'ask'
    drawBoard(p)
  }

  function message(p: Puzzle): (Node | string)[] {
    const later = () => h('span', {}, `Back ${daysUntil(p.due) === 1 ? 'tomorrow' : `in ${daysUntil(p.due)} days`}.`)
    switch (phase) {
      case 'ask': return [`${p.color === 'w' ? 'White' : 'Black'} to move. Tap or drag a piece.`]
      case 'checking': return [`Checking ${tried}…`]
      case 'wrong': return [h('strong', {}, tried === p.playedSan ? `${tried} is the move you played.` : `${tried} gives too much away.`), later()]
      case 'solved': return [h('strong', {}, tried === p.bestSan ? `${tried} is the best move.` : `${tried} works. ${p.bestSan} is even better.`), later()]
      case 'revealed': return [h('strong', {}, `${p.bestSan} was the move.`), later()]
      case 'error': return [h('strong', {}, `Couldn’t check ${tried}.`), h('span', {}, `${failure} This attempt doesn’t count.`)]
    }
  }

  function buttons(): Node[] {
    const button = (label: string, onclick: () => void, kind = '') => h('button', { type: 'button', class: `button ${kind}`, onclick }, label)
    const answer = button('Show answer', () => void reveal(), 'tonal')
    switch (phase) {
      case 'ask': return [answer]
      case 'checking': return [h('button', { type: 'button', class: 'button tonal', disabled: true }, 'Show answer')]
      case 'wrong':
      case 'error': return [button('Try again', () => setPhase('ask')), answer]
      default: return [button('Next puzzle', () => void next().then(() => (puzzle ? title.focus({ preventScroll: true }) : undefined)))]
    }
  }

  function drawBoard(p: Puzzle) {
    // A hidden board has no size, so arrows can't be placed. The "shown" event draws it.
    if (root.hidden) return
    const chess = new Chess(p.fen)
    const dests: Dests = new Map()
    for (const m of chess.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to])
    const last = p.history.at(-1)
    const shown = phase === 'ask' ? null : phase === 'revealed' ? p.bestSan : tried
    let lastMove = last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined
    if (shown) {
      const m = chess.move(shown)
      lastMove = [m.from, m.to]
    }
    const side = p.color === 'w' ? 'white' : 'black'
    const config = {
      fen: chess.fen(),
      orientation: side,
      turnColor: chess.turn() === 'w' ? 'white' : 'black',
      check: chess.isCheck(),
      lastMove,
      selected: undefined,
      animation: { enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 180 },
      movable: { free: false, color: phase === 'ask' ? side : undefined, dests: phase === 'ask' ? dests : new Map(), rookCastle: false, events: { after: onBoardMove } },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      drawable: {
        enabled: false,
        visible: true,
        autoShapes: phase === 'ask' ? [{ orig: p.playedUci.slice(0, 2) as Key, dest: p.playedUci.slice(2, 4) as Key, brush: 'red' }] : [],
      },
    } as const
    if (!ground) ground = Chessground(board, config)
    else ground.set(config)
    if (phase !== 'ask') ground.stop()
    // The prompt above can wrap to one line or two and move the board, so drop the cached position.
    ground.state.dom.bounds.clear()
  }

  async function onBoardMove(from: Key, to: Key) {
    const p = puzzle!
    const options = new Chess(p.fen).moves({ verbose: true }).filter((m) => m.from === from && m.to === to)
    let move = options[0]
    if (options.length > 1) {
      const side = p.color === 'w' ? 'white' : 'black'
      const piece = await openDialog('sheet', 'Promote to', '', [
        ...(['queen', 'rook', 'bishop', 'knight'] as const).map((role) => {
          const art = document.createElement('piece')
          art.className = `${role} ${side}`
          return h('button', { value: role === 'knight' ? 'n' : role[0], class: 'piece-choice' }, h('span', { class: 'cg-wrap', 'aria-hidden': 'true' }, art), `${role[0]!.toUpperCase()}${role.slice(1)}`)
        }),
        h('button', { value: '', class: 'text-button' }, 'Cancel'),
      ])
      if (puzzle !== p) return
      move = options.find((m) => m.promotion === piece)
    }
    if (move) await attempt(move)
    else setPhase('ask')
  }

  function submitTyped(event: Event) {
    event.preventDefault()
    if (!puzzle || phase !== 'ask') return
    const text = typed.value.trim()
    let move: Move | null = playUci(new Chess(puzzle.fen), text.toLowerCase())
    if (!move) {
      try {
        move = new Chess(puzzle.fen).move(text)
      } catch {
        typedError.textContent = `“${text}” isn’t a legal move here. Try a move like Nf3 or g1f3.`
        return
      }
    }
    typed.value = ''
    typedError.textContent = ''
    void attempt(move).then(() => actions.querySelector('button')?.focus())
  }

  async function attempt(move: Move) {
    const p = puzzle!
    tried = move.san
    setPhase('checking')
    let correct: boolean
    try {
      correct = (await judge(p, move.lan, engine)) === 'correct'
    } catch (error) {
      if (puzzle !== p) return
      failure = (error as Error).message
      return setPhase('error')
    }
    if (puzzle !== p) return
    await record(correct)
    haptic(correct ? 'success' : 'error')
    setPhase(correct ? 'solved' : 'wrong')
  }

  async function reveal() {
    await record(false)
    setPhase('revealed')
  }

  async function record(correct: boolean) {
    let p = puzzle!
    if (!attempted) p = review(p, correct)
    if (correct) p = { ...p, solved: true }
    attempted = true
    if (p === puzzle) return
    puzzle = p
    await savePuzzle(p)
    emit('data')
  }

  const refreshIfIdle = () => {
    if (!puzzle) void next()
  }
  on('data', refreshIfIdle)
  on('reset', () => {
    puzzle = null
    void next()
  })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refreshIfIdle())
  root.addEventListener('shown', () => {
    if (puzzle) drawBoard(puzzle)
    else void next()
    // The board may have been resized while hidden.
    ground?.redrawAll()
  })
  void next()
  return root
}
