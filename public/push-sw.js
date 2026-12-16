// Notifications, loaded into the app's service worker (see vite.config.ts, workbox.importScripts).
// The server sends {title, body, url}, encrypted for this phone; iOS needs every push shown.
self.addEventListener('push', event => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(msg.title || 'Two Pins', {
    body: msg.body || '', icon: '/pwa-192x192.png', badge: '/pwa-64x64.png', data: { url: msg.url || '/' },
  }));
});

// Tapping one opens the app (or brings it to the front); it loads the latest on its own.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
