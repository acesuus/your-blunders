/** Each platform gets its own icon set: Material Symbols on Android, Ionicons on iOS. Ionicons has no chess pieces, so those are shared. */
import mImport from '@material-symbols/svg-400/rounded/download.svg?raw'
import mImportOn from '@material-symbols/svg-400/rounded/download-fill.svg?raw'
import mProgress from '@material-symbols/svg-400/rounded/bar_chart.svg?raw'
import mProgressOn from '@material-symbols/svg-400/rounded/bar_chart-fill.svg?raw'
import mSettings from '@material-symbols/svg-400/rounded/settings.svg?raw'
import mSettingsOn from '@material-symbols/svg-400/rounded/settings-fill.svg?raw'
import mExternal from '@material-symbols/svg-400/rounded/open_in_new.svg?raw'
import mCross from '@material-symbols/svg-400/rounded/close.svg?raw'
import mHint from '@material-symbols/svg-400/rounded/lightbulb-fill.svg?raw'
import mRetry from '@material-symbols/svg-400/rounded/replay.svg?raw'
import mNext from '@material-symbols/svg-400/rounded/arrow_forward.svg?raw'
import mSkip from '@material-symbols/svg-400/rounded/skip_next.svg?raw'
import mGames from '@material-symbols/svg-400/rounded/filter_list.svg?raw'
import mKeyboard from '@material-symbols/svg-400/rounded/keyboard.svg?raw'
import mTrash from '@material-symbols/svg-400/rounded/delete.svg?raw'
import mCode from '@material-symbols/svg-400/rounded/code.svg?raw'
import mEngine from '@material-symbols/svg-400/rounded/memory.svg?raw'
import mInfo from '@material-symbols/svg-400/rounded/info.svg?raw'
import mDocument from '@material-symbols/svg-400/rounded/description.svg?raw'
import mInstall from '@material-symbols/svg-400/rounded/add_home.svg?raw'
import mSearch from '@material-symbols/svg-400/rounded/search.svg?raw'
import mStop from '@material-symbols/svg-400/rounded/stop.svg?raw'
import mAlert from '@material-symbols/svg-400/rounded/error-fill.svg?raw'
import mChevron from '@material-symbols/svg-400/rounded/chevron_right.svg?raw'
import crown from '@material-symbols/svg-400/rounded/crown-fill.svg?raw'
import mAnalyze from '@material-symbols/svg-400/rounded/query_stats.svg?raw'
import mFlag from '@material-symbols/svg-400/rounded/flag-fill.svg?raw'
import mClock from '@material-symbols/svg-400/rounded/schedule-fill.svg?raw'
import mBullet from '@material-symbols/svg-400/rounded/rocket_launch-fill.svg?raw'
import mBlitz from '@material-symbols/svg-400/rounded/bolt-fill.svg?raw'
import mRapid from '@material-symbols/svg-400/rounded/timer-fill.svg?raw'
import mClassical from '@material-symbols/svg-400/rounded/hourglass_empty-fill.svg?raw'
import mDaily from '@material-symbols/svg-400/rounded/calendar_month-fill.svg?raw'
import {
  addCircleOutline,
  alertCircle,
  analyticsOutline,
  arrowForwardOutline,
  arrowUndoOutline,
  barChart,
  barChartOutline,
  bulb,
  calendar,
  chevronForwardOutline,
  closeOutline,
  codeSlashOutline,
  documentTextOutline,
  download,
  downloadOutline,
  filterOutline,
  flag,
  flash,
  hardwareChipOutline,
  hourglass,
  informationCircleOutline,
  textOutline,
  openOutline,
  playSkipForwardOutline,
  rocket,
  searchOutline,
  settings,
  settingsOutline,
  stopOutline,
  time,
  timerOutline,
  trashOutline,
} from 'ionicons/icons'
import { platform } from '../platform'

/** The ?? from the app icon, thin for a tab at rest and bold for the open one. */
const blunder = (width: number, dot: number) => `<svg viewBox="76 77 360 360"><g fill="none" stroke="currentColor" stroke-width="${width}">${[0, 160].map((x) => `<path d="M${120 + x} 206a56 56 0 1 1 84 48c-20 12-28 26-28 54"/><path d="M${176 + x} ${360 - dot / 2}v${dot}" stroke-width="${dot}"/>`).join('')}</g></svg>`
const thin = blunder(32, 38)
const bold = blunder(50, 54)

const SETS = {
  puzzle: [thin, thin],
  puzzleOn: [bold, bold],
  import: [mImport, downloadOutline],
  importOn: [mImportOn, download],
  progress: [mProgress, barChartOutline],
  progressOn: [mProgressOn, barChart],
  settings: [mSettings, settingsOutline],
  settingsOn: [mSettingsOn, settings],
  external: [mExternal, openOutline],
  cross: [mCross, closeOutline],
  hint: [mHint, bulb],
  retry: [mRetry, arrowUndoOutline],
  next: [mNext, arrowForwardOutline],
  skip: [mSkip, playSkipForwardOutline],
  games: [mGames, filterOutline],
  keyboard: [mKeyboard, textOutline],
  trash: [mTrash, trashOutline],
  code: [mCode, codeSlashOutline],
  engine: [mEngine, hardwareChipOutline],
  info: [mInfo, informationCircleOutline],
  document: [mDocument, documentTextOutline],
  install: [mInstall, addCircleOutline],
  search: [mSearch, searchOutline],
  stop: [mStop, stopOutline],
  alert: [mAlert, alertCircle],
  chevron: [mChevron, chevronForwardOutline],
  analyze: [mAnalyze, analyticsOutline],
  crown: [crown, crown],
  flag: [mFlag, flag],
  clock: [mClock, time],
  bullet: [mBullet, rocket],
  blitz: [mBlitz, flash],
  rapid: [mRapid, timerOutline],
  classical: [mClassical, hourglass],
  daily: [mDaily, calendar],
} satisfies Record<string, [material: string, ios: string]>

export type IconName = keyof typeof SETS

export function icon(name: IconName): SVGElement {
  const template = document.createElement('template')
  // Bundled files, never user data. Ionicons exports its files as data URLs.
  template.innerHTML = SETS[name][platform === 'ios' ? 1 : 0].replace(/^data:[^,]*,/, '')
  const svg = template.content.querySelector('svg')!
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  return svg
}
