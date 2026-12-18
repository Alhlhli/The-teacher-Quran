'use strict';

const SHELL = 'quran-shell-2fe873f0';
const RUNTIME = 'quran-runtime-2fe873f0';
const ESSENTIALS = 'quran-qcf4-core-v1';
const scope = self.registration.scope;

// نأخذ ملفات الإقلاع وإصداراتها من الصفحة نفسها. ملفات السور تُطلب عند القراءة فقط.
async function installShell() {
  const cache = await caches.open(SHELL);
  const index = await fetch('./index.html', { cache: 'no-cache' });
  if (!index.ok) throw new Error('Could not load index.html');
  const html = await index.clone().text();
  const assets = new Set(['./js/tasmi-follow.js?v=3.7.5','./js/tasmi-rules.js?v=3.6.6','./js/tasmi-v4.js?v=3.7.5','./js/tasmi-feedback.js?v=3.6.6']);
  for (const [, src] of html.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)="([^"]+)"/gi)) {
    const url = new URL(src, scope);
    if (url.href.startsWith(scope) && !url.pathname.endsWith('/js/measure.js')) assets.add(url.href);
  }
  await Promise.all([...assets].map(url => cache.add(url)));
  await cache.put('./index.html', index);
  await cache.add('./sound/minshawi/001.mp3').catch(() => {});
  await self.skipWaiting();
}

self.addEventListener('install', event => event.waitUntil(installShell()));

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name =>
      /^quran-(shell|runtime)-/.test(name) && ![SHELL, RUNTIME].includes(name)
    ).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function cachedFirst(request, name) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.status === 200) {
    try {
      const cache = await caches.open(name);
      await cache.put(request, response.clone());
    } catch (error) {
      console.warn('Cache unavailable', error);
    }
  }
  return response;
}

async function navigate(request) {
  try {
    const response = await fetch(request);
    if (response.ok) return response;
    return await caches.match('./index.html', { cacheName: SHELL }) || response;
  } catch (error) {
    const hit = await caches.match('./index.html', { cacheName: SHELL }) || await caches.match('./index.html');
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  // Keep the last working loader offline. Quran Lab manages the signed model in its frame.
  if (['https://web.quranlab.ai/4/loader.js', 'https://web2.quranlab.ai/4/loader.js'].includes(req.url) && req.mode === 'cors') {
    event.respondWith((async () => {
      const cache = await caches.open('quranlab-loader-v4');
      try {
        const res = await fetch(req);
        if (res.ok && /javascript/i.test(res.headers.get('content-type'))) {
          await cache.put(req, res.clone()).catch(() => {});
          return res;
        }
        return await cache.match(req) || res;
      } catch (error) {
        const stored = await cache.match(req);
        if (stored) return stored;
        throw error;
      }
    })());
    return;
  }
  if (req.url.startsWith('https://tilawa.dev/v1/runtime/ort/')) {
    event.respondWith(cachedFirst(req, 'tilawa-runtime-v1'));
    return;
  }
  if (req.destination === 'font' && (req.url.startsWith('https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/')
      || req.url.startsWith(scope + 'Assets/Fonts/tajweed/'))) {
    event.respondWith(cachedFirst(req, ESSENTIALS));
    return;
  }
  if (!req.url.startsWith(scope)) return;
  const url = new URL(req.url);
  if (/\.(mp3|ogg|wav|m4a|webm|mp4)$/i.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    event.respondWith(navigate(req));
    return;
  }
  // يتولى مدير التحميل حفظ الطلبات الصريحة مرة واحدة بنفسه.
  if (req.headers.get('X-Quran-Download') === 'essential') return;
  const isReadingAsset = /\/(?:qcf4\/\d+-[a-f0-9]+\.js|Assets\/Fonts\/(?:QCF4_[^/]+|AmiriQuran\.ttf|MeQuran\.ttf|UthmanNaskh\.woff2))$/.test(url.pathname);
  if (url.pathname.includes('/vendor/tilawa/')) {
    event.respondWith(cachedFirst(req, RUNTIME));
  } else if (isReadingAsset) {
    event.respondWith(cachedFirst(req, ESSENTIALS));
  } else if (url.searchParams.has('v') || /\/(?:tafsir|Assets)\//.test(url.pathname) || !/\.(?:m?js|css|html)$/i.test(url.pathname)) {
    event.respondWith(cachedFirst(req, RUNTIME));
  } else {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
  }
});
