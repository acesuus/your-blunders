import type { GameRecord } from './types'

const RESULT = { win: 'Won', loss: 'Lost', draw: 'Draw' }

/** For example "Lost by checkmate", or just "Lost" when the site doesn't say how. */
export function outcome(g: Pick<GameRecord, 'result' | 'ending'>): string {
  if (!g.result) return 'Finished'
  if (!g.ending) return RESULT[g.result]
  return `${RESULT[g.result]} ${g.ending === 'time' ? 'on' : 'by'} ${g.ending}`
}
