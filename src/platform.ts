export type Platform = 'ios' | 'android'

/** iPadOS reports itself as a Mac, so touch support tells it apart. Everything else gets Material. */
export function detectPlatform(ua: string, touchPoints: number): Platform {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'ios' : 'android'
}

export const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints)

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** A short tick on Android. iOS has no web haptics. */
export function haptic(kind: 'success' | 'error') {
  if (platform === 'android') navigator.vibrate?.(kind === 'success' ? 15 : [20, 60, 20])
}

// ---------- Installing ----------

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let installEvent: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((fn) => fn())

addEventListener('beforeinstallprompt', (event) => {
  // Keep the browser's prompt for our own Install button.
  event.preventDefault()
  installEvent = event as InstallPromptEvent
  changed()
})
addEventListener('appinstalled', () => {
  installEvent = null
  changed()
})

export const onInstallChange = (fn: () => void) => void listeners.add(fn)
export const canPromptInstall = () => installEvent !== null

export async function promptInstall() {
  const event = installEvent
  installEvent = null
  await event?.prompt()
  changed()
}
