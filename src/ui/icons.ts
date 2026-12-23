/** Each platform gets its own icon set: Material Symbols on Android, Ionicons on iOS. */
import mPuzzle from '@material-symbols/svg-400/rounded/extension.svg?raw'
import mPuzzleOn from '@material-symbols/svg-400/rounded/extension-fill.svg?raw'
import mImport from '@material-symbols/svg-400/rounded/download.svg?raw'
import mImportOn from '@material-symbols/svg-400/rounded/download-fill.svg?raw'
import mProgress from '@material-symbols/svg-400/rounded/bar_chart.svg?raw'
import mProgressOn from '@material-symbols/svg-400/rounded/bar_chart-fill.svg?raw'
import mSettings from '@material-symbols/svg-400/rounded/settings.svg?raw'
import mSettingsOn from '@material-symbols/svg-400/rounded/settings-fill.svg?raw'
import mExternal from '@material-symbols/svg-400/rounded/open_in_new.svg?raw'
import mCheck from '@material-symbols/svg-400/rounded/check.svg?raw'
import mCross from '@material-symbols/svg-400/rounded/close.svg?raw'
import mHint from '@material-symbols/svg-400/rounded/lightbulb.svg?raw'
import mRetry from '@material-symbols/svg-400/rounded/replay.svg?raw'
import mNext from '@material-symbols/svg-400/rounded/arrow_forward.svg?raw'
import mKeyboard from '@material-symbols/svg-400/rounded/keyboard.svg?raw'
import mCalendar from '@material-symbols/svg-400/rounded/calendar_month.svg?raw'
import mSolved from '@material-symbols/svg-400/rounded/check_circle.svg?raw'
import mUpload from '@material-symbols/svg-400/rounded/upload.svg?raw'
import mRestore from '@material-symbols/svg-400/rounded/download.svg?raw'
import mTrash from '@material-symbols/svg-400/rounded/delete.svg?raw'
import mCode from '@material-symbols/svg-400/rounded/code.svg?raw'
import mEngine from '@material-symbols/svg-400/rounded/memory.svg?raw'
import mInfo from '@material-symbols/svg-400/rounded/info.svg?raw'
import mDocument from '@material-symbols/svg-400/rounded/description.svg?raw'
import mInstall from '@material-symbols/svg-400/rounded/add_home.svg?raw'
import mSearch from '@material-symbols/svg-400/rounded/search.svg?raw'
import mStop from '@material-symbols/svg-400/rounded/stop.svg?raw'
import mAllDone from '@material-symbols/svg-400/rounded/done_all.svg?raw'
import mAlert from '@material-symbols/svg-400/rounded/error.svg?raw'
import mChevron from '@material-symbols/svg-400/rounded/chevron_right.svg?raw'
import {
  addCircleOutline,
  alertCircleOutline,
  arrowForwardOutline,
  arrowUndoOutline,
  barChart,
  barChartOutline,
  bulbOutline,
  calendarOutline,
  checkmarkCircleOutline,
  checkmarkDoneOutline,
  checkmarkOutline,
  chevronForwardOutline,
  closeOutline,
  codeSlashOutline,
  documentTextOutline,
  download,
  downloadOutline,
  extensionPuzzle,
  extensionPuzzleOutline,
  hardwareChipOutline,
  informationCircleOutline,
  textOutline,
  openOutline,
  searchOutline,
  settings,
  settingsOutline,
  shareOutline,
  stopOutline,
  trashOutline,
} from 'ionicons/icons'
import { platform } from '../platform'

const SETS = {
  puzzle: [mPuzzle, extensionPuzzleOutline],
  puzzleOn: [mPuzzleOn, extensionPuzzle],
  import: [mImport, downloadOutline],
  importOn: [mImportOn, download],
  progress: [mProgress, barChartOutline],
  progressOn: [mProgressOn, barChart],
  settings: [mSettings, settingsOutline],
  settingsOn: [mSettingsOn, settings],
  external: [mExternal, openOutline],
  check: [mCheck, checkmarkOutline],
  cross: [mCross, closeOutline],
  hint: [mHint, bulbOutline],
  retry: [mRetry, arrowUndoOutline],
  next: [mNext, arrowForwardOutline],
  keyboard: [mKeyboard, textOutline],
  calendar: [mCalendar, calendarOutline],
  solved: [mSolved, checkmarkCircleOutline],
  upload: [mUpload, shareOutline],
  restore: [mRestore, downloadOutline],
  trash: [mTrash, trashOutline],
  code: [mCode, codeSlashOutline],
  engine: [mEngine, hardwareChipOutline],
  info: [mInfo, informationCircleOutline],
  document: [mDocument, documentTextOutline],
  install: [mInstall, addCircleOutline],
  search: [mSearch, searchOutline],
  stop: [mStop, stopOutline],
  allDone: [mAllDone, checkmarkDoneOutline],
  alert: [mAlert, alertCircleOutline],
  chevron: [mChevron, chevronForwardOutline],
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
