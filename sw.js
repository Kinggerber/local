// Service worker Local: сайт открывается и без сети, обновления по кнопке, push-уведомления.
// Версию подставляет сервер (хеш файлов сайта): новая версия — новый кеш.
const VERSION = '__VERSION__';
const CACHE = 'pb-' + VERSION;
const SHELL = ['/', '/i18n.js', '/uiicons.js', '/seasons.js', '/sky.js', '/sound.js', '/gpx.js', '/places.js', '/cards.js', '/cities.js', '/windows.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
// это всегда живые данные: не кешируем
const LIVE = /^\/(api|auth|ws|healthz|metrics|sw\.js)(\/|$)/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pb-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
// страница просит включить новую версию (кнопка «Обновить»)
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || LIVE.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    // страница: сначала сеть (свежая версия), без сети — сохранённая
    e.respondWith((async () => {
      try {
        const net = await fetch(req);
        if (net.ok && url.pathname === '/' && !url.searchParams.has('w')) (await caches.open(CACHE)).put('/', net.clone());
        return net;
      } catch {
        return (await caches.match('/', { cacheName: CACHE })) || (await caches.match('/')) || new Response('Нет сети', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }
  // скрипты, картинки, библиотеки: из кеша сразу, в фоне — обновить
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const net = fetch(req).then((r) => { if (r.ok && r.type === 'basic') cache.put(req, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('', { status: 504 });
  })());
});

// ---------- push ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Local', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Local', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png',
    data: { url: typeof d.url === 'string' && d.url.startsWith('/') && !d.url.startsWith('//') ? d.url : '/' },
  }));
});
// нажали на уведомление — открыть сайт (или уже открытую вкладку) на нужном разделе
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((c) => new URL(c.url).origin === self.location.origin && !new URL(c.url).searchParams.has('w'));
    if (tab) { await tab.focus(); return tab.navigate(url).catch(() => tab.postMessage({ type: 'open', url })); }
    return self.clients.openWindow(url);
  })());
});
