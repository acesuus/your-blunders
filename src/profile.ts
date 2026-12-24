import { request } from './importer'
import type { Site } from './types'

export interface Profile {
  /** The name with the player's own capitals. */
  name: string
  /** Such as "GM". */
  title?: string
  picture?: string
  /** Rating for each kind of game played, named as in GameRecord.speed. */
  ratings: Record<string, number>
}

const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'daily']
const short = (value: unknown) => (typeof value === 'string' && value.length <= 5 ? value : undefined)

function ratingsFrom(entries: [string, unknown][]): Record<string, number> {
  const all = new Map(entries)
  // Always in the same order, fastest games first.
  return Object.fromEntries(SPEEDS.map((speed) => [speed, all.get(speed)]).filter((e): e is [string, number] => Number.isFinite(e[1])))
}

interface LichessUser {
  username: string
  title?: string
  flair?: string
  perfs?: Record<string, { games?: number; rating?: number }>
}

/** Lichess has no photos. A flair is the small picture a player picks to go with their name. */
export function lichessProfile(u: LichessUser): Profile {
  return {
    name: u.username,
    title: short(u.title),
    picture: /^[\w.-]+$/.test(u.flair ?? '') ? `https://lichess1.org/assets/flair/img/${u.flair}.webp` : undefined,
    // Lichess gives everyone 1500 before their first game.
    ratings: ratingsFrom(Object.entries(u.perfs ?? {}).filter(([, p]) => p.games).map(([speed, p]) => [speed, p.rating])),
  }
}

interface ChessComUser {
  username: string
  title?: string
  avatar?: string
}

export function chessComProfile(u: ChessComUser, stats: Record<string, { last?: { rating?: number } }>): Profile {
  return {
    name: u.username,
    title: short(u.title),
    picture: u.avatar?.startsWith('https://images.chesscomfiles.com/') ? u.avatar : undefined,
    ratings: ratingsFrom(Object.entries(stats).map(([key, s]) => [key.replace(/^chess_/, ''), s?.last?.rating])),
  }
}

/** Requests go one at a time, as both sites ask. */
export async function fetchProfile(site: Site, username: string): Promise<Profile> {
  const get = async (url: string) => {
    const res = await request(site, url, {}, 'application/json')
    if (!res.ok) throw new Error(`No profile for ${username}`)
    return res.json()
  }
  if (site === 'lichess') return lichessProfile((await get(`https://lichess.org/api/user/${encodeURIComponent(username)}`)) as LichessUser)
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}`
  return chessComProfile((await get(base)) as ChessComUser, (await get(`${base}/stats`)) as Record<string, { last?: { rating?: number } }>)
}
