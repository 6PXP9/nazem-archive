'use strict';

// أرشيف ناظم الغزالي — Service Worker v13
// القشرة الأساسية: Network-first للصفحات، وStale-while-revalidate للأصول.
const VERSION = 'v13.0.0';
const SHELL_CACHE = `nazem-shell-${VERSION}`;
const RUNTIME_CACHE = `nazem-runtime-${VERSION}`;
const SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-maskable.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];
const STATIC_EXT = /\.(?:css|js|mjs|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|otf|webmanifest)$/i;
const AUDIO_EXT = /\.(?:mp3|wav|ogg|m4a|flac|aac|opus|weba)$/i;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const controlledWindows = await self.clients.matchAll({ type: 'window' });
    const cache = await caches.open(SHELL_CACHE);

    // لا نعتبر تثبيت القشرة ناجحاً إذا تعذر حفظ الصفحة الأساسية.
    await cache.addAll(['./', './index.html', './manifest.webmanifest']);

    // الأيقونات اختيارية؛ تعذر تنزيل واحدة منها لا يمنع تثبيت التطبيق.
    await Promise.all(SHELL_FILES.slice(3).map(path =>
      cache.add(path).catch(error => console.warn('[SW] Optional asset skipped:', path, error))
    ));

    // أول تثبيت يُفعّل مباشرة. التحديثات اللاحقة تنتظر موافقة المستخدم من الشريط.
    if (!controlledWindows.length) await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('nazem-shell-') || key.startsWith('nazem-runtime-') || key.startsWith('nazem-archive-v') || key.startsWith('nazem-static-'))
      .filter(key => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function putInRuntimeCache(request, response) {
  if (!response || !response.ok || response.type === 'opaque') return;
  const cache = await caches.open(RUNTIME_CACHE);
  await cache.put(request, response.clone());
  const keys = await cache.keys();
  // حدّ أقصى لحجم الكاش التشغيلي حتى لا يتضخم مع الوقت.
  if (keys.length > 80) await cache.delete(keys[0]);
}

async function networkFirst(request) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response && response.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      await cache.put('./index.html', response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    return (await caches.match('./index.html')) || (await caches.match('./')) ||
      new Response('لا يوجد اتصال، ولا توجد نسخة محفوظة من الصفحة.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
  } finally {
    clearTimeout(timeout);
  }
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  const networkPromise = fetch(request)
    .then(async response => {
      await putInRuntimeCache(request, response).catch(() => {});
      return response;
    })
    .catch(() => null);
  if (cached) {
    // دع تحديث الكاش يكمل بعد إرسال النسخة المخزنة.
    networkPromise.catch(() => {});
    return cached;
  }
  return (await networkPromise) || new Response('', { status: 504 });
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    await putInRuntimeCache(request, response).catch(() => {});
    return response;
  } catch {
    return new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (AUDIO_EXT.test(url.pathname)) return; // ملفات الصوت تأتي من مجلد المستخدم ولا تُنسخ إلى كاش الموقع.

  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (STATIC_EXT.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  event.respondWith(cacheFirst(request));
});

self.addEventListener('message', event => {
  const message = event.data;
  const type = typeof message === 'string' ? message : message?.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'CLEAR_CACHE') {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith('nazem-')).map(key => caches.delete(key)));
      event.source?.postMessage?.({ type: 'CACHE_CLEARED' });
    })());
  }
});
