const CACHE_NAME = 'expend-v2-shell';
const SHELL_ASSETS = ['./', './index.html', './manifest.json', './icons/expend-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  const pathname = new URL(req.url).pathname;
  // Never cache Firebase Auth handler or mobile OAuth redirect pages
  if (pathname.startsWith('/__/') || pathname === '/mobile-auth.html') return;
  event.respondWith(
    caches.match(req).then((cached) =>
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached || caches.match('./index.html')),
    ),
  );
});
