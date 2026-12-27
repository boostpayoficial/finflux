const CACHE_NAME = 'finflux-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/logo.webp',
  '/icon-192.png',
  '/icon-512.png',
  '/badge-96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('finflux-shell-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never cache API calls or non-GET requests (prevents cross-account data leaks!)
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) {
    return;
  }

  // Only handle same-origin static assets; let HuggingFace/ONNX model CDN cache be managed by Transformers.js
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first for navigation / HTML so app updates apply immediately
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Stale-while-revalidate for static assets (JS/CSS/images)
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

// Real background Web Push event (works even when app is closed & phone is locked)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'FinFlux',
    body: 'Registre seus gastos e entradas por áudio.',
    tag: 'finflux-push',
    url: '/',
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag || 'finflux-push',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      renotify: true,
      data: { url: payload.url || '/' },
    })
  );
});

// Notification click handler: focuses existing window or opens target URL
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          if (targetUrl !== '/' && 'navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

// Allow client app to display rich PWA notifications through the Service Worker
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SHOW_REMINDER' && event.data?.payload) {
    const { title, body, tag } = event.data.payload;
    self.registration.showNotification(title, {
      body,
      tag: tag || 'finflux-reminder',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      renotify: true,
    }).catch(() => {});
  }
});
