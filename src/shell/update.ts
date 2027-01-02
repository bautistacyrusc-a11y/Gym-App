import { useSyncExternalStore } from 'react'

/**
 * A new version installs itself in the background and takes over. When the app was just opened or returned to
 * and nobody has touched it yet, the page reloads at once. Otherwise the person is told and chooses the moment.
 */
export type UpdateState = 'idle' | 'checking' | 'installing' | 'newest' | 'updated' | 'failed'

let ready = false
let state: UpdateState = 'idle'
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
const tell = () => listeners.forEach((f) => f())
const become = (next: UpdateState) => {
  state = next
  tell()
}
export const useNewVersion = () => useSyncExternalStore(subscribe, () => ready)
export const useUpdateState = () => useSyncExternalStore(subscribe, () => state)

const ASKED = 'vigro-updated'
/** Reloads into the new version and says so afterwards. */
export function applyUpdate() {
  sessionStorage.setItem(ASKED, '1')
  location.reload()
}

let registration: ServiceWorkerRegistration | undefined
const look = async () => {
  await registration?.update().catch(() => undefined)
}

/** The button in Settings: looks for a new version, installs it and opens it. */
export async function updateNow() {
  if (state === 'checking' || state === 'installing') return
  if (ready) return applyUpdate()
  become('checking')
  try {
    if (!registration) throw new Error('This browser keeps no installed version.')
    await registration.update()
    const worker = registration.installing ?? registration.waiting
    if (ready) return applyUpdate()
    if (!worker) return become('newest')
    become('installing')
    // Taking control reloads the page, see below. Only a failed download has to be reported here.
    worker.addEventListener('statechange', () => worker.state === 'redundant' && !ready && become('failed'))
  } catch {
    become('failed')
  }
}

/** Something half written would be lost in a reload. */
const busy = () => document.querySelector('dialog[open]') !== null || !!document.activeElement?.matches('input, textarea, select')

export function keepUpdated() {
  if (sessionStorage.getItem(ASKED)) {
    sessionStorage.removeItem(ASKED)
    state = 'updated'
  }
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  let touched = false
  for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => (touched = true), { capture: true })
  // The very first installation also takes control, but it brings nothing new.
  let had = navigator.serviceWorker.controller !== null
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) {
      had = true
      return
    }
    ready = true
    if (state === 'checking' || state === 'installing') return applyUpdate()
    if (!touched && !busy()) return location.reload()
    tell()
  })
  navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((r) => {
      registration = r
      // Registering again does not look for a new version, and browsers can leave that for later.
      return look()
    })
    .catch(() => undefined)
  // An app on the home screen is often resumed without being loaded again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (ready && !busy()) return location.reload()
    touched = false
    void look()
  })
  addEventListener('online', () => void look())
  setInterval(() => void look(), 30 * 60_000)
}
