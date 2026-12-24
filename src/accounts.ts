import type { Profile } from './profile'
import { isSolved } from './schedule'
import type { GameRecord, Puzzle, Site } from './types'

export interface Account {
  site: Site
  username: string
  games: number
  puzzles: number
  unsolved: number
  /** Epoch milliseconds of the last successful check on this device, if known. */
  checkedAt: number | null
}

type Checked = Record<string, number>
// Storage still has the app's first name. Changing it would lose everyone's saved data.
const CHECKED = 'your-blunders:checked'
const LAST_USER = 'your-blunders:last-user'
const PROFILES = 'your-blunders:profiles'
/** Both sites ignore letter case in usernames. */
export const keyOf = (site: Site, username: string) => `${site}:${username.toLowerCase()}`

/** Every account that was fetched or has stored games, most recently checked first. */
export function accountsIn(games: GameRecord[], checked: Checked, puzzles: Puzzle[] = []): Account[] {
  const found = new Map<string, Account & { latest: number }>()
  const owner = new Map(games.map((g) => [g.id, keyOf(g.site, g.username)]))
  // In lower case here. The profile has the name as the player writes it.
  for (const [key, checkedAt] of Object.entries(checked)) {
    const [site, username] = key.split(':') as [Site, string]
    found.set(key, { site, username, games: 0, puzzles: 0, unsolved: 0, checkedAt, latest: 0 })
  }
  for (const g of games) {
    const key = keyOf(g.site, g.username)
    const known = found.get(key)
    const newest = !known || g.playedAt > known.latest ? g : null
    found.set(key, {
      site: g.site,
      username: newest?.username ?? known!.username,
      games: (known?.games ?? 0) + 1,
      puzzles: 0,
      unsolved: 0,
      checkedAt: checked[key] ?? null,
      latest: newest?.playedAt ?? known!.latest,
    })
  }
  for (const p of puzzles) {
    const account = found.get(owner.get(p.gameId) ?? '')
    if (!account) continue
    account.puzzles++
    if (!isSolved(p)) account.unsolved++
  }
  return [...found.values()]
    .sort((a, b) => (b.checkedAt ?? 0) - (a.checkedAt ?? 0) || b.latest - a.latest)
    .map(({ latest: _, ...account }) => account)
}

function read<T extends object>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    // A damaged value only means a check date or a prefilled name is missing.
    return {}
  }
}

export const loadChecked = () => read<Checked>(CHECKED) as Checked
export const markChecked = (site: Site, username: string) =>
  localStorage.setItem(CHECKED, JSON.stringify({ ...loadChecked(), [keyOf(site, username)]: Date.now() }))

type Profiles = Record<string, Profile & { at: number }>
export const loadProfiles = () => read<Profiles>(PROFILES) as Profiles
export const saveProfile = (site: Site, username: string, profile: Profile) =>
  localStorage.setItem(PROFILES, JSON.stringify({ ...loadProfiles(), [keyOf(site, username)]: { ...profile, at: Date.now() } }))

export const loadLastUser = () => read<{ site: Site; name: string }>(LAST_USER)
export const saveLastUser = (site: Site, name: string) => localStorage.setItem(LAST_USER, JSON.stringify({ site, name }))

export function forgetAccount(site: Site, username: string) {
  const { [keyOf(site, username)]: _, ...rest } = loadChecked()
  localStorage.setItem(CHECKED, JSON.stringify(rest))
  const { [keyOf(site, username)]: __, ...profiles } = loadProfiles()
  localStorage.setItem(PROFILES, JSON.stringify(profiles))
  const last = loadLastUser()
  if (last.site && last.name && keyOf(last.site, last.name) === keyOf(site, username)) localStorage.removeItem(LAST_USER)
}

export function forgetAccounts() {
  localStorage.removeItem(CHECKED)
  localStorage.removeItem(PROFILES)
  localStorage.removeItem(LAST_USER)
}
