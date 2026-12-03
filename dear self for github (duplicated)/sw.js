const CACHE_NAME = 'dearself-gh-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/styles.css',
  './assets/mira.css',
  './assets/icons/icon.svg',
  './assets/js/app.js',
  './assets/js/store.js',
  './assets/js/ui.js',
  './assets/js/cats.js',
  './assets/js/charts.js',
  './assets/js/calemoji.js',
  './assets/js/daterange.js',
  './assets/js/noteimg.js',
  './assets/js/mira/index.js',
  './assets/js/mira/config.js',
  './assets/js/mira/ai.js',
  './assets/js/mira/actions.js',
  './assets/js/mira/curriculum.js',
  './assets/js/mira/parser.js',
  './assets/js/mira/records.js',
  './assets/js/mira/settings.js',
  './assets/js/mira/speech.js',
  './assets/js/mira/ui.js',
  './assets/js/views/dashboard.js',
  './assets/js/views/tasks.js',
  './assets/js/views/habits.js',
  './assets/js/views/learning.js',
  './assets/js/views/calendar.js',
  './assets/js/views/goals.js',
  './assets/js/views/finance.js',
  './assets/js/views/analytics.js',
  './assets/js/views/period.js',
  './assets/js/views/notes.js',
  './assets/js/views/settings.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
