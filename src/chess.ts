import { Chess, DEFAULT_POSITION, type Move } from 'chess.js'
import type { Site } from './types'

/** chess.js counts squares from a8, with 16 to a row. */
const squareName = (n: number) => 'abcdefgh'[n & 15]! + (8 - (n >> 4))

/** Reads a PGN's main line as UCI moves. Returns null when it is not a standard-start game. */
export function pgnToUci(pgn: string): string[] | null {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const headers = chess.getHeaders()
  if (headers.Variant && headers.Variant !== 'Standard') return null
  if (headers.FEN && headers.FEN !== DEFAULT_POSITION) return null
  // Straight from its private record. The public history() also describes the position around every move, which triples the time for thousands of games.
  const played = chess['_history'] as { move: { from: number; to: number; promotion?: string } }[]
  return played.map(({ move }) => squareName(move.from) + squareName(move.to) + (move.promotion ?? ''))
}

/** Plays a UCI move. Returns null if it is illegal. */
export function playUci(chess: Chess, uci: string): Move | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null
  try {
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return move.lan === uci ? move : undo(chess)
  } catch {
    return null
  }
}

function undo(chess: Chess): null {
  chess.undo()
  return null
}

export function positionAfter(moves: string[]): Chess {
  const chess = new Chess()
  for (const uci of moves) if (!playUci(chess, uci)) throw new Error(`Illegal move ${uci}`)
  return chess
}

/** Win chance for the player who just moved when the game is over, else null. */
export function finishedWinChance(chess: Chess): number | null {
  if (chess.isCheckmate()) return 1
  return chess.isDraw() ? 0.5 : null
}

/** Links come from an API, so only accept the two sites we know. */
export function isGameUrl(url: unknown, site: Site): url is string {
  if (typeof url !== 'string') return false
  try {
    const { protocol, hostname } = new URL(url)
    const host = site === 'lichess' ? 'lichess.org' : 'chess.com'
    return protocol === 'https:' && (hostname === host || hostname === `www.${host}`)
  } catch {
    return false
  }
}
