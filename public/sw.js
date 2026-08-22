const CACHE_NAME = 'entrain-shell-v6-live';
const REQUIRED = [
  '/manifest.webmanifest', '/audio/sawtooth-processor.js',
  '/audio/brown-noise-processor.js',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png',
  '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png'
];
const FALLBACK_MODULES = [
  '/src/main.js', '/src/styles.css', '/src/app/app.js', '/src/app/routes.js',
  '/src/domain/protocol.js', '/src/audio/engine.js', '/src/audio/sawtooth.js',
  '/src/audio/brown-noise.js', '/src/audio/focus-engine.js',
  '/src/lab/statistics.js', '/src/lab/omission.js',
  '/src/pwa/register.js', '/src/pwa/wakeLock.js',
  '/src/ui/views.js', '/src/ui/liquid-field.js', '/src/ui/noise-trace.js',
  '/src/accessibility/preferences.js'
];

async function cacheIfAvailable(cache, url) {
  try {
    const response = await fetch(new Request(url, { cache: 'no-store' }));
    if (response.ok) await cache.put(url, response);
  } catch {
    // Optional compatibility asset. Required app-shell failures are caught by
    // the index fetch below and surfaced as a failed install.
  }
}

async function installShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(REQUIRED.map(async url => {
    const response = await fetch(new Request(url, { cache: 'no-store' }));
    if (!response.ok) throw new Error(`Unable to fetch required asset: ${url}`);
    await cache.put(url, response);
  }));
  const indexResponse = await fetch(new Request('/index.html', { cache: 'no-store' }));
  if (!indexResponse.ok) throw new Error('Unable to fetch application shell');
  const html = await indexResponse.clone().text();
  await cache.put('/index.html', indexResponse.clone());
  await cache.put('/', indexResponse.clone());

  const discovered = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)["#?]/g)].map(match => match[1]).filter(Boolean);
  await Promise.all([...new Set([...discovered, ...FALLBACK_MODULES])].map(url => cacheIfAvailable(cache, url)));
}

self.addEventListener('install', event => {
  event.waitUntil(installShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      try {
        // Always ask Render for the current response first. The Cache API is
        // only an offline fallback, so a deployed shell or asset cannot stay
        // authoritative merely because this PWA saw it once before.
        const liveRequest = new Request(event.request, { cache: 'no-store' });
        const response = await fetch(liveRequest);
        if (response?.ok && url.pathname !== '/sw.js') {
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, response.clone())));
        }
        return response;
      } catch {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return (await caches.match('/index.html')) ?? (await caches.match('/')) ?? Response.error();
        }
        return Response.error();
      }
    })()
  );
});
