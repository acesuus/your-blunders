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
import mOpening from '@material-symbols/svg-400/rounded/menu_book.svg?raw'
import mDates from '@material-symbols/svg-400/rounded/calendar_month.svg?raw'
import mMoves from '@material-symbols/svg-400/rounded/grid_on.svg?raw'
import mSkip from '@material-symbols/svg-400/rounded/skip_next.svg?raw'
import mGames from '@material-symbols/svg-400/rounded/filter_list.svg?raw'
import mKeyboard from '@material-symbols/svg-400/rounded/keyboard.svg?raw'
import mTrash from '@material-symbols/svg-400/rounded/delete.svg?raw'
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
  bookOutline,
  bulb,
  calendar,
  calendarOutline,
  chevronForwardOutline,
  closeOutline,
  documentTextOutline,
  download,
  downloadOutline,
  filterOutline,
  flag,
  flash,
  gridOutline,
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

/** The wrong square from the app icon: an outline for a tab at rest, filled for the open one. */
const wrongSquare = (shape: string) => `<svg viewBox="16 16 224 224"><g transform="rotate(12 128 128)">${shape}</g></svg>`
const mark = 'M90.2 102.8A37.8 37.8 0 1 1 147.1 135.2C140.9 138.9 140.6 139.5 140.6 148.7H115.4C115.4 132.8 122.3 120.7 134.1 113.6A12.6 12.6 0 1 0 115.4 102.8zM115.4 162.2h25.2v25.2h-25.2z'
const outline = wrongSquare(`<rect x="46" y="46" width="164" height="164" rx="12" fill="none" stroke="currentColor" stroke-width="19"/><path transform="translate(128 128) scale(.84) translate(-128 -128)" d="${mark}"/>`)
const filled = wrongSquare(`<path fill-rule="evenodd" d="M48 36h160a12 12 0 0 1 12 12v160a12 12 0 0 1-12 12H48a12 12 0 0 1-12-12V48a12 12 0 0 1 12-12z${mark}"/>`)

const SETS = {
  puzzle: [outline, outline],
  puzzleOn: [filled, filled],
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
  moves: [mMoves, gridOutline],
  dates: [mDates, calendarOutline],
  opening: [mOpening, bookOutline],
  skip: [mSkip, playSkipForwardOutline],
  games: [mGames, filterOutline],
  keyboard: [mKeyboard, textOutline],
  trash: [mTrash, trashOutline],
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
