import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key } from '@lichess-org/chessground/types'
import { Chess, type Move } from 'chess.js'
import { accountsIn, loadChecked } from '../accounts'
import { judge } from '../analysis'
import { positionAfter } from '../chess'
import { allGames, allPuzzles, savePuzzle, getGame } from '../db'
import { emit, on } from '../events'
import { Explainer, type Reason } from '../explain'
import { SITE_NAME } from '../importer'
import { practiceGames, setPracticeGames } from '../practice'
import { isSolved, queue, review } from '../schedule'
import { engine, session, startImport } from '../session'
import type { GameRecord, Puzzle } from '../types'
import { haptic } from '../platform'
import { chooseGames } from './chooser'
import { dayOf, speedTag } from './picker'
import { h, label, topBar } from './dom'
import { explorer } from './explore'
import { icon, type IconName } from './icons'
import { miniBoard } from './miniboard'
import { boardMove, destsOf, positionText, sideName, stepper, typedMove } from './moves'

/** Time to take in each move when a line is played out. */
const STEP_MS = 900

/** Scholar's mate, a blunder most players have made. It stands in until there are some of their own. */
const FAMOUS = new Chess('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4')
const crown = () => h('span', { class: 'end-badge win' }, icon('crown'))

type Phase = 'ask' | 'checking' | 'wrong' | 'solved' | 'revealed' | 'error'

export function puzzleScreen(): HTMLElement {
  let puzzle: Puzzle | null = null
  /** The game it comes from. */
  let source: GameRecord | undefined
  let phase: Phase = 'ask'
  /** Only the first attempt at a puzzle counts. */
  let attempted = false
  let tried = ''
  let triedUci = ''
  let failure = ''
  let ground: Api | null = null
  let loading = false
  /** Unsolved puzzles waiting after this one. */
  let waiting = 0

  const title = h('h1', { class: 'bar-text', tabindex: '-1' })
  const gameLink = h('a', { class: 'icon-button', target: '_blank', rel: 'noopener noreferrer' }, icon('external'))
  const gamesButton = h('button', { type: 'button', class: 'icon-button games-button', onclick: () => void choose() })
  const board = h('div', { class: 'board' })
  const position = h('p', { class: 'sr-only' })
  /** Step controls for the line being shown. Under the board, so they stay in view on a small phone. */
  const player = h('div', { class: 'player', role: 'group', 'aria-label': 'Moves' })
  const feedback = h('div', { class: 'feedback', role: 'status' })
  const why = h('div', { class: 'why', 'aria-live': 'polite' })
  const actions = h('div', { class: 'actions' })
  const explainer = new Explainer(engine)
  /** Changes with every phase, so a late explanation is dropped. */
  let turn = 0
  let replay = 0
  const play = h(
    'div',
    { class: 'play' },
    h('div', { class: 'bar inline' }, title, gamesButton, gameLink),
    board, position, player, feedback, why, actions,
  )
  const empty = h('div', { class: 'empty' })
  const explore = explorer(() => {
    play.hidden = !puzzle
    if (root.hidden || !puzzle) return
    drawBoard(puzzle)
    player.replaceChildren()
    title.focus({ preventScroll: true })
  })
  const root = h('section', { class: 'screen puzzle' }, play, empty, explore.root)

  async function next() {
    if (loading) return
    loading = true
    const all = await allPuzzles()
    // The chosen games may all be gone, with their account.
    if (practiceGames() && !all.some((p) => practiceGames()!.has(p.gameId))) setPracticeGames(null)
    const chosen = practiceGames()
    const line = queue(all, chosen)
    const first = line[0] ?? null
    source = first ? await getGame(first.gameId) : undefined
    puzzle = first
    loading = false
    waiting = line.length - 1
    gamesButton.replaceChildren(icon('games'), ...(chosen ? [h('span', { class: 'chosen', 'aria-hidden': 'true' }, String(chosen.size))] : []))
    gamesButton.setAttribute('aria-label', `Choose games, ${chosen ? `${chosen.size} chosen` : 'all included'}`)
    attempted = false
    play.hidden = !puzzle
    empty.hidden = Boolean(puzzle)
    if (!puzzle) return renderEmpty(all)
    if (!root.hidden) scrollTo(0, 0)
    setPhase('ask')
  }

  async function renderEmpty(all: Puzzle[]) {
    const games = await allGames()
    if (puzzle) return
    if (session.current) {
      empty.replaceChildren(
        topBar('Blunders'),
        miniBoard(positionAfter(session.current.moves), session.current.moves.at(-1), session.current.color),
        h('h1', { class: 'large-title' }, 'Finding your blunders'),
        h('a', { class: 'button', href: '#import' }, 'See progress'),
      )
      return
    }
    // The account checked last, so new games are one tap away.
    const account = accountsIn(games, loadChecked())[0]
    const more = (text: string) => account
      ? h('a', { class: 'button', href: '#import', onclick: () => session.list || startImport(account.site, account.username) }, ...label('import', 'Check for new games'))
      : h('a', { class: 'button', href: '#import' }, ...label('import', text))
    if (!all.length) {
      const clean = games.filter((g) => g.status === 'done').sort((a, b) => b.playedAt - a.playedAt)[0]
      empty.replaceChildren(
        topBar('Blunders'),
        clean ? miniBoard(positionAfter(clean.moves), clean.moves.at(-1), clean.color, crown()) : miniBoard(FAMOUS, 'h5f7', 'b', h('span', { class: 'end-badge loss' }, '#'), 'b'),
        h('h1', { class: 'large-title' }, clean ? 'No blunders found' : 'Find the move you missed'),
        more('Import games'),
      )
      return
    }
    const last = all.at(-1)!
    const fixed = miniBoard(new Chess(last.fen), last.history.at(-1), last.color, crown())
    if (queue(all).length) {
      empty.replaceChildren(
        topBar('Blunders'),
        fixed,
        h('h1', { class: 'large-title' }, 'These games are fixed'),
        h('div', { class: 'stack' },
          h('button', { type: 'button', class: 'button', onclick: () => practice(null) }, 'Fix all games'),
          h('button', { type: 'button', class: 'button tonal', onclick: () => void choose() }, ...label('games', 'Choose games'))),
      )
      return
    }
    empty.replaceChildren(
      topBar('Blunders'),
      fixed,
      h('h1', { class: 'large-title' }, 'All fixed'),
      more('Add more games'),
    )
  }

  async function choose() {
    const [games, all] = await Promise.all([allGames(), allPuzzles()])
    const chosen = await chooseGames(games, all, practiceGames())
    if (chosen !== undefined) practice(chosen)
  }

  function practice(games: ReadonlySet<string> | null) {
    setPracticeGames(games)
    void next().then(() => puzzle && title.focus({ preventScroll: true }))
  }

  /** To the back of the line, without the answer. */
  async function skip() {
    await record(false)
    await next()
    title.focus({ preventScroll: true })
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
    player.replaceChildren()
    why.style.minHeight = ''
    play.style.removeProperty('--why')
    if (phase !== 'wrong' && phase !== 'solved' && phase !== 'revealed') return
    why.append(h('p', { class: 'detail' }, 'Working out why…'))
    // Room for the usual two or four lines, so the board changes size once and not again when the text arrives.
    makeRoom()
    const reasons = await explainer.explain(p, phase === 'revealed' ? null : triedUci, phase === 'solved').catch(() => [])
    if (mine !== turn) return
    why.replaceChildren(...reasons.map((r) => h('div', { class: 'reason' },
      h('p', {}, h('strong', {}, r.move), ` ${r.text}`),
      r.line.length > 1 && h('button', { type: 'button', class: 'text-button', onclick: () => showMoves(p, r) }, 'Show moves', h('span', { class: 'sr-only' }, ` for ${r.move}`)))))
    makeRoom()
  }

  /** Plays the line behind a reason on the board, from the puzzle's position. Any tap on the controls takes over from the playback. */
  function showMoves(p: Puzzle, { line }: Reason) {
    const steps = stepper((i) => show(i))
    const show = (i: number, playing = false) => {
      clearTimeout(replay)
      const m = line[i]
      const fen = m?.after ?? p.fen
      ground?.set({ fen, lastMove: m && [m.from, m.to], turnColor: sideName(new Chess(fen).turn()), check: /[+#]$/.test(m?.san ?? '') })
      position.textContent = positionText(new Chess(fen))
      steps.show(i)
      if (playing && i < line.length - 1) replay = window.setTimeout(show, STEP_MS, i + 1, true)
    }
    steps.setMoves(line)
    player.replaceChildren(...steps.parts)
    show(-1, true)
  }

  /** On a short screen the board gives up some of its size to the explanation. */
  function makeRoom() {
    why.style.minHeight = ''
    if (!why.offsetHeight) return
    const lines = phase === 'wrong' ? 2 : 4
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
    /** The marks chess books put after a move: !! brilliant, ! good, ? mistake. The headline says the same. */
    const sign = (text: string) => h('span', { class: 'mark', 'aria-hidden': 'true' }, text)
    const king = document.createElement('piece')
    king.className = `king ${side.toLowerCase()}`
    const game = h('p', { class: 'game' }, h('span', { class: 'opponent' }, h('span', { class: 'sr-only' }, 'against '), p.opponent), source && speedTag(source), h('span', { class: 'date' }, dayOf(p.playedAt)))
    const turn = h('span', { class: 'turn cg-wrap', 'aria-hidden': 'true' }, king)
    switch (phase) {
      case 'ask': return [...row(turn, `${side} to move`, game), h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Type a move', onclick: () => void typeMove() }, icon('keyboard'))]
      case 'checking': return row(turn, `Checking ${tried}…`)
      case 'wrong': return row(sign(tried === p.playedSan ? '??' : '?'), tried === p.playedSan ? `${tried} is the move you played` : `${tried} gives too much away`)
      case 'solved': return row(sign(tried === p.bestSan ? '!!' : '!'), tried === p.bestSan ? `${tried} is the best move` : `${tried} works`, tried === p.bestSan ? undefined : `${p.bestSan} is even better`)
      case 'revealed': return row(badge('hint'), `${p.bestSan} was the move`)
      case 'error': return row(badge('alert'), `Couldn’t check ${tried}`, `${failure} This attempt doesn’t count.`)
    }
  }

  function buttons(): Node[] {
    const button = (name: IconName, text: string, onclick: () => void, kind = '') => h('button', { type: 'button', class: `button ${kind}`, onclick }, ...label(name, text))
    const answer = button('hint', 'Show answer', () => void reveal(), 'tonal')
    switch (phase) {
      case 'ask': return waiting > 0 ? [answer, button('skip', 'Skip', () => void skip(), 'outlined')] : [answer]
      case 'checking': return [h('button', { type: 'button', class: 'button tonal', disabled: true }, ...label('hint', 'Show answer'))]
      case 'wrong':
      case 'error': return [button('retry', 'Try again', () => setPhase('ask')), answer]
      default: return [button('analyze', 'Analyze', analyze, 'tonal'), button('next', 'Next blunder', () => void next().then(() => (puzzle ? title.focus({ preventScroll: true }) : undefined)))]
    }
  }

  function analyze() {
    clearTimeout(replay)
    play.hidden = true
    explore.open(puzzle!)
  }

  function drawBoard(p: Puzzle) {
    clearTimeout(replay)
    // A hidden board has no size, so arrows can't be placed. The "shown" event draws it.
    if (root.hidden) return
    const chess = new Chess(p.fen)
    const dests = destsOf(chess)
    const last = p.history.at(-1)
    const shown = phase === 'ask' ? null : phase === 'revealed' ? p.bestSan : tried
    let lastMove = last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined
    if (shown) {
      const m = chess.move(shown)
      lastMove = [m.from, m.to]
    }
    const side = sideName(p.color)
    const config = {
      fen: chess.fen(),
      orientation: side,
      turnColor: sideName(chess.turn()),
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
    position.textContent = positionText(chess)
  }

  async function onBoardMove(from: Key, to: Key) {
    const p = puzzle!
    const move = await boardMove(p.fen, from, to)
    if (puzzle !== p) return
    if (move) await attempt(move)
    else setPhase('ask')
  }

  async function typeMove() {
    const p = puzzle!
    const move = await typedMove(p.fen)
    if (!move || puzzle !== p || phase !== 'ask') return
    await attempt(move)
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
    // Another tab may have solved the puzzle on screen.
    const open = puzzle
    const stored = open && (await allPuzzles()).find((p) => p.id === open.id)
    if (puzzle !== open) return
    if (open && !stored) {
      // Its account was removed. Answering it now would save it again.
      puzzle = null
      explore.close()
    } else if (stored && (phase !== 'ask' || !isSolved(stored))) return
    void next()
  })
  on('reset', () => {
    puzzle = null
    explore.close()
    void next()
  })
  root.addEventListener('shown', () => {
    if (!explore.root.hidden) return explore.refresh()
    // The choice of games was dropped on another screen, by new games or "Fix blunders".
    if (phase === 'ask' && !practiceGames() && gamesButton.querySelector('.chosen')) return void next()
    if (puzzle) drawBoard(puzzle)
    else void next()
    // Back to the move being shown, if a line was open.
    player.querySelector<HTMLElement>('[aria-current]')?.click()
    // The board may have been resized while hidden.
    ground?.redrawAll()
  })
  // Turning the phone changes how the text wraps.
  addEventListener('resize', () => why.hasChildNodes() && makeRoom())
  void next()
  return root
}
