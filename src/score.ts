/** A UCI score. It is always from the point of view of the side to move. */
export type Score = { type: 'cp'; value: number } | { type: 'mate'; value: number }

export const BLUNDER_DROP = 0.2
/** Lower than BLUNDER_DROP so noise in the quick pass does not hide real blunders. */
export const CANDIDATE_DROP = 0.12
export const ACCEPT_LOSS = 0.1

export function winChance(score: Score): number {
  // "mate 0" means the side to move is already checkmated.
  if (score.type === 'mate') return score.value > 0 ? 1 : 0
  return 1 / (1 + Math.exp(-0.00368208 * score.value))
}

/** Win chance for the player who has just moved, given the score of the resulting position. */
export function winChanceForMover(scoreAfterMove: Score): number {
  return 1 - winChance(scoreAfterMove)
}

// The epsilon keeps an exact 0.20 drop on the right side of floating point error.
export const isBlunder = (before: number, after: number) => before - after >= BLUNDER_DROP - 1e-9
export const isCandidate = (before: number, after: number) => before - after >= CANDIDATE_DROP
export const isAcceptable = (before: number, after: number) => before - after < ACCEPT_LOSS - 1e-9

/** Reads the score from a UCI info line. Bound-only scores are not usable values. */
export function parseInfoScore(line: string): Score | null {
  if (!line.startsWith('info ') || /\b(lower|upper)bound\b/.test(line)) return null
  const m = /\bscore (cp|mate) (-?\d+)/.exec(line)
  return m ? { type: m[1] as 'cp' | 'mate', value: Number(m[2]) } : null
}

/** Which of the engine's lines an info line is about: 1 is the best. */
export const parseRank = (line: string) => Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1)
