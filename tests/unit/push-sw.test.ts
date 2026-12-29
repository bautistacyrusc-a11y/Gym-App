import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

type Handler = (e: object) => void
function load(open: object[] = []) {
  const on: Record<string, Handler> = {}
  const showNotification = vi.fn(() => Promise.resolve())
  const openWindow = vi.fn(() => Promise.resolve())
  const self = {
    addEventListener: (name: string, f: Handler) => (on[name] = f),
    registration: { showNotification },
    location: { origin: 'https://app.example' },
    clients: { matchAll: () => Promise.resolve(open), openWindow },
  }
  runInNewContext(readFileSync('public/push-sw.js', 'utf8'), { self, URL })
  const fire = async (name: string, event: object) => {
    let work: Promise<unknown> | undefined
    on[name]!({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) })
    await work
  }
  return { fire, showNotification, openWindow }
}
const tap = (url: string) => ({ notification: { close: () => {}, data: { url } } })

it('shows a message, also when it cannot be read', async () => {
  const { fire, showNotification } = load()
  await fire('push', { data: { json: () => ({ title: 'Rest is over', body: 'Go', tag: 't', url: '/workout/1' }) } })
  expect(showNotification).toHaveBeenLastCalledWith(
    'Rest is over',
    expect.objectContaining({ body: 'Go', tag: 't', data: { url: '/workout/1' } }),
  )
  await fire('push', { data: null })
  expect(showNotification).toHaveBeenLastCalledWith('Vigro', expect.anything())
})
it('opens the app on the right page, or brings it to the front', async () => {
  const closed = load()
  await closed.fire('notificationclick', tap('/clips'))
  expect(closed.openWindow).toHaveBeenCalledWith('https://app.example/clips')
  const page = { focus: vi.fn(() => Promise.resolve()), postMessage: vi.fn() }
  const { fire, openWindow } = load([page])
  await fire('notificationclick', tap('/clips'))
  expect(page.postMessage).toHaveBeenCalledWith({ go: '/clips' })
  await fire('notificationclick', tap('https://evil.example/x'))
  expect(page.focus).toHaveBeenCalledTimes(1)
  expect(openWindow).not.toHaveBeenCalled()
})
