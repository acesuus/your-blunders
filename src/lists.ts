import { openDB, type DBSchema } from 'idb'
import { keyOf } from './accounts'
import type { GameRecord, Site } from './types'

/** One account's fetched games, newest first and without gaps, so the list opens at once and offline. */
export interface SavedList {
  games: GameRecord[]
  /** The site has games older than these. */
  more: boolean
}

interface Schema extends DBSchema {
  lists: { key: string; value: SavedList }
}

/** Apart from the blunders, because this can always be fetched again. */
const db = () => openDB<Schema>('your-blunders-lists', 1, { upgrade: (d) => void d.createObjectStore('lists') })

async function use<T>(task: (d: Awaited<ReturnType<typeof db>>) => Promise<T>): Promise<T> {
  const d = await db()
  try {
    return await task(d)
  } finally {
    d.close()
  }
}

/** A list that can't be read or saved is only fetched again next time, so neither stops an import. */
export const loadList = (site: Site, username: string): Promise<SavedList | undefined> =>
  use((d) => d.get('lists', keyOf(site, username))).catch((error) => void console.warn('Couldn’t read the saved games', error))
export const saveList = (site: Site, username: string, { games, more }: SavedList): Promise<void> =>
  use(async (d) => void (await d.put('lists', { games, more }, keyOf(site, username)))).catch((error) => console.warn('Couldn’t save the fetched games', error))

export const deleteList = (site: Site, username: string) => use((d) => d.delete('lists', keyOf(site, username)))
export const deleteLists = () => use((d) => d.clear('lists'))
