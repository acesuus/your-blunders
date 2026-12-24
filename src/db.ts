import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { keyOf } from './accounts'
import { deleteList, deleteLists } from './lists'
import type { GameRecord, Puzzle, Site } from './types'

interface Schema extends DBSchema {
  games: { key: string; value: GameRecord }
  puzzles: { key: string; value: Puzzle }
}

let connection: Promise<IDBPDatabase<Schema>> | null = null

const db = () =>
  (connection ??= openDB<Schema>('your-blunders', 1, {
    upgrade(d) {
      d.createObjectStore('games', { keyPath: 'id' })
      d.createObjectStore('puzzles', { keyPath: 'id' })
    },
    terminated() {
      connection = null
    },
  }))

export const allGames = async () => (await db()).getAll('games')
export const getGame = async (id: string) => (await db()).get('games', id)
export const allPuzzles = async () => (await db()).getAll('puzzles')
export const savePuzzle = async (p: Puzzle) => void (await (await db()).put('puzzles', p))

export async function pendingGames(): Promise<GameRecord[]> {
  return (await allGames()).filter((g) => g.status === 'pending').sort((a, b) => b.playedAt - a.playedAt)
}

/**
 * Queues the chosen games for analysis and returns them. Games already analyzed are left alone,
 * and unfinished games in `declined` leave the queue.
 */
export async function queueGames(chosen: GameRecord[], declined: string[] = []): Promise<GameRecord[]> {
  const tx = (await db()).transaction('games', 'readwrite')
  const queued: GameRecord[] = []
  for (const g of chosen) {
    if ((await tx.store.get(g.id))?.status === 'done') continue
    await tx.store.put(g)
    queued.push(g)
  }
  for (const id of declined) if ((await tx.store.get(id))?.status === 'pending') await tx.store.delete(id)
  await tx.done
  return queued
}

/** Stores a game's result in one transaction, so it is either fully analyzed or still pending. */
export async function finishGame(game: GameRecord, puzzles: Puzzle[]): Promise<void> {
  const tx = (await db()).transaction(['games', 'puzzles'], 'readwrite')
  const store = tx.objectStore('puzzles')
  // Another tab may have saved and reviewed the same puzzle already, so never overwrite one.
  for (const p of puzzles) if (!(await store.getKey(p.id))) await store.put(p)
  await tx.objectStore('games').put({ ...game, status: 'done' })
  await tx.done
}

/** Deletes one account's games and their puzzles, all or nothing. */
export async function deleteAccount(site: Site, username: string): Promise<void> {
  await deleteList(site, username)
  const tx = (await db()).transaction(['games', 'puzzles'], 'readwrite')
  const gone = new Set((await tx.objectStore('games').getAll()).filter((g) => keyOf(g.site, g.username) === keyOf(site, username)).map((g) => g.id))
  for (const id of gone) await tx.objectStore('games').delete(id)
  for (const p of await tx.objectStore('puzzles').getAll()) if (gone.has(p.gameId)) await tx.objectStore('puzzles').delete(p.id)
  await tx.done
}

export async function deleteAll(): Promise<void> {
  await deleteLists()
  const tx = (await db()).transaction(['games', 'puzzles'], 'readwrite')
  await tx.objectStore('games').clear()
  await tx.objectStore('puzzles').clear()
  await tx.done
}
