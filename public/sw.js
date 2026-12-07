// Shape Volley service worker: shows notifications and opens the right page when one is clicked.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const link = (event.notification.data && event.notification.data.link) || ''
  const target = new URL(self.registration.scope + (link.startsWith('#') ? link : ''), self.location.href).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        await client.focus()
        if ('navigate' in client) return client.navigate(target)
        return
      }
    }
    return self.clients.openWindow(target)
  })())
})
