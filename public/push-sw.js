/* Part of the service worker: shows messages that arrive while the app is closed, and opens the right page. */
self.addEventListener('push', (event) => {
  let m = {}
  try {
    m = event.data.json()
  } catch {
    // An unreadable message still has to show something, or the browser takes the permission away.
  }
  event.waitUntil(
    self.registration.showNotification(m.title || 'Vigro', {
      body: m.body || 'Open the app.',
      tag: m.tag || 'vigro',
      icon: '/icon-192.png',
      data: { url: m.url || '/' },
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (open) => {
      const page = open[0]
      if (!page) return self.clients.openWindow(url.href)
      await page.focus()
      page.postMessage({ go: url.pathname })
    }),
  )
})
