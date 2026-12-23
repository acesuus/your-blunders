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

/** Shows a modal dialog and resolves with the chosen button's value, or '' if dismissed. */
export function ask(title: string, body: string, buttons: { label: string; value: string; class?: string }[], cancel: string): Promise<string> {
  return new Promise((resolve) => {
    const dialog = h(
      'dialog',
      { 'aria-labelledby': 'dialog-title' },
      h(
        'form',
        { method: 'dialog' },
        h('h2', { id: 'dialog-title' }, title),
        body && h('p', {}, body),
        h(
          'div',
          { class: 'stack' },
          ...buttons.map((b) => h('button', { value: b.value, class: b.class ?? 'button' }, b.label)),
          h('button', { value: '', class: 'button quiet' }, cancel),
        ),
      ),
    )
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(dialog.returnValue)
    })
    document.body.append(dialog)
    dialog.showModal()
  })
}
