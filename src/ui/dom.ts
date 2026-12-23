import { icon, type IconName } from './icons'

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

/** A screen with a large title that collapses into the top bar on scroll, as both platforms do. */
export function screen(title: string, ...children: Child[]): HTMLElement {
  return h('section', { class: 'screen' }, topBar(title), h('h1', { class: 'large-title' }, title), ...children)
}

/** A button's label with its icon. Icons sit before the text, except arrows that point onward. */
export const label = (name: IconName, text: string): Node[] => {
  const words = h('span', {}, text)
  return name === 'next' ? [words, icon(name)] : [icon(name), words]
}

export const topBar = (title: string) => h('div', { class: 'bar', 'aria-hidden': 'true' }, h('div', { class: 'bar-text' }, h('span', { class: 'bar-title' }, title)))

/** A titled group of rows: an inset grouped list on iOS, a Material list on Android. */
export function group(title: string, footer: string, ...rows: Child[]): HTMLElement {
  return h('section', { class: 'group' }, h('h2', {}, title), h('div', { class: 'rows' }, ...rows), footer && h('p', { class: 'footer' }, footer))
}

export function openDialog(kind: 'alert' | 'sheet', title: string, body: string, actions: HTMLElement[], content: Node[] = []): Promise<string> {
  return new Promise((resolve) => {
    const dialog = h(
      'dialog',
      { class: kind, 'aria-labelledby': 'dialog-title' },
      h('form', { method: 'dialog' }, h('h2', { id: 'dialog-title' }, title), body && h('p', {}, body), ...content, h('div', { class: 'dialog-actions' }, ...actions)),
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
