import type { GameRecord, Site } from './types'

export interface Account {
  site: Site
  username: string
  games: number
  /** Epoch milliseconds of the last successful check on this device, if known. */
  checkedAt: number | null
}

type Checked = Record<string, number>
const CHECKED = 'your-blunders:checked'
const LAST_USER = 'your-blunders:last-user'
/** Both sites ignore letter case in usernames. */
const keyOf = (site: Site, username: string) => `${site}:${username.toLowerCase()}`

/** The accounts whose games are stored, most recently checked first. */
export function accountsIn(games: GameRecord[], checked: Checked): Account[] {
  const found = new Map<string, Account & { latest: number }>()
  for (const g of games) {
    const key = keyOf(g.site, g.username)
    const known = found.get(key)
    const newest = !known || g.playedAt > known.latest ? g : null
    found.set(key, {
      site: g.site,
      username: newest?.username ?? known!.username,
      games: (known?.games ?? 0) + 1,
      checkedAt: checked[key] ?? null,
      latest: newest?.playedAt ?? known!.latest,
    })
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

export const loadLastUser = () => read<{ site: Site; name: string }>(LAST_USER)
export const saveLastUser = (site: Site, name: string) => localStorage.setItem(LAST_USER, JSON.stringify({ site, name }))

export function forgetAccounts() {
  localStorage.removeItem(CHECKED)
  localStorage.removeItem(LAST_USER)
}
