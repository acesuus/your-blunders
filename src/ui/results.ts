import type { Stats } from '../filter'
import { h } from './dom'

/** Won, drawn and lost as parts of one bar, with the share won beside it. */
export const resultBar = ({ games, win, draw, loss }: Stats) => h('span', { class: 'result-bar' },
  h('span', { class: 'results', 'aria-hidden': 'true' }, ...([['win', win], ['draw', draw], ['loss', loss]] as const).map(([kind, n]) => n > 0 && h('span', { class: kind, style: `flex-grow: ${n}` }))),
  h('span', { class: 'date' }, `${Math.round((100 * win) / games)}% won`))
