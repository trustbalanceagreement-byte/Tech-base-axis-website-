/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyB8or3ZTFZ3cJcEZxd1Mkwc6KzVdKfKW0w",
  authDomain: "my-portfolio-website-d9419.firebaseapp.com",
  projectId: "my-portfolio-website-d9419",
  storageBucket: "my-portfolio-website-d9419.firebasestorage.app",
  messagingSenderId: "255850470009",
  appId: "1:255850470009:web:a5462ac66b3b35284dd2a8",
  measurementId: "G-5ZNTBQ0XX8"
});

const messaging = firebase.messaging();

// Background push notification handler (fires when website tab is closed or in background)
messaging.onBackgroundMessage((payload) => {
  const data = payload?.data || {};
  const notif = payload?.notification || {};

  const title = notif.title || data.title || 'Tech Base Axis Alert';
  const body = notif.body || data.body || 'New activity in your Admin Panel.';
  const tag = data.idempotencyKey || data.referenceId || `tba-fcm-${Date.now()}`;
  const icon = notif.icon || data.icon || '/tab_logo.png';
  const badge = '/favicon.png';

  const options = {
    body,
    icon,
    badge,
    tag,
    renotify: false,
    requireInteraction: true,
    data: {
      ...data,
      deepLink: data.deepLink || '/admin?tab=inquiries',
      timestamp: data.timestamp || new Date().toISOString()
    }
  };

  return self.registration.showNotification(title, options);
});

// Notification click handler: focuses existing window or opens Admin Panel deep link
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification?.data || {};
  const rawLink = data.deepLink || data.url || '/admin?tab=inquiries';
  let targetUrl = '/admin?tab=inquiries';

  try {
    const parsed = new URL(rawLink, self.location.origin);
    targetUrl = parsed.pathname + parsed.search + parsed.hash;
  } catch (_) {
    targetUrl = '/admin?tab=inquiries';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'FCM_NOTIFICATION_CLICK',
            deepLink: targetUrl,
            data
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
