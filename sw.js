const CACHE_NAME = 'foyer-rural-cache-v8.27';
const ASSETS = [
  '/',
  '/index.html?v=8.27',
  '/index.css?v=8.27',
  '/app.js?v=8.27',
  '/lucide.min.js?v=8.27',
  '/logo-sm.png?v=8.27',
  '/logo-192.png?v=8.27',
  '/logo.png?v=8.27'
];

// Install Event
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// Activate Event
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.map(key => {
          if (key !== CACHE_NAME) {
            console.log('Service Worker: Clearing Old Cache', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event (Network-First for navigation documents, Stale-While-Revalidate for assets)
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.includes('/__/firebase/') || e.request.url.includes('googleapis.com') || e.request.url.includes('supabase.co')) {
    return;
  }
  
  // Navigation / HTML document requests: Network First with cache fallback
  if (e.request.mode === 'navigate' || e.request.destination === 'document') {
    e.respondWith(
      fetch(e.request)
        .then(response => {
          const rc = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(e.request, rc));
          return response;
        })
        .catch(() => {
          return caches.match(e.request).then(cached => cached || caches.match('/index.html?v=8.26'));
        })
    );
    return;
  }
  
  // Other static assets: Network First with Cache Fallback for guaranteed freshness
  e.respondWith(
    fetch(e.request)
      .then(response => {
        if (response.status === 200) {
          const rc = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(e.request, rc));
        }
        return response;
      })
      .catch(() => {
        return caches.match(e.request);
      })
  );
});
