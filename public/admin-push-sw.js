// Dedicated Admin-Only Web Push Service Worker (scoped to /admin-push/ so it never interferes with public visitors)
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {};
  try {
    data = event.data.json();
  } catch (_) {
    data = { title: 'Tech Base Axis Alert', body: event.data.text() };
  }

  const title = data.title || 'Tech Base Axis Admin Alert';
  const options = {
    body: data.body || 'New customer activity recorded.',
    icon: '/tab_logo.png',
    badge: '/tab_logo.png',
    tag: data.eventId || ('tba-' + Date.now()),
    renotify: true,
    requireInteraction: true,
    data: {
      url: data.deepLink || '/admin?tab=inquiries',
      eventId: data.eventId || '',
      eventType: data.eventType || ''
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/admin?tab=inquiries';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
