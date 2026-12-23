import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { GameRecord, Puzzle } from './types'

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
export const allPuzzles = async () => (await db()).getAll('puzzles')
export const savePuzzle = async (p: Puzzle) => void (await (await db()).put('puzzles', p))

export async function pendingGames(): Promise<GameRecord[]> {
  return (await allGames()).filter((g) => g.status === 'pending').sort((a, b) => b.playedAt - a.playedAt)
}

/** Adds games that are not stored yet. Returns how many were new. */
export async function addGames(games: GameRecord[]): Promise<number> {
  const tx = (await db()).transaction('games', 'readwrite')
  let added = 0
  for (const g of games) {
    if (await tx.store.getKey(g.id)) continue
    await tx.store.put(g)
    added++
  }
  await tx.done
  return added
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

/** Adds backup data. For anything stored twice, the more recently reviewed puzzle wins. */
export async function mergeBackup(games: GameRecord[], puzzles: Puzzle[]): Promise<void> {
  const tx = (await db()).transaction(['games', 'puzzles'], 'readwrite')
  const gameStore = tx.objectStore('games')
  const puzzleStore = tx.objectStore('puzzles')
  for (const g of games) {
    const mine = await gameStore.get(g.id)
    if (mine?.status !== 'done') await gameStore.put(g)
  }
  for (const p of puzzles) {
    const mine = await puzzleStore.get(p.id)
    if (!mine || (p.lastReviewed ?? 0) > (mine.lastReviewed ?? 0)) await puzzleStore.put(p)
  }
  await tx.done
}

export async function deleteAll(): Promise<void> {
  const tx = (await db()).transaction(['games', 'puzzles'], 'readwrite')
  await tx.objectStore('games').clear()
  await tx.objectStore('puzzles').clear()
  await tx.done
}
