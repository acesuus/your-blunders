import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess, type Move } from 'chess.js'
import { judge } from '../analysis'
import { playUci } from '../chess'
import { allGames, allPuzzles, savePuzzle } from '../db'
import { emit, on } from '../events'
import { Explainer } from '../explain'
import { SITE_NAME } from '../importer'
import { queue, review } from '../schedule'
import { engine } from '../session'
import type { Puzzle } from '../types'
import { haptic } from '../platform'
import { h, label, openDialog, topBar } from './dom'
import { icon, type IconName } from './icons'

type Phase = 'ask' | 'checking' | 'wrong' | 'solved' | 'revealed' | 'error'

export function puzzleScreen(): HTMLElement {
  let puzzle: Puzzle | null = null
  let phase: Phase = 'ask'
  /** Only the first attempt at a puzzle counts. */
  let attempted = false
  let tried = ''
  let triedUci = ''
  let failure = ''
  let ground: Api | null = null
  let loading = false

  const title = h('h1', { class: 'bar-text', tabindex: '-1' })
  const gameLink = h('a', { class: 'icon-button', target: '_blank', rel: 'noopener noreferrer' }, icon('external'))
  const board = h('div', { class: 'board' })
  const feedback = h('div', { class: 'feedback', role: 'status' })
  const why = h('div', { class: 'why', 'aria-live': 'polite' })
  const actions = h('div', { class: 'actions' })
  const explainer = new Explainer(engine)
  /** Changes with every phase, so a late explanation is dropped. */
  let turn = 0
  const play = h(
    'div',
    { class: 'play' },
    h('div', { class: 'bar inline' }, title, gameLink),
    board, feedback, why, actions,
  )
  const empty = h('div', { class: 'empty' })
  const root = h('section', { class: 'screen puzzle' }, play, empty)

  async function next() {
    if (loading) return
    loading = true
    const all = await allPuzzles()
    loading = false
    puzzle = queue(all)[0] ?? null
    attempted = false
    play.hidden = !puzzle
    empty.hidden = Boolean(puzzle)
    if (!puzzle) return renderEmpty(all)
    if (!root.hidden) scrollTo(0, 0)
    setPhase('ask')
  }

  async function renderEmpty(all: Puzzle[]) {
    if (!all.length) {
      const analyzed = (await allGames()).some((g) => g.status === 'done')
      empty.replaceChildren(
        topBar('Puzzles'),
        h('span', { class: 'hero-icon' }, icon('puzzle')),
        h('h1', { class: 'large-title' }, analyzed ? 'No blunders to solve' : 'No puzzles yet'),
        h('p', { class: 'lead' }, analyzed ? 'Your analyzed games had no big mistakes. Import more games after you play.' : 'Import your games and each blunder becomes a puzzle here.'),
        h('a', { class: 'button', href: '#import' }, ...label('import', 'Import games')),
      )
      return
    }
    empty.replaceChildren(
      topBar('Puzzles'),
      h('span', { class: 'hero-icon' }, icon('allDone')),
      h('h1', { class: 'large-title' }, 'All solved'),
      h('p', { class: 'lead' }, 'Add more games to get new puzzles. You can add as many as you like.'),
      h('a', { class: 'button', href: '#import' }, ...label('import', 'Add more games')),
    )
  }

  function setPhase(to: Phase) {
    phase = to
    const p = puzzle!
    title.replaceChildren(h('span', { class: 'task' }, 'Find a better move'), ' ', h('span', { class: 'played' }, 'You played ', h('strong', {}, `${p.playedSan}??`)))
    gameLink.href = p.url
    gameLink.setAttribute('aria-label', `View this game on ${SITE_NAME[p.site]} (opens a new tab)`)
    feedback.className = `feedback ${to}`
    feedback.replaceChildren(...message(p))
    actions.replaceChildren(...buttons())
    drawBoard(p)
    void explain(p)
  }

  /** Says why, once the engine has worked it out. The verdict above never waits for this. */
  async function explain(p: Puzzle) {
    const mine = ++turn
    why.replaceChildren()
    why.style.minHeight = ''
    play.style.removeProperty('--why')
    if (phase !== 'wrong' && phase !== 'solved' && phase !== 'revealed') return
    why.append(h('p', { class: 'detail' }, 'Working out why…'))
    // Room for the usual two or four lines, so the board changes size once and not again when the text arrives.
    const lines = phase === 'wrong' ? 2 : 4
    makeRoom(lines)
    const reasons = await explainer.explain(p, phase === 'revealed' ? null : triedUci, phase === 'solved').catch(() => [])
    if (mine !== turn) return
    why.replaceChildren(...reasons.map((r) => h('p', {}, h('strong', {}, r.move), ` ${r.text}`)))
    makeRoom(lines)
  }

  /** On a short screen the board gives up some of its size to the explanation. */
  function makeRoom(lines: number) {
    why.style.minHeight = ''
    const line = parseFloat(getComputedStyle(why).lineHeight) || 21
    const height = Math.max(why.offsetHeight, lines * line + 18)
    why.style.minHeight = `${height}px`
    play.style.setProperty('--why', `${height}px`)
  }

  /** One row under the board: a mark and what happened. */
  function message(p: Puzzle): Node[] {
    const side = p.color === 'w' ? 'White' : 'Black'
    const row = (mark: Node, headline: string, detail?: Node | string) => [
      mark,
      h('div', { class: 'result' }, h('p', { class: 'headline' }, headline), typeof detail === 'string' ? h('p', { class: 'detail' }, detail) : detail),
    ]
    const badge = (name: IconName) => h('span', { class: 'mark' }, icon(name))
    const king = document.createElement('piece')
    king.className = `king ${side.toLowerCase()}`
    const date = new Date(p.playedAt)
    const thisYear = date.getFullYear() === new Date().getFullYear()
    const game = h('p', { class: 'detail game' }, h('span', {}, `vs ${p.opponent}`), h('span', {}, `, ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: thisYear ? undefined : 'numeric' })}`))
    const turn = h('span', { class: 'turn cg-wrap', 'aria-hidden': 'true' }, king)
    switch (phase) {
      case 'ask': return [...row(turn, `${side} to move`, game), h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Type a move', onclick: () => void typeMove() }, icon('keyboard'))]
      case 'checking': return row(turn, `Checking ${tried}…`, 'Asking the engine')
      case 'wrong': return row(badge('cross'), tried === p.playedSan ? `${tried} is the move you played` : `${tried} gives too much away`)
      case 'solved': return row(badge('check'), tried === p.bestSan ? `${tried} is the best move` : `${tried} works`, tried === p.bestSan ? undefined : `${p.bestSan} is even better`)
      case 'revealed': return row(badge('hint'), `${p.bestSan} was the move`)
      case 'error': return row(badge('alert'), `Couldn’t check ${tried}`, `${failure} This attempt doesn’t count.`)
    }
  }

  function buttons(): Node[] {
    const button = (name: IconName, text: string, onclick: () => void, kind = '') => h('button', { type: 'button', class: `button ${kind}`, onclick }, ...label(name, text))
    const answer = button('hint', 'Show answer', () => void reveal(), 'tonal')
    switch (phase) {
      case 'ask': return [answer]
      case 'checking': return [h('button', { type: 'button', class: 'button tonal', disabled: true }, ...label('hint', 'Show answer'))]
      case 'wrong':
      case 'error': return [button('retry', 'Try again', () => setPhase('ask')), answer]
      default: return [button('next', 'Next puzzle', () => void next().then(() => (puzzle ? title.focus({ preventScroll: true }) : undefined)))]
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
    // The header can change height and move the board, so drop the cached position.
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

  function legalMove(fen: string, text: string): Move | null {
    const move = playUci(new Chess(fen), text.toLowerCase())
    if (move) return move
    try {
      return new Chess(fen).move(text)
    } catch {
      return null
    }
  }

  /** A way to answer without the board, for keyboards and screen readers. */
  async function typeMove() {
    const p = puzzle!
    const input = h('input', { id: 'typed-move', type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', autofocus: true, 'aria-describedby': 'typed-error' })
    const error = h('p', { id: 'typed-error', class: 'field-error', role: 'alert' })
    input.addEventListener('input', () => (error.textContent = ''))
    const answer = openDialog('alert', 'Type a move', 'For example Nf3 or g1f3.', [
      h('button', { type: 'button', class: 'text-button', onclick: (e: Event) => (e.target as Element).closest('dialog')!.close('') }, 'Cancel'),
      h('button', { value: 'play', class: 'text-button strong' }, 'Play move'),
    ], [h('div', { class: 'field' }, h('label', { for: 'typed-move' }, 'Move'), input), error])
    input.form!.addEventListener('submit', (event) => {
      if (legalMove(p.fen, input.value.trim())) return
      event.preventDefault()
      error.textContent = input.value.trim() ? `“${input.value.trim()}” isn’t a legal move here.` : 'Enter a move first.'
      input.focus()
    })
    if ((await answer) !== 'play' || puzzle !== p || phase !== 'ask') return
    await attempt(legalMove(p.fen, input.value.trim())!)
    actions.querySelector('button')?.focus()
  }

  async function attempt(move: Move) {
    const p = puzzle!
    tried = move.san
    triedUci = move.lan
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

  on('data', async () => {
    // A restored backup or another tab may have solved the puzzle on screen.
    const open = puzzle
    if (open && (phase !== 'ask' || queue(await allPuzzles()).some((p) => p.id === open.id))) return
    if (puzzle === open) void next()
  })
  on('reset', () => {
    puzzle = null
    void next()
  })
  root.addEventListener('shown', () => {
    if (puzzle) drawBoard(puzzle)
    else void next()
    // The board may have been resized while hidden.
    ground?.redrawAll()
  })
  void next()
  return root
}
