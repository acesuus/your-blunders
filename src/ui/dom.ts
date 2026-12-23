type Child = Node | string | null | undefined | false
type Props = Record<string, unknown>

/** Creates an element. Text always goes in as text nodes, so names from an API are never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value as EventListener)
    else el.setAttribute(key, value === true ? '' : String(value))
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false))
  return el
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const PATHS = {
  puzzle: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  import: 'M12 3.5v11m0 0 4.5-4.5M12 14.5 7.5 10M4 15.5V20h16v-4.5',
  progress: 'M4 13h4v7H4zM10 4h4v16h-4zM16 9h4v11h-4z',
  settings: 'M3.5 7.5h8.5m5 0h3.5M3.5 16.5H7m5 0h8.5M14.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM9.5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  external: 'M14 4h6v6M20 4l-9 9M10 5H5v14h14v-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M6.5 6.5l11 11m0-11-11 11',
  chevron: 'M9.5 6l6 6-6 6',
  share: 'M12 15V3.5m0 0L8.5 7M12 3.5 15.5 7M8 10H5.5v10.5h13V10H16',
}
export type IconName = keyof typeof PATHS

export function icon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', `icon icon-${name}`)
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', PATHS[name])
  svg.append(path)
  return svg
}

/** A screen with a large title that collapses into the top bar on scroll, as both platforms do. */
export function screen(title: string, ...children: Child[]): HTMLElement {
  return h('section', { class: 'screen' }, topBar(title), h('h1', { class: 'large-title' }, title), ...children)
}

export const topBar = (title: string) => h('div', { class: 'bar', 'aria-hidden': 'true' }, h('div', { class: 'bar-text' }, h('span', { class: 'bar-title' }, title)))

/** A titled group of rows: an inset grouped list on iOS, a Material list on Android. */
export function group(title: string, footer: string, ...rows: Child[]): HTMLElement {
  return h('section', { class: 'group' }, h('h2', {}, title), h('div', { class: 'rows' }, ...rows), footer && h('p', { class: 'footer' }, footer))
}

export function openDialog(kind: 'alert' | 'sheet', title: string, body: string, actions: HTMLElement[]): Promise<string> {
  return new Promise((resolve) => {
    const dialog = h(
      'dialog',
      { class: kind, 'aria-labelledby': 'dialog-title' },
      h('form', { method: 'dialog' }, h('h2', { id: 'dialog-title' }, title), body && h('p', {}, body), h('div', { class: 'dialog-actions' }, ...actions)),
    )
    dialog.addEventListener('click', (event) => {
      // Tapping outside dismisses a sheet but not an alert, on both platforms.
      if (kind === 'sheet' && event.target === dialog) dialog.close('')
    })
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(dialog.returnValue)
    })
    document.body.append(dialog)
    dialog.showModal()
  })
}

/** Asks for confirmation. Cancel comes first, so it also gets the initial focus. */
export async function confirmDanger(title: string, body: string, confirm: string, cancel: string): Promise<boolean> {
  const answer = await openDialog('alert', title, body, [
    h('button', { value: '', class: 'text-button' }, cancel),
    h('button', { value: 'yes', class: 'text-button danger' }, confirm),
  ])
  return answer === 'yes'
}

let hideToast = 0

/** A short message above the tab bar. With an action it stays until answered. */
export function toast(text: string, action?: { label: string; run: () => void }) {
  const host = document.querySelector('#toast')!
  const clear = () => host.replaceChildren()
  clearTimeout(hideToast)
  host.replaceChildren(
    h('div', { class: 'toast' }, h('p', {}, text), action && h('button', { type: 'button', onclick: () => (clear(), action.run()) }, action.label)),
  )
  if (!action) hideToast = window.setTimeout(clear, Math.max(4000, text.length * 90))
}
