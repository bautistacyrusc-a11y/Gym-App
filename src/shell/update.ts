import { useSyncExternalStore } from 'react'

/**
 * A new version installs itself in the background and takes over. A page nobody has touched yet reloads
 * at once, so opening the app is enough to get it. Otherwise the person is told and chooses the moment.
 */
let ready = false
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export const useNewVersion = () => useSyncExternalStore(subscribe, () => ready)

let registration: ServiceWorkerRegistration | undefined
/** Looks for a new version now. Offline or on a failed check the installed one simply stays. */
export const checkForUpdate = async () => {
  await registration?.update().catch(() => undefined)
}

export function keepUpdated() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  let touched = false
  for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => (touched = true), { capture: true, once: true })
  // The very first installation also takes control, but it brings nothing new.
  let had = navigator.serviceWorker.controller !== null
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) {
      had = true
      return
    }
    if (!touched) return location.reload()
    ready = true
    listeners.forEach((f) => f())
  })
  navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((r) => (registration = r))
    .catch(() => undefined)
  // An app on the home screen is often resumed without being loaded again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate()
  })
}
