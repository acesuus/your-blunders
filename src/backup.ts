import { Chess } from 'chess.js'
import { isGameUrl, playUci, positionAfter } from './chess'
import type { GameRecord, Puzzle } from './types'

export interface Backup {
  app: 'your-blunders'
  version: 1
  exportedAt: string
  games: GameRecord[]
  puzzles: Puzzle[]
}

export const createBackup = (games: GameRecord[], puzzles: Puzzle[]): Backup => ({
  app: 'your-blunders',
  version: 1,
  exportedAt: new Date().toISOString(),
  games,
  puzzles,
})

/** Checks the whole file before anything is written, so a bad backup changes nothing. */
export function parseBackup(text: string): Backup {
  let data: Partial<Backup> | null
  try {
    data = JSON.parse(text) as Partial<Backup> | null
  } catch {
    throw new Error('That file isn’t valid JSON. Choose a backup exported from this app.')
  }
  if (data?.app !== 'your-blunders' || !Array.isArray(data.games) || !Array.isArray(data.puzzles)) {
    throw new Error('That isn’t a Your Blunders backup. Choose a file exported from this app.')
  }
  if (data.version !== 1) throw new Error('This backup is from a newer version. Update the app, then try again.')
  if (!data.games.every(validGame) || !data.puzzles.every(validPuzzle)) {
    throw new Error('This backup is damaged, so nothing was imported.')
  }
  return data as Backup
}

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const chance = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1
const moveList = (v: unknown): v is string[] => Array.isArray(v) && v.every(text)

function validSource(v: GameRecord | Puzzle): boolean {
  return (
    !!v && text(v.id) && (v.site === 'lichess' || v.site === 'chesscom') && (v.color === 'w' || v.color === 'b') &&
    text(v.opponent) && Number.isFinite(v.playedAt) && isGameUrl(v.url, v.site)
  )
}

function validGame(g: GameRecord): boolean {
  if (!validSource(g) || !text(g.username) || !moveList(g.moves)) return false
  if (g.status !== 'pending' && g.status !== 'done') return false
  return legal(() => positionAfter(g.moves))
}

function validPuzzle(p: Puzzle): boolean {
  if (!validSource(p) || !text(p.gameId) || !moveList(p.history) || !text(p.playedUci) || !text(p.bestUci)) return false
  if (!text(p.playedSan) || !text(p.bestSan) || !chance(p.winBefore) || !chance(p.winAfter)) return false
  if (!Number.isInteger(p.stage) || p.stage < 0 || typeof p.solved !== 'boolean') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.due) || !(p.lastReviewed === null || Number.isFinite(p.lastReviewed))) return false
  return legal(() => {
    const chess = positionAfter(p.history)
    return (
      chess.fen() === p.fen && chess.turn() === p.color &&
      playUci(new Chess(p.fen), p.playedUci)?.san === p.playedSan && playUci(new Chess(p.fen), p.bestUci)?.san === p.bestSan
    )
  })
}

function legal(check: () => unknown): boolean {
  try {
    return Boolean(check())
  } catch {
    return false
  }
}
