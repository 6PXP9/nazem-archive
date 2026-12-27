// Service worker — v21
// لا يحذف إلا النسخ القديمة التابعة لهذا التطبيق، ولا يلمس مخازن مواقع أخرى.
const CACHE_PREFIX = 'nazem-archive-';
const CACHE = CACHE_PREFIX + 'v21';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async url => {
      try { await cache.add(url); } catch (error) { /* بعض الأيقونات اختيارية */ }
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
    const network = fetch(request);
    // التحديث يُحفظ في الخلفية حتى لو عُرضت النسخة المخزنة أولاً
    event.waitUntil(network.then(response => {
      if (!response || !response.ok) return;
      const copy = response.clone();
      return caches.open(CACHE).then(cache => cache.put('./index.html', copy));
    }).catch(() => {}));
    event.respondWith((async () => {
      const cached = (await caches.match('./index.html')) || (await caches.match('./'));
      if (!cached) {
        return network.catch(() => new Response('التطبيق غير متاح حالياً دون اتصال.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        }));
      }
      // مع إشارة ضعيفة لا ننتظر الشبكة أكثر من ثانيتين ونصف
      return Promise.race([
        network.then(response => response.ok ? response : cached, () => cached),
        new Promise(resolve => setTimeout(resolve, 2500, cached))
      ]);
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
