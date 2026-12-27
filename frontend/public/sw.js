// Makes the app open offline with the last saved score and scorecard, and shows wicket alerts.
const CACHE = 'krikbuzz-v3';
const SAVED_API = ['/api/matches', '/api/matches/demo/scorecard'];
// The scorecards of other matches are saved when they are opened.
const isSaved = (path) => path === '/api/matches' || /^\/api\/matches\/[^/]+\/scorecard$/.test(path);

async function saveApp() {
  const cache = await caches.open(CACHE);
  const page = await fetch('/', { cache: 'no-store' });
  const html = await page.clone().text();
  await cache.put('/', page);
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1]);
  // addAll fails if a file is listed twice.
  await cache.addAll([...new Set([...files, ...SAVED_API])]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(saveApp().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(key, response.clone());
    return response;
  } catch (err) {
    const saved = await cache.match(key);
    if (saved) return saved;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') event.respondWith(networkFirst(request, '/'));
  else if (isSaved(url.pathname)) event.respondWith(networkFirst(request, url.pathname));
  else if (!url.pathname.startsWith('/api/')) event.respondWith(cacheFirst(request));
});

self.addEventListener('push', (event) => {
  const { title, body } = event.data.json();
  // The same tag replaces the last alert, so they don't pile up.
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png', tag: 'wicket' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => (windows[0] ? windows[0].focus() : self.clients.openWindow('/'))),
  );
});
