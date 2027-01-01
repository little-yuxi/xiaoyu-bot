const CACHE = 'xiaoyu-bot-console-v25';
const SHELL = [
  '/console/',
  '/console/console.css',
  '/console/console.js',
  '/console/uqr.mjs',
  '/console/manifest.webmanifest',
  '/console/icons/icon-192.png',
  '/console/icons/icon-512.png',
  '/console/icons/apple-touch-icon.png',
  '/console/icons/avatar.jpg',
  '/console/icons/fanfan/archive.svg',
  '/console/icons/fanfan/cat-bell.svg',
  '/console/icons/fanfan/cat-chat.svg',
  '/console/icons/fanfan/cat-face.svg',
  '/console/icons/fanfan/cat-fire.svg',
  '/console/icons/fanfan/cat-notebook.svg',
  '/console/icons/fanfan/cat-puzzle.svg',
  '/console/icons/fanfan/cat-robot.svg',
  '/console/icons/fanfan/cat-sleep.svg',
  '/console/icons/fanfan/cat-sparkles.svg',
  '/console/icons/fanfan/error.svg',
  '/console/icons/fanfan/pause.svg',
  '/console/icons/fanfan/refresh.svg',
  '/console/icons/fanfan/warning.svg',
  '/console/hero-bg.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/console/')) return;
  if (url.pathname === '/console/sw.js') return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response && response.ok && (response.type === 'basic' || response.type === 'default')) {
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await cache.match('/console/');
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
