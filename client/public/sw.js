// TradeJourn Service Worker for Desktop, Android Chrome, PWA & Phone APK Notifications
// Intentionally avoids fetch caching so live API data and bundles always stay fresh.

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'TradeJourn Reminder';
  const options = {
    body: payload.body || "It's time to journ your trade",
    icon: payload.icon || '/favicon.png?v=2',
    badge: '/favicon-32x32.png?v=2',
    tag: payload.tag || 'tradejourn-daily-reminder',
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: payload.url || '/dashboard?action=add-trade' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/dashboard?action=add-trade';
  const messageType = data.messageType || 'OPEN_ADD_TRADE';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if (typeof client.postMessage === 'function') {
            client.postMessage({ type: messageType, url: targetUrl });
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
