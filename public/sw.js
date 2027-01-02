// Service Worker for Persistent Live Class Push Notifications & Instant DP Caching
const CACHE_NAME = 'study-alpha-v22';
const ASSETS_TO_CACHE = [
  '/manifest.json?v=2',
  '/thunder-logo.svg',
  '/apple-touch-icon.png?v=2',
  '/pwa-192x192.png?v=2',
  '/pwa-512x512.png?v=2',
  '/pwa-maskable-192x192.png?v=2',
  '/pwa-maskable-512x512.png?v=2',
  '/aarambh-2-batch-hd.jpg',
  '/mps-poster.avif',
  '/study-material-dp.avif',
  '/lecture-dp.avif',
  '/liquid-glass-videos-dp.avif',
  '/liquid-glass-photos-dp.avif',
  '/notes-dp.avif',
  '/dpp-dp.avif',
  '/test-dp.avif',
  '/module-dp.avif',
  '/acp-dp.avif'
];

// Install Event
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        ASSETS_TO_CACHE.map((url) =>
          cache.add(url).catch(() => {})
        )
      );
    })
  );
});

// Activate Event
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((keys) => {
        return Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        );
      })
    ])
  );
});

// Fetch Event: Cache-First for static folder DP images and public video midframe thumbnails
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept ranged media requests, sitemaps, verification files, or authenticated API calls
  if (
    req.headers.has('range') ||
    req.headers.has('authorization') ||
    /\.xml$/i.test(url.pathname) ||
    url.pathname === '/robots.txt' ||
    /^\/google[a-z0-9]+\.html$/i.test(url.pathname)
  ) {
    return;
  }

  const isStaticDpImage =
    /\.(avif|webp|jpe?g|png|svg)$/i.test(url.pathname) &&
    !url.pathname.startsWith('/api/');

  const isPublicMidframe =
    (url.pathname === '/api/drive/midframe' || url.pathname === '/api/video/midframe') &&
    !url.searchParams.has('ticket');

  if (!isStaticDpImage && !isPublicMidframe) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((networkRes) => {
            if (networkRes && networkRes.ok && networkRes.status === 200) {
              cache.put(req, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});

function resolveSafeSwIcon(rawUrl) {
  if (typeof rawUrl !== 'string') return '/pwa-192x192.png';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return '/pwa-192x192.png';
  if (/\.svg(\?|$)/i.test(trimmed)) return '/pwa-192x192.png';
  if (/^(https?:\/\/|\/)/i.test(trimmed)) return trimmed;
  return '/pwa-192x192.png';
}

function showSwNotificationSafe(title, options) {
  return self.registration.showNotification(title, options).catch(() => {
    const minimalOptions = {
      body: options && options.body ? options.body : 'Tap to open in Study Alpha pro.',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: (options && options.tag) || 'sapro_alert_' + Date.now(),
      data: (options && options.data) || { url: '/' }
    };
    return self.registration.showNotification(title, minimalOptions).catch(() => {});
  });
}

// Push Event: Handle server push notifications
self.addEventListener('push', (event) => {
  let data = {
    title: 'LIVE CLASS ALERT!',
    body: 'A new live class is starting now. Tap to join!',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'live_class_' + Date.now(),
    data: { url: '/' }
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      data.body = event.data.text() || data.body;
    }
  }

  const options = {
    body: data.body,
    icon: resolveSafeSwIcon(data.icon),
    badge: '/pwa-192x192.png',
    tag: data.tag || 'live_class_' + Date.now(),
    requireInteraction: true,
    renotify: true,
    vibrate: [200, 100, 200, 100, 200],
    data: data.data || { url: data.meetUrl || '/' },
    actions: [
      { action: 'open', title: 'Open Lecture' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };

  event.waitUntil(showSwNotificationSafe(data.title, options));
});

// Notification Click Event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  const targetUrl =
    (event.notification.data && (event.notification.data.meetUrl || event.notification.data.url)) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client && client.url) {
          client.focus();
          client.postMessage({
            type: 'LIVE_NOTIFICATION_CLICK',
            payload: { ...(event.notification.data || {}), url: targetUrl }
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

// Message Listener from Main Window for direct persistent notification invocation
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SHOW_NOTIFICATION' && event.data.payload) {
    const { title, body, customImageUrl, meetUrl, classroomUrl, id, materialId } = event.data.payload;
    const isLectureAlert = typeof id === 'string' && (id.startsWith('lecture_') || id.startsWith('lecnotif_'));
    const isWelcomeAlert = typeof id === 'string' && (id.startsWith('sub_ok_') || id.startsWith('welcome_'));
    const options = {
      body: body || 'New study update available! Tap to open.',
      icon: resolveSafeSwIcon(customImageUrl),
      badge: '/pwa-192x192.png',
      tag: id || 'live_class_' + Date.now(),
      requireInteraction: !isWelcomeAlert,
      renotify: true,
      vibrate: [200, 100, 200],
      data: {
        meetUrl: classroomUrl || meetUrl || '/',
        url: classroomUrl || meetUrl || '/',
        id,
        materialId: materialId || undefined
      },
      actions: isWelcomeAlert
        ? [{ action: 'open', title: 'Open App' }]
        : [
            { action: 'open', title: isLectureAlert ? 'Watch Lecture' : 'Join Lecture' },
            { action: 'dismiss', title: 'Dismiss' }
          ]
    };

    event.waitUntil(showSwNotificationSafe(title || 'Study Alpha pro', options));
  }
});
