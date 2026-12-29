/** Small vibrations. Android has them for web pages. An iPhone gives one when a system switch flips, so a hidden one is flipped. */
let on = true
let flip: HTMLLabelElement | null = null
export const setHaptics = (yes: boolean) => void (on = yes)

function iosTick() {
  if (!flip) {
    flip = document.createElement('label')
    flip.setAttribute('aria-hidden', 'true')
    flip.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.setAttribute('switch', '')
    box.tabIndex = -1
    flip.append(box)
    document.body.append(flip)
  }
  flip.click()
}
const PATTERNS = { tap: 8, done: [14, 50, 26], pick: 5 }
/** Has to run inside a tap. */
export function buzz(kind: keyof typeof PATTERNS = 'tap') {
  if (!on) return
  if ('vibrate' in navigator) navigator.vibrate(PATTERNS[kind])
  else iosTick()
}

/** Every button and tab answers a tap. */
export function listenForTaps() {
  const tap = (e: MouseEvent) => {
    // Clicks made by scripts, such as the hidden switch, do not count.
    if (!e.isTrusted || !(e.target instanceof Element)) return
    const hit = e.target.closest('button, a[href], summary, [role=tab], input[type=checkbox], input[type=radio], select')
    if (!hit || hit.closest('[data-own-buzz]')) return
    buzz(hit.hasAttribute('aria-pressed') && hit.getAttribute('aria-pressed') === 'false' ? 'done' : 'tap')
  }
  document.addEventListener('click', tap, true)
  return () => document.removeEventListener('click', tap, true)
}
