// Bibi's Treats Service Worker for Instant PWA Launch & Web Push Notifications
const CACHE_NAME = 'bibi-treats-cache-v7';
const STATIC_ASSETS = [
  '/manifest.json',
  '/icons/bibi-ultra-192-v5.png',
  '/icons/bibi-ultra-512-v5.png',
  '/icons/maskable-icon-512-v5.png',
  '/icons/apple-touch-icon-v5.png'
];

self.addEventListener('install', () => {
  // Activate immediately so Web Push subscription never waits on asset precaching
  self.skipWaiting();
  caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {});
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.url.includes('/api/')) {
    return;
  }

  // Always use Network-First for HTML navigations so new deployments apply immediately
  const isNavigation =
    event.request.mode === 'navigate' ||
    (event.request.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Static assets (icons, hashed JS/CSS): Stale-While-Revalidate
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});

// Web Push Notification Handler (Customer Order Updates)
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {
    title: "Bibi's Treats",
    body: 'สถานะคำสั่งซื้อของคุณมีการอัปเดต',
    icon: '/icons/bibi-ultra-192-v5.png',
    badge: '/icons/bibi-ultra-192-v5.png',
    url: '/tracking',
    tag: 'bibi-order-update',
  };

  try {
    const parsed = event.data.json();
    data = { ...data, ...parsed };
  } catch {
    data.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon || '/icons/bibi-ultra-192-v5.png',
      badge: data.badge || '/icons/bibi-ultra-192-v5.png',
      tag: data.tag || 'bibi-order-update',
      renotify: true,
      data: { url: data.url || '/tracking' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/tracking';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
