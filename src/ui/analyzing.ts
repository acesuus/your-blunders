import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key } from '@lichess-org/chessground/types'
import { positionAfter } from '../chess'
import { allPuzzles } from '../db'
import { on } from '../events'
import { isSolved } from '../schedule'
import { session, stop } from '../session'
import { h, label, plural } from './dom'

/** How long the board rests on a blunder, so it can be seen before the replay moves on. */
const HOLD_MS = 1500
const SVG = 'http://www.w3.org/2000/svg'
const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** The game being analyzed: a replay of it, and the player's win chance drawn as it is worked out. */
export function analyzingView() {
  const task = h('span', { class: 'task', role: 'status' })
  const opponent = h('span', { class: 'played' })
  const title = h('h1', { class: 'bar-text', tabindex: '-1' }, task, ' ', opponent)
  const stopButton = h('button', { type: 'button', class: 'text-button', onclick: () => void stop() })
  const board = h('div', { class: 'board', 'aria-hidden': 'true' })
  const chance = h('span', { class: 'chance' })
  const line = document.createElementNS(SVG, 'path')
  const area = document.createElementNS(SVG, 'path')
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('preserveAspectRatio', 'none')
  area.setAttribute('class', 'area')
  line.setAttribute('class', 'line')
  svg.append(area, line)
  const dots = h('div')
  const graph = h('div', { class: 'graph', 'aria-hidden': 'true' }, svg, dots)
  const moves = h('span', { class: 'detail' })
  const found = h('span', { class: 'found' })
  const fill = h('span')
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Analysis progress', 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill)
  const keepOpen = h('p', { class: 'detail keep-open' }, 'Keep the app open')
  const solve = h('a', { class: 'text-button solve-now', href: '#puzzle' })
  const root = h('div', { class: 'analyzing' },
    h('div', { class: 'bar inline' }, title, stopButton),
    board,
    h('div', { class: 'between caption' }, h('span', { class: 'detail' }, 'Your win chance'), chance),
    graph,
    h('div', { class: 'between' }, moves, found),
    bar,
    keepOpen, solve)

  let ground: Api | null = null
  let shown = ''
  let holdUntil = 0
  let timer = 0
  let marked: unknown = null
  let unsolved = 0

  async function count() {
    unsolved = (await allPuzzles()).filter((p) => !isSolved(p)).length
    if (session.current) update()
  }
  on('data', count)
  on('reset', count)
  void count()

  function removeBoard() {
    clearTimeout(timer)
    ground?.destroy()
    ground = null
    board.replaceChildren()
    // Chessground leaves its own classes behind.
    board.className = 'board'
    shown = ''
    holdUntil = 0
  }

  /** Follows the move being checked, but rests on each new blunder first. */
  function drawBoard() {
    const { current, ply, latest } = session
    // Without a size, arrows can't be placed. It is drawn again when the screen is shown.
    if (!current || !root.isConnected || !board.clientWidth) return
    const wait = holdUntil - Date.now()
    const isNew = latest !== null && latest !== marked
    if (!isNew && wait > 0 && latest?.gameId === current.id) {
      clearTimeout(timer)
      timer = window.setTimeout(drawBoard, wait)
      return
    }
    // With reduced motion the board only changes for a new game or a blunder.
    const key = isNew ? `blunder ${latest.id}` : `${current.id}:${calm.matches ? '' : ply}`
    if (key === shown) return
    shown = key
    const past = isNew ? latest.history : calm.matches ? [] : current.moves.slice(0, ply + 1)
    const last = past.at(-1)
    const config = {
      fen: positionAfter(past).fen(),
      orientation: current.color === 'w' ? 'white' : 'black',
      lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : [],
      viewOnly: true,
      coordinates: false,
      animation: { enabled: !calm.matches, duration: 140 },
      drawable: { enabled: false, visible: true, autoShapes: isNew ? [{ orig: latest.playedUci.slice(0, 2) as Key, dest: latest.playedUci.slice(2, 4) as Key, brush: 'red' }] : [] },
    } as const
    if (!ground) ground = Chessground(board, { ...config, lastMove: [...config.lastMove] })
    else ground.set({ ...config, lastMove: [...config.lastMove] })
    if (isNew) {
      marked = latest
      holdUntil = Date.now() + HOLD_MS
      clearTimeout(timer)
      timer = window.setTimeout(drawBoard, HOLD_MS)
    }
  }

  function drawGraph() {
    const { trace, current } = session
    const last = trace.at(-1)
    chance.textContent = last ? `${Math.round(last.after * 100)}%` : ''
    const width = Math.max(current?.moves.length ?? 1, 1)
    const x = (ply: number) => ((ply / width) * 100).toFixed(2)
    // Leaves room for the line's own thickness at 0% and 100%.
    const y = (win: number) => (96 - win * 92).toFixed(2)
    const points = trace.flatMap((t) => [`${x(t.ply)} ${y(t.before)}`, `${x(t.ply + 1)} ${y(t.after)}`])
    line.setAttribute('d', points.length ? `M${points.join('L')}` : '')
    area.setAttribute('d', last ? `M${x(trace[0]!.ply)} 100L${points.join('L')}L${x(last.ply + 1)} 100Z` : '')
    dots.replaceChildren(...trace.filter((t) => t.blunder).map((t) => h('span', { class: 'dot', style: `left: ${x(t.ply + 1)}%; top: ${y(t.after)}%` })))
  }

  function update() {
    const s = session
    if (!s.current) {
      removeBoard()
      marked = null
      return
    }
    const name = s.games > 1 ? `Game ${s.game} of ${s.games}` : 'Analyzing your game'
    // Written only when it changes, so screen readers don't repeat it on every move.
    if (task.textContent !== name) task.textContent = name
    opponent.textContent = `vs ${s.current.opponent}`
    stopButton.textContent = s.phase === 'stopping' ? 'Stopping…' : 'Stop'
    stopButton.disabled = s.phase === 'stopping'
    moves.textContent = s.moves ? `Move ${s.move} of ${s.moves}` : 'Starting the engine…'
    found.classList.toggle('none', !s.found)
    found.textContent = s.found ? `${plural(s.found, 'blunder')} found` : 'No blunders yet'
    const done = (s.game - 1 + (s.moves ? s.move / s.moves : 0)) / s.games
    fill.style.transform = `scaleX(${done})`
    bar.setAttribute('aria-valuenow', String(Math.round(done * 100)))
    // One game needs no second bar: the graph already fills up from left to right.
    bar.classList.toggle('sr-only', s.games === 1)
    // Not during the first game, when the advice to keep the app open matters more.
    const ready = s.game > 1 && unsolved > 0
    keepOpen.hidden = ready
    solve.hidden = !ready
    const offer = `Fix ${plural(unsolved, 'blunder')} while you wait`
    if (ready && solve.textContent !== offer) solve.replaceChildren(...label('next', offer))
    drawGraph()
    drawBoard()
  }

  /** Call when the screen is shown again. The board can't measure itself while hidden, so it starts afresh. */
  function refresh() {
    removeBoard()
    update()
  }

  return { root, title, update, refresh }
}
