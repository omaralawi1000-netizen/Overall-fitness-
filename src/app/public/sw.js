/* Aven's service worker: the app opens from the phone, online or not. It stays under the `a2` name because the site's
   address is shared with another app that cleans up anything called `aven…`.
   - the page itself: the network first (a new version shows on the next open), the saved copy when there is no network;
   - hashed files (assets/…): saved once, never asked for again (their names change when they change);
   - the photo, fonts and icons: the saved copy at once, refreshed in the background.
   It never reloads a page. The first worker takes over at once; an update waits until every Aven tab is closed. */
const CACHE = 'a2-app-2';
const workoutPage = self.registration.scope;
const coachPage = new URL('coach.html', workoutPage).href;
// Either entry point can be the athlete's only online visit. Install both before taking control.
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const assets = new Set(), extras = new Set(['./mask.png']);
  await Promise.all([workoutPage, coachPage].map(async (url) => {
    const page = await fetch(url, { cache: 'reload' });
    if (!page.ok) throw new Error('Could not cache ' + url);
    const html = await page.clone().text();
    for (const [, path] of html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) {
      (/\.(?:js|css)$/.test(path) ? assets : extras).add(new URL(path, url).href);
    }
    await cache.put(url, page);
  }));
  await Promise.all([...assets].map(async (url) => {
    await cache.add(url);
    if (!url.endsWith('.js')) return;
    // The workout's 3D stage is a relative dynamic import in the built script.
    const js = await (await cache.match(url)).text();
    const imports = [...js.matchAll(/\bimport\(["'](\.\/[\w.-]+\.js)["']\)/g)];
    await Promise.all(imports.map(([, path]) => cache.add(new URL(path, url).href)));
  }));
  await Promise.all([...extras].map((url) => cache.add(url).catch(() => {})));
  if (!self.registration.active) self.skipWaiting(); // only the very first worker takes over at once; an update waits for the tabs to close
})()));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim().then(() => caches.keys()).then((ks) => Promise.all(ks.filter((k) => k.startsWith('a2-app-') && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const put = (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (req.mode === 'navigate') {
    const fallback = url.pathname === new URL(coachPage).pathname ? coachPage : workoutPage;
    e.respondWith(fetch(req).then(put).catch(async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(req, { ignoreSearch: true }) || cache.match(fallback);
    }));
    return;
  }
  if (url.pathname.includes('/assets/')) { e.respondWith(caches.match(req).then((r) => r || fetch(req).then(put))); return; }
  e.respondWith(caches.match(req).then((r) => { const net = fetch(req).then(put).catch(() => r); return r || net; }));
});
