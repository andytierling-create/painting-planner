// Lets the app open without a connection. Online, the newest files are used; after 3 seconds it falls back to the saved copy.
const CACHE = 'planner-1';
const FILES = ['./', 'style.css', 'app.js', 'mix.js', 'image.js', 'store.js', 'spectral.js', 'font.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('planner-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!saved) return net;
    net.catch(() => {});
    return Promise.race([net, new Promise(r => setTimeout(r, 3000, saved))]).catch(() => saved);
  })());
});
