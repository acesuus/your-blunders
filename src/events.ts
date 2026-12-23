/** "data": stored games or puzzles changed. "reset": everything was deleted. */
type AppEvent = 'data' | 'reset'
const bus = new EventTarget()
export const emit = (name: AppEvent) => void bus.dispatchEvent(new Event(name))
export const on = (name: AppEvent, fn: () => void) => bus.addEventListener(name, fn)
