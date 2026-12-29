import { call } from '../lib/api.ts'

/** Messages that arrive while the app is closed. Needs permission, and on an iPhone the app on the home screen. */
export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined'
/** True once the server knows this device. Until then the page shows its own messages. */
let known = false
export const pushOn = () => known

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** Tells the server about this device. Safe to repeat: it also passes on a changed reminder time. */
export async function connectPush(account: string): Promise<boolean> {
  known = false
  if (!canPush() || Notification.permission !== 'granted') return false
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return false
    const r = await call<{ key: string }>('GET', '/push/key', { account })
    if (!r.ok) return false
    const key = bytes(r.data.key)
    let sub = await registration.pushManager.getSubscription()
    const old = sub?.options.applicationServerKey
    if (sub && old && new Uint8Array(old).some((x, i) => x !== key[i])) {
      await sub.unsubscribe()
      sub = null
    }
    sub ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    known = (await call('POST', '/push/device', { account, body: sub.toJSON() })).ok
  } catch {
    // Some browsers have the feature but no message service behind it.
  }
  return known
}
/** Someone who signs out must not get messages here any more. */
export async function disconnectPush(account: string) {
  known = false
  if (!canPush()) return
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
    if (!sub) return
    await call('DELETE', '/push/device', { account, body: { endpoint: sub.endpoint } })
    await sub.unsubscribe()
  } catch {
    // Signing out goes on. The server forgets a device that no longer answers.
  }
}

let waiting = false
/** While the app is in the background, the server keeps the time of the rest. */
export function handOverRest(account: string, at: number | null, url = '/') {
  if (!known || (at === null && !waiting)) return
  waiting = at !== null
  void fetch('/api/push/rest', {
    method: 'POST',
    keepalive: true,
    headers: { 'x-account': account, 'content-type': 'application/json' },
    body: JSON.stringify({ at, url }),
  }).catch(() => {})
}
