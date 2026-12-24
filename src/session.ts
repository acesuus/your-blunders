import { markChecked } from './accounts'
import { findBlunders, type CheckedMove } from './analysis'
import { finishGame, pendingGames, queueGames } from './db'
import { Engine } from './engine'
import { emit } from './events'
import { gameSource, ImportError, type GameSource } from './importer'
import { loadList, saveList, type SavedList } from './lists'
import { setPracticeGames } from './practice'
import type { GameRecord, Puzzle, Site } from './types'

export const engine = new Engine()

export interface SessionState {
  phase: 'idle' | 'fetching' | 'analyzing' | 'stopping'
  game: number
  games: number
  move: number
  moves: number
  /** The game being analyzed, the move being checked, and the moves checked so far. */
  current: GameRecord | null
  ply: number
  trace: CheckedMove[]
  latest: Puzzle | null
  found: number
  /** `field` marks an error that a different username would fix. */
  notice: { kind: 'done' | 'info' | 'error'; text: string; field?: boolean } | null
  /** Whose games were asked for last. */
  account: { site: Site; username: string } | null
  /** Games waiting for the user's choice. `checking` until the site has been asked for newer ones. */
  list: (SavedList & { site: Site; username: string; checking: boolean }) | null
}

export const session: SessionState = { phase: 'idle', game: 0, games: 0, move: 0, moves: 0, current: null, ply: -1, trace: [], latest: null, found: 0, notice: null, account: null, list: null }

let listener = () => {}
let source: GameSource | null = null
let controller: AbortController | null = null
let running: Promise<void> = Promise.resolve()

export const onSession = (fn: () => void) => void (listener = fn)

function update(patch: Partial<SessionState>) {
  Object.assign(session, patch)
  listener()
}

/** New games that are always worth fetching to keep the saved list. Beyond that, never more than the list itself holds. */
const MAX_NEW = 200

/** Shows the saved games at once and asks the site for newer ones. */
export function startImport(site: Site, username: string) {
  run(async (signal) => {
    const saved = await loadList(site, username)
    signal.throwIfAborted()
    source = null
    update({ phase: 'fetching', list: saved ? { ...saved, site, username, checking: true } : null, account: { site, username } })
    const from = gameSource(site, username, { known: new Set(saved?.games.map((g) => g.id)) })
    const games = await from.next({ signal })
    while (saved && !from.exhausted && games.length < Math.max(MAX_NEW, saved.games.length)) games.push(...(await from.next({ signal })))
    const joined = saved && from.joined && from.exhausted
    if (joined) games.push(...saved.games)
    // A long game can be among the new ones although it began before some of the saved ones.
    games.sort((a, b) => b.playedAt - a.playedAt)
    const list = { games, more: joined ? saved.more : !from.exhausted }
    if (!saved) source = from
    await saveList(site, username, list)
    markChecked(site, username)
    update({ list: { ...list, site, username, checking: false } })
  })
}

/** Requests for older games one tap can make while nothing matches the search. */
const MAX_PAGES = 4
/** Saving writes the whole list, so a long load doesn't do it for every page. */
const PAGES_PER_SAVE = 10

/** Adds older games until `enough` says these are what the user is looking for. */
export function loadOlder(enough: (older: GameRecord[]) => boolean, pages = MAX_PAGES) {
  const { list } = session
  if (!list) return
  run(async (signal) => {
    update({ phase: 'fetching', list: { ...list, checking: false } })
    const { site, username } = list
    const from = (source ??= gameSource(site, username, { before: list.games.at(-1)?.playedAt }))
    let now: SavedList = list
    let saved = now
    const save = () => (saved === now ? undefined : saveList(site, username, (saved = now)))
    // A whole history takes minutes, and a locked phone stops the page.
    const release = pages > MAX_PAGES ? keepScreenOn() : () => {}
    try {
      for (let page = 1; page <= pages; page++) {
        const older = await from.next({ signal })
        now = { games: [...now.games, ...older], more: !from.exhausted }
        if (page % PAGES_PER_SAVE === 0) await save()
        update({ list: { ...now, site, username, checking: false } })
        if (from.exhausted || enough(older)) break
      }
    } finally {
      release()
      // Also after Stop or a lost connection, so the next time goes on from here.
      await save()
    }
  })
}

export async function closeList() {
  await stop()
  source = null
  update({ list: null, notice: null })
}

export async function analyzeChosen(ids: ReadonlySet<string>) {
  // Looking for more games can wait.
  if (controller) await stop()
  const { list } = session
  if (!list || !ids.size) return
  run(async (signal) => {
    // The first game is shown at once, so the screen doesn't change again a moment later.
    const first = list.games.find((g) => ids.has(g.id)) ?? null
    update({ phase: 'analyzing', list: null, current: first, game: 1, games: ids.size })
    source = null
    // Puzzles from these games would stay hidden behind an earlier choice.
    setPracticeGames(null)
    // Ask the browser not to evict puzzles when storage runs low. It may refuse, which is fine.
    void navigator.storage?.persist?.().catch(() => {})
    const queued = await queueGames(list.games.filter((g) => ids.has(g.id)))
    emit('data')
    await analyze(queued, signal)
  })
}

/** Empties the queue. The games stay on the site and can be chosen again. */
export async function skipPending() {
  await queueGames([], (await pendingGames()).map((g) => g.id))
  emit('data')
}

export const resumeAnalysis = () => run(async (signal) => analyze(await pendingGames(), signal))

/** Resolves once the current search has ended and nothing more will be saved. */
export function stop(): Promise<void> {
  if (controller) {
    controller.abort()
    update({ phase: 'stopping' })
  }
  return running
}

function run(task: (signal: AbortSignal) => Promise<void>) {
  if (controller) return
  const { signal } = (controller = new AbortController())
  Object.assign(session, { game: 0, games: 0, move: 0, moves: 0, found: 0, notice: null })
  running = task(signal)
    .catch((error: unknown) => {
      if (signal.aborted) {
        // Stopping a fetch loses nothing, so there is nothing to say.
        if (session.current) update({ notice: { kind: 'info', text: 'Stopped. Finished games are saved.' } })
      } else {
        if (!(error instanceof ImportError)) console.error(error)
        const text = error instanceof ImportError ? error.message : `Analysis stopped early. ${(error as Error).message} Finished games are saved.`
        update({ notice: { kind: 'error', text, field: error instanceof ImportError && (error.code === 'unknown-user' || error.code === 'no-games') } })
      }
    })
    .then(() => {
      controller = null
      const analyzed = session.current !== null
      update({ phase: 'idle', current: null, latest: null, trace: [] })
      // The puzzle screen says different things during and after an analysis.
      if (analyzed) emit('data')
    })
}

async function analyze(games: GameRecord[], signal: AbortSignal) {
  update({ phase: 'analyzing', games: games.length, game: 1, current: games[0] ?? null })
  const release = keepScreenOn()
  try {
    for (const [i, game] of games.entries()) {
      signal.throwIfAborted()
      update({ game: i + 1, move: 0, moves: 0, current: game, ply: -1, trace: [] })
      const puzzles = await findBlunders(game, engine, {
        signal,
        onCheck: (ply) => update({ ply }),
        onMove: (move, moves, checked) => update({ move, moves, trace: [...session.trace, checked] }),
        onPuzzle: (latest) => update({ found: session.found + 1, latest }),
      })
      signal.throwIfAborted()
      await finishGame(game, puzzles)
      emit('data')
    }
  } finally {
    release()
  }
  const n = session.found
  const result = n === 0 ? 'No blunders found. Nicely played.' : n === 1 ? '1 new blunder to fix.' : `${n} new blunders to fix.`
  update({ notice: { kind: 'done', text: `${games.length === 1 ? '1 game' : `${games.length} games`} analyzed. ${result}` } })
}

/** Analysis takes minutes, and a locked phone suspends the engine. */
function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | null = null
  let active = true
  const acquire = async () => {
    if (!active || document.visibilityState !== 'visible') return
    try {
      const next = await navigator.wakeLock?.request('screen')
      if (active) lock = next ?? null
      else void next?.release()
    } catch {
      // Refused, for example in low power mode. Analysis still works while the screen is on.
    }
  }
  void acquire()
  document.addEventListener('visibilitychange', acquire)
  return () => {
    active = false
    document.removeEventListener('visibilitychange', acquire)
    void lock?.release()
  }
}
