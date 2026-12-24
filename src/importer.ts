import { isGameUrl, pgnToUci } from './chess'
import type { GameRecord, Site } from './types'

/** Games fetched at a time. Lichess sends about 20 a second. */
export const PAGE = 50
const PAUSE_MS = 1000
const LICHESS_PERFS = 'ultraBullet,bullet,blitz,rapid,classical,correspondence'
export const SITE_NAME: Record<Site, string> = { lichess: 'Lichess', chesscom: 'Chess.com' }

export type ImportErrorCode = 'invalid-name' | 'unknown-user' | 'no-games' | 'rate-limit' | 'blocked' | 'offline' | 'unreachable' | 'server'

export class ImportError extends Error {
  constructor(readonly code: ImportErrorCode, message: string) {
    super(message)
  }
}

export interface ImportOptions {
  signal?: AbortSignal
  fetch?: typeof fetch
  pause?: (ms: number) => Promise<void>
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function normalizeUsername(raw: string): string {
  const name = raw.trim().replace(/^@/, '')
  if (!/^[\w-]{2,30}$/.test(name)) {
    throw new ImportError('invalid-name', 'Enter a username using letters, numbers, - or _.')
  }
  return name
}

export interface GameSource {
  /** The next page of standard games, newest first. Fewer or none when they run out. */
  next(options?: ImportOptions): Promise<GameRecord[]>
  readonly exhausted: boolean
  /** Reached the games in `known`. Everything older is known too. */
  readonly joined: boolean
}

interface SourceOptions {
  /** Only games from before this time, in epoch milliseconds. */
  before?: number | null
  /** Games that are saved already. Reading stops there, and they aren't given again. */
  known?: ReadonlySet<string>
}

/** One request's worth of games. `null` means there is nothing older. */
type Step = (options: ImportOptions) => Promise<GameRecord[] | null>

/** Pages back through a player's games. Requests are strictly one at a time. */
export function gameSource(site: Site, rawName: string, { before = null, known = new Set() }: SourceOptions = {}): GameSource {
  const name = normalizeUsername(rawName)
  let joined = false
  const isKnown = (id: string) => known.has(id) && (joined = true)
  const step = site === 'lichess' ? lichessPages(name, before, isKnown) : chessComPages(name, before, isKnown)
  // Kept between calls, so a failed request loses nothing and can be tried again.
  const ready: GameRecord[] = []
  const seen = new Set<string>()
  let ended = false
  return {
    get exhausted() {
      return (ended || joined) && !ready.length
    },
    get joined() {
      return joined
    },
    async next(options = {}) {
      while (!ended && !joined && ready.length < PAGE) {
        const games = await step(options)
        // Reading games takes a while on a phone. This lets it answer taps in between.
        await wait(0)
        options.signal?.throwIfAborted()
        if (!games) ended = true
        else for (const g of games) if (!seen.has(g.id)) ready.push((seen.add(g.id), g))
      }
      if (!seen.size && !joined && before === null) throw new ImportError('no-games', `${name} has no finished standard games on ${SITE_NAME[site]} yet.`)
      return ready.splice(0, PAGE)
    },
  }
}

async function pauseBetween({ pause = wait, signal }: ImportOptions) {
  await pause(PAUSE_MS)
  signal?.throwIfAborted()
}

export async function request(site: Site, url: string, { signal, fetch: f = fetch }: ImportOptions, accept: string): Promise<Response> {
  const label = SITE_NAME[site]
  let res: Response
  try {
    // The default cache mode revalidates with ETags, which is what Chess.com asks for.
    res = await f(url, { headers: { Accept: accept }, signal })
  } catch (error) {
    if (signal?.aborted) throw error
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ImportError('offline', 'You’re offline. Connect to import games. You can still fix saved blunders.')
    }
    throw new ImportError('unreachable', `Couldn’t reach ${label}. Check your connection and try again.`)
  }
  if (res.status === 429) {
    throw new ImportError('rate-limit', `${label} is limiting requests. Wait a minute, then try again.`)
  }
  if (res.status === 403) {
    throw new ImportError('blocked', `${label} is refusing requests from your network right now. Try again later.`)
  }
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new ImportError('server', `${label} had a problem (error ${res.status}). Try again later.`)
  }
  return res
}

const unknownUser = (site: Site, name: string) =>
  new ImportError('unknown-user', `No ${SITE_NAME[site]} player called “${name}”. Check the spelling.`)

// ---------- Lichess ----------

interface LichessGame {
  id: string
  variant: string
  createdAt: number
  status?: string
  speed?: string
  opening?: { name: string }
  pgn?: string
  players: Record<'white' | 'black', { user?: { id: string; name: string }; aiLevel?: number }>
}

/** Only the endings each site states plainly. Lichess reports most draws without a reason. */
const LICHESS_ENDINGS: Record<string, string> = { mate: 'checkmate', resign: 'resignation', outoftime: 'time', stalemate: 'stalemate' }
const LICHESS_SPEEDS: Record<string, string> = { ultraBullet: 'ultrabullet' }

export function parseLichessGames(ndjson: string, username: string, isKnown = (_id: string) => false): GameRecord[] {
  const me = username.toLowerCase()
  const out: GameRecord[] = []
  for (const line of ndjson.split('\n')) {
    if (!line.trim()) continue
    const g = JSON.parse(line) as LichessGame
    if (g.variant !== 'standard' || !g.pgn) continue
    const color = g.players.white.user?.id === me ? 'w' : g.players.black.user?.id === me ? 'b' : null
    if (!color) continue
    const id = `lichess:${g.id}:${color}`
    if (isKnown(id)) continue
    const moves = safeMoves(g.pgn, color)
    if (!moves) continue
    const other = color === 'w' ? g.players.black : g.players.white
    out.push({
      id,
      site: 'lichess',
      username,
      color,
      opponent: other.user?.name ?? (other.aiLevel ? `Stockfish level ${other.aiLevel}` : 'Anonymous'),
      playedAt: g.createdAt,
      url: `https://lichess.org/${g.id}`,
      moves,
      ...lichessDetails(g, color),
      status: 'pending',
    })
  }
  return out
}

function lichessDetails(g: LichessGame, color: 'w' | 'b'): Pick<GameRecord, 'result' | 'ending' | 'speed' | 'opening'> {
  const result = resultFor(g.pgn!, color)
  // Running out of time can also be a draw, and "Draw on time" would only confuse.
  const ending = result === 'draw' && g.status === 'outoftime' ? undefined : LICHESS_ENDINGS[g.status ?? '']
  return { result, ending, speed: LICHESS_SPEEDS[g.speed ?? ''] ?? g.speed, opening: g.opening?.name }
}

function lichessPages(name: string, before: number | null, isKnown: (id: string) => boolean): Step {
  /** Creation time of the oldest game received. */
  let oldest = before
  let asked = false
  let last = false
  return async (options) => {
    if (last) return null
    if (asked) await pauseBetween(options)
    asked = true
    const ndjson = await fromLichess(name, oldest, options)
    const times = ndjson.split('\n').filter((l) => l.trim()).map((l) => (JSON.parse(l) as LichessGame).createdAt)
    // Counts every game received, because unusable ones are left out of the parsed list.
    if (times.length < PAGE) last = true
    if (times.length) oldest = Math.min(...times)
    return parseLichessGames(ndjson, name, isKnown)
  }
}

async function fromLichess(name: string, before: number | null, options: ImportOptions): Promise<string> {
  const until = before === null ? '' : `&until=${before - 1}`
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(name)}?max=${PAGE}${until}&pgnInJson=true&opening=true&perfType=${LICHESS_PERFS}`
  const res = await request('lichess', url, options, 'application/x-ndjson')
  if (res.status !== 404) return res.text()

  // Lichess also answers 404 here when it takes the client for a crawler, so check the user exists.
  const user = await request('lichess', `https://lichess.org/api/user/${encodeURIComponent(name)}`, options, 'application/json')
  if (user.status === 404) throw unknownUser('lichess', name)
  const profile = (await user.json()) as { disabled?: boolean }
  if (profile.disabled) throw new ImportError('unknown-user', `The Lichess account “${name}” is closed.`)
  throw new ImportError('blocked', 'Lichess wouldn’t share games with this browser. Try again later or use another browser.')
}

// ---------- Chess.com ----------

const CHESSCOM_ENDINGS: Record<string, string> = {
  checkmated: 'checkmate', resigned: 'resignation', timeout: 'time', abandoned: 'abandonment', stalemate: 'stalemate', agreed: 'agreement',
  repetition: 'repetition', insufficient: 'insufficient material', '50move': 'the 50-move rule',
}

interface ChessComGame {
  url: string
  pgn?: string
  rules: string
  end_time: number
  uuid?: string
  time_class?: string
  /** A link such as https://www.chess.com/openings/Sicilian-Defense-Alapin-Variation-2...Nf6 */
  eco?: string
  white: { username: string; result?: string }
  black: { username: string; result?: string }
}

/** Chess.com only gives a link. This writes its end the way Lichess does: "Sicilian Defense: Alapin Variation". */
export function chessComOpening(link: string | undefined): string | undefined {
  const words = /\/openings\/([^/?#]+)$/.exec(link ?? '')?.[1]?.replace(/\.{3}.*$|-(with-)?\d.*$/, '').replace(/^Closed-(?=Sicilian)/, '')
  if (!words || words === 'Undefined') return undefined
  const [, family = words, variation] = /^(.+?-(?:Defense|Opening|Game|Gambit|Countergambit|Attack|System)(?:-Accepted|-Declined)?)(?:-(.+))?$/.exec(words) ?? []
  const text = variation ? `${family}: ${variation}` : family
  return text.replaceAll('-', ' ').replace(/\b(Caro|Semi|Nimzo|Nimzowitsch|Blackmar) (?=Kann|Slav|Indian|Larsen|Diemer)/g, '$1-').replace(/\b(King|Queen|Bishop|Bird|Petrov|Alekhine)s\b/g, "$1's")
}

/** Takes up to `limit` usable games off the front of the queue. A month can hold thousands, so the rest wait. */
export function takeChessComGames(queue: ChessComGame[], username: string, limit = PAGE, isKnown = (_id: string) => false): GameRecord[] {
  const me = username.toLowerCase()
  const out: GameRecord[] = []
  while (queue.length && out.length < limit) {
    const g = queue.shift()!
    if (g.rules !== 'chess' || !g.pgn || !isGameUrl(g.url, 'chesscom')) continue
    const color = g.white.username.toLowerCase() === me ? 'w' : g.black.username.toLowerCase() === me ? 'b' : null
    if (!color) continue
    const id = `chesscom:${new URL(g.url).pathname.replace(/^\/game\//, '')}:${color}`
    if (isKnown(id)) break
    const moves = safeMoves(g.pgn, color)
    if (!moves) continue
    out.push({
      id,
      site: 'chesscom',
      username,
      color,
      opponent: color === 'w' ? g.black.username : g.white.username,
      playedAt: g.end_time * 1000,
      url: g.url,
      moves,
      result: resultFor(g.pgn, color),
      // The side that didn't win carries the reason, and in a draw both do.
      ending: CHESSCOM_ENDINGS[(g.white.result === 'win' ? g.black : g.white).result ?? ''],
      speed: g.time_class,
      opening: chessComOpening(g.eco),
      status: 'pending',
    })
  }
  return out
}

function chessComPages(name: string, before: number | null, isKnown: (id: string) => boolean): Step {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}/games/`
  /** Months still to read, oldest first. */
  let months: string[] | null = null
  let queue: ChessComGame[] = []
  return async (options) => {
    if (!months) {
      const res = await request('chesscom', `${base}archives`, options, 'application/json')
      if (res.status === 404 || res.status === 410) throw unknownUser('chesscom', name)
      const { archives = [] } = (await res.json()) as { archives?: string[] }
      months = archives.flatMap((url) => /\/games\/(\d{4}\/\d{2})$/.exec(url)?.[1] ?? [])
      // A day of slack, because their months may not start when ours do.
      if (before !== null) months = months.filter((m) => m <= new Date(before + 86_400_000).toISOString().slice(0, 7).replace('-', '/'))
    }
    if (!queue.length) {
      const month = months.at(-1)
      if (!month) return null
      await pauseBetween(options)
      const res = await request('chesscom', base + month, options, 'application/json')
      const { games = [] } = res.ok ? ((await res.json()) as { games?: ChessComGame[] }) : {}
      queue = games.filter((g) => before === null || g.end_time * 1000 < before).sort((a, b) => b.end_time - a.end_time)
      months.pop()
    }
    return takeChessComGames(queue, name, 10, isKnown)
  }
}

function resultFor(pgn: string, color: 'w' | 'b'): GameRecord['result'] {
  const result = /^\[Result "([^"]*)"\]/m.exec(pgn)?.[1]
  if (result === '1/2-1/2') return 'draw'
  if (result !== '1-0' && result !== '0-1') return undefined
  return (result === '1-0') === (color === 'w') ? 'win' : 'loss'
}

/** Null when the PGN can't be used or the player never moved. One bad game must not stop an import. */
function safeMoves(pgn: string, color: 'w' | 'b'): string[] | null {
  try {
    const moves = pgnToUci(pgn)
    return moves && moves.length > (color === 'w' ? 0 : 1) ? moves : null
  } catch (error) {
    console.warn('Skipped a game with an unreadable PGN', error)
    return null
  }
}
