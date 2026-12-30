/* Keeps a copy of the app on the device so it opens without a connection.
   Change VERSION whenever any file changes, and phones pick up the update the next time they open the app. */
const VERSION = '6';
const CACHE = 'habit-tracker-' + VERSION;
const FILES = ['style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png'];
const fresh = (f) => new Request(f, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILES.map(fresh));
    /* The styles go inside the saved page, so the first screen needs one file and not two. */
    const page = await fetch(fresh('index.html'));
    if (!page.ok) throw new Error('page');
    const css = await (await c.match('style.css')).text();
    const html = (await page.text()).replace('<link rel="stylesheet" href="style.css">', () => '<style>' + css + '</style>');
    await c.put('index.html', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  /* Other sites on the same github.io address keep their own caches. */
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('habit-tracker-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
