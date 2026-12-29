// Service worker — v27.1
// لا يُفعّل التحديث ولا يحذف النسخة السابقة إلا بعد تخزين صفحة التطبيق الأساسية بنجاح.
const CACHE_PREFIX = 'nazem-archive-';
const CACHE = CACHE_PREFIX + 'v27-3';
const CORE_SHELL = ['./index.html'];
const OPTIONAL_SHELL = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Failure here aborts installation, preserving the previously active cache.
    await cache.addAll(CORE_SHELL);
    // These resources improve installation/appearance but are not required to run offline.
    await Promise.all(OPTIONAL_SHELL.map(async url => {
      try { await cache.add(url); } catch (error) { /* موارد اختيارية */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // اترك طلبات Range للمتصفح حتى لا تتلف مقاطع الصوت/الفيديو الجزئية.
  if (request.headers.has('range')) return;

  const isNavigation = request.mode === 'navigate';
  if (isNavigation) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put('./index.html', response.clone());
        }
        return response;
      } catch (error) {
        return (await caches.match('./index.html')) ||
               (await caches.match('./')) ||
               new Response('التطبيق غير متاح حالياً دون اتصال.', {
                 status: 503,
                 headers: { 'Content-Type': 'text/plain; charset=utf-8' }
               });
      }
    })());
    return;
  }

  // الملفات الثابتة: عرض النسخة المخزنة فوراً مع تحديثها في الخلفية.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    const refresh = fetch(request).then(response => {
      if (response && response.ok && response.type !== 'opaque') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    });
    if (cached) {
      refresh.catch(() => {});
      return cached;
    }
    try { return await refresh; }
    catch (error) {
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
