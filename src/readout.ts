import { winChance, type Score } from './score'
import type { Color } from './types'

/** White's win chance, 0 to 1, from a score that is for the side to move. */
export const whiteChance = (score: Score, turn: Color) => (turn === 'w' ? winChance(score) : 1 - winChance(score))

/** The usual chess notation, in pawns: "+1.2" when White is ahead, "-1.2" when Black is, "M3" or "-M3" for a forced mate. */
export function pawns(score: Score, turn: Color): string {
  const white = turn === 'w' ? score.value : -score.value
  if (score.type === 'mate') return `${white < 0 ? '-' : ''}M${Math.abs(white)}`
  const text = Math.abs(white / 100).toFixed(1)
  return text === '0.0' ? text : `${white > 0 ? '+' : '-'}${text}`
}
