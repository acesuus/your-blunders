const TARGETS = '.button, .text-button, .icon-button, a.row, button.row, summary.row, .segmented label, .piece-choice'

/** Material's touch ripple. State layers for hover and focus are plain CSS. */
export function enableRipples() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  document.addEventListener('pointerdown', (event) => {
    const el = (event.target as Element).closest<HTMLElement>(TARGETS)
    if (!el || el.matches(':disabled')) return
    const box = el.getBoundingClientRect()
    const size = Math.hypot(box.width, box.height) * 2
    const wave = document.createElement('span')
    wave.className = 'ripple'
    wave.style.cssText = `width:${size}px;height:${size}px;left:${event.clientX - box.left - size / 2}px;top:${event.clientY - box.top - size / 2}px`
    el.append(wave)
    wave
      .animate([{ transform: 'scale(0.1)', opacity: 0.14 }, { transform: 'scale(1)', opacity: 0.14, offset: 0.6 }, { transform: 'scale(1)', opacity: 0 }], { duration: 450, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
      .finished.finally(() => wave.remove())
  })
}
