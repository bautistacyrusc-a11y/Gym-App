import { useSyncExternalStore } from 'react'

/** Chrome offers the install once, early, and only through this event. Safari has no such offer. */
interface Offer extends Event {
  prompt: () => Promise<{ outcome: string }>
}
let offer: Offer | null = null
const listeners = new Set<() => void>()
const set = (o: Offer | null) => {
  offer = o
  for (const l of listeners) l()
}
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  set(e as Offer)
})
addEventListener('appinstalled', () => set(null))

export const installed = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** Opens the browser's own install question, when it has one. */
export function useInstall(): (() => Promise<void>) | null {
  const o = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => offer,
  )
  return (
    o &&
    (async () => {
      await o.prompt()
      // An offer works once.
      set(null)
    })
  )
}
