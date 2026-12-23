import { isGameUrl, pgnToUci } from './chess'
import type { GameRecord, Site } from './types'

export const MAX_GAMES = 10
const ARCHIVE_PAUSE_MS = 1000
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

/** Fetches the latest standard games. Requests are strictly one at a time. */
export async function fetchLatestGames(site: Site, rawName: string, options: ImportOptions = {}): Promise<GameRecord[]> {
  const name = normalizeUsername(rawName)
  const games = site === 'lichess' ? await fromLichess(name, options) : await fromChessCom(name, options)
  if (!games.length) {
    throw new ImportError('no-games', `${name} has no finished standard games on ${SITE_NAME[site]} yet.`)
  }
  return games
}

async function request(site: Site, url: string, { signal, fetch: f = fetch }: ImportOptions, accept: string): Promise<Response> {
  const label = SITE_NAME[site]
  let res: Response
  try {
    // The default cache mode revalidates with ETags, which is what Chess.com asks for.
    res = await f(url, { headers: { Accept: accept }, signal })
  } catch (error) {
    if (signal?.aborted) throw error
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ImportError('offline', 'You’re offline. Connect to import games. Saved puzzles still work.')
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
  pgn?: string
  players: Record<'white' | 'black', { user?: { id: string; name: string }; aiLevel?: number }>
}

export function parseLichessGames(ndjson: string, username: string): GameRecord[] {
  const me = username.toLowerCase()
  const out: GameRecord[] = []
  for (const line of ndjson.split('\n')) {
    if (!line.trim()) continue
    const g = JSON.parse(line) as LichessGame
    if (g.variant !== 'standard' || !g.pgn) continue
    const color = g.players.white.user?.id === me ? 'w' : g.players.black.user?.id === me ? 'b' : null
    if (!color) continue
    const moves = safeMoves(g.pgn, color)
    if (!moves) continue
    const other = color === 'w' ? g.players.black : g.players.white
    out.push({
      id: `lichess:${g.id}:${color}`,
      site: 'lichess',
      username,
      color,
      opponent: other.user?.name ?? (other.aiLevel ? `Stockfish level ${other.aiLevel}` : 'Anonymous'),
      playedAt: g.createdAt,
      url: `https://lichess.org/${g.id}`,
      moves,
      status: 'pending',
    })
  }
  return out
}

async function fromLichess(name: string, options: ImportOptions): Promise<GameRecord[]> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(name)}?max=${MAX_GAMES}&pgnInJson=true&perfType=${LICHESS_PERFS}`
  const res = await request('lichess', url, options, 'application/x-ndjson')
  if (res.status !== 404) return parseLichessGames(await res.text(), name)

  // Lichess also answers 404 here when it takes the client for a crawler, so check the user exists.
  const user = await request('lichess', `https://lichess.org/api/user/${encodeURIComponent(name)}`, options, 'application/json')
  if (user.status === 404) throw unknownUser('lichess', name)
  const profile = (await user.json()) as { disabled?: boolean }
  if (profile.disabled) throw new ImportError('unknown-user', `The Lichess account “${name}” is closed.`)
  throw new ImportError('blocked', 'Lichess wouldn’t share games with this browser. Try again later or use another browser.')
}

// ---------- Chess.com ----------

interface ChessComGame {
  url: string
  pgn?: string
  rules: string
  end_time: number
  uuid?: string
  white: { username: string }
  black: { username: string }
}

/** Parses one monthly archive, newest game first. */
export function parseChessComGames(archive: { games?: ChessComGame[] }, username: string): GameRecord[] {
  const me = username.toLowerCase()
  const out: GameRecord[] = []
  for (const g of [...(archive.games ?? [])].sort((a, b) => b.end_time - a.end_time)) {
    if (g.rules !== 'chess' || !g.pgn || !isGameUrl(g.url, 'chesscom')) continue
    const color = g.white.username.toLowerCase() === me ? 'w' : g.black.username.toLowerCase() === me ? 'b' : null
    if (!color) continue
    const moves = safeMoves(g.pgn, color)
    if (!moves) continue
    out.push({
      id: `chesscom:${new URL(g.url).pathname.replace(/^\/game\//, '')}:${color}`,
      site: 'chesscom',
      username,
      color,
      opponent: color === 'w' ? g.black.username : g.white.username,
      playedAt: g.end_time * 1000,
      url: g.url,
      moves,
      status: 'pending',
    })
    if (out.length === MAX_GAMES) break
  }
  return out
}

async function fromChessCom(name: string, options: ImportOptions): Promise<GameRecord[]> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}/games/`
  const res = await request('chesscom', `${base}archives`, options, 'application/json')
  if (res.status === 404 || res.status === 410) throw unknownUser('chesscom', name)
  const { archives = [] } = (await res.json()) as { archives?: string[] }

  const games: GameRecord[] = []
  for (const url of archives.toReversed()) {
    const month = /\/games\/(\d{4}\/\d{2})$/.exec(url)?.[1]
    if (!month) continue
    await (options.pause ?? wait)(ARCHIVE_PAUSE_MS)
    options.signal?.throwIfAborted()
    const monthly = await request('chesscom', base + month, options, 'application/json')
    if (!monthly.ok) continue
    games.push(...parseChessComGames((await monthly.json()) as { games?: ChessComGame[] }, name))
    if (games.length >= MAX_GAMES) break
  }
  return games.slice(0, MAX_GAMES)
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
