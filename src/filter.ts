import type { Color, GameRecord } from './types'

/** Both sites' names for a kind of game, brought down to the ones the app shows. */
export const SPEEDS = { ultrabullet: 'bullet', bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'daily', daily: 'daily' } as const
export type Speed = (typeof SPEEDS)[keyof typeof SPEEDS]
export const speedOf = (speed: string | undefined): Speed | undefined => SPEEDS[speed as keyof typeof SPEEDS]

export interface Filter {
  text: string
  /** None means every kind. */
  speeds: ReadonlySet<Speed>
  /** An opening without its variation, such as "Sicilian Defense". */
  opening: string | null
  dates: Dates | null
  line: Line | null
}

/** The player's side, and the first moves of the game in UCI notation. */
export interface Line {
  color: Color
  moves: string[]
}

/** Shortcut: compares moves in the order played, so the same position by another route is missed. Compare positions if people look for those. */
export const follows = (g: GameRecord, { color, moves }: Line) => g.color === color && moves.every((move, i) => g.moves[i] === move)

/** Epoch milliseconds: from the start of the first day until the end of the last. Null leaves that side open. */
export interface Dates {
  from: number | null
  to: number | null
}

/** Today and the days before it, `days` in all. */
export const lastDays = (days: number, now = new Date()): Dates => ({ from: +new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1), to: null })

/** From two date fields (YYYY-MM-DD, or empty for open), in either order. Both days count. */
export function between(a: string, b: string): Dates | null {
  if (!a && !b) return null
  const [first, last] = a && b && a > b ? [b, a] : [a, b]
  const midnight = (day: string, add: number) => {
    const [y, m, d] = day.split('-').map(Number) as [number, number, number]
    return +new Date(y, m - 1, d + add)
  }
  return { from: first ? midnight(first, 0) : null, to: last ? midnight(last, 1) : null }
}

export const isFiltered = (f: Filter) => Boolean(f.text.trim() || f.speeds.size || f.opening || f.dates || f.line)

/** "Sicilian Defense" for "Sicilian Defense: Alapin Variation". */
export const familyOf = (opening: string) => opening.split(':')[0]!

/** Lower case, no accents, apostrophes or dashes, so "queens gambit" finds "Queen's Gambit". */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replaceAll('-', ' ').toLowerCase()

/** Every word has to appear in the opponent's name or the opening. */
export function matcher(f: Filter): (g: GameRecord) => boolean {
  const words = plain(f.text).split(/\s+/).filter(Boolean)
  const from = f.dates?.from ?? -Infinity
  const to = f.dates?.to ?? Infinity
  return (g) => {
    if (g.playedAt < from || g.playedAt >= to) return false
    if (f.speeds.size && !f.speeds.has(speedOf(g.speed)!)) return false
    if (f.line && !follows(g, f.line)) return false
    if (f.opening && (!g.opening || familyOf(g.opening) !== f.opening)) return false
    const text = words.length ? plain(`${g.opponent} ${g.opening ?? ''}`) : ''
    return words.every((word) => text.includes(word))
  }
}

export interface Stats {
  name: string
  games: number
  win: number
  draw: number
  loss: number
}

/** How the player does in each group of games, biggest first. Games without a name are left out. */
function statsBy(games: GameRecord[], nameOf: (g: GameRecord) => string | undefined): Stats[] {
  const found = new Map<string, Stats>()
  for (const g of games) {
    const name = nameOf(g)
    if (!name) continue
    const stats = found.get(name) ?? { name, games: 0, win: 0, draw: 0, loss: 0 }
    stats.games++
    if (g.result) stats[g.result]++
    found.set(name, stats)
  }
  return [...found.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
}

export const openingStats = (games: GameRecord[]) => statsBy(games, (g) => g.opening && familyOf(g.opening))

/** What was played after the first `ply` moves, by either side. */
export const nextMoveStats = (games: GameRecord[], ply: number) => statsBy(games, (g) => g.moves[ply])
