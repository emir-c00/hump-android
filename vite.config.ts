import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

/** public/ altındaki dosyaları (ikonlar, manifest) göreli yollarla listeler. */
function listPublicFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return listPublicFiles(full, root);
    return [relative(root, full).split('\\').join('/')];
  });
}

/**
 * Bağımlılıksız küçük PWA eklentisi.
 * Build sonunda üretilen tüm dosyaları (hash'li JS/CSS, fontlar, ikonlar) önbelleğe
 * alan bir service worker (sw.js) yazar; uygulama ilk açılıştan sonra çevrimdışı çalışır.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'denge-offline-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = listPublicFiles(join(process.cwd(), 'public')).filter((f) => f !== 'sw.js');
      const assets = Array.from(new Set(['./', ...built, ...publicFiles]));
      const version = createHash('sha256').update(assets.join('|')).digest('hex').slice(0, 10);
      const source = `/* Denge service worker — otomatik üretildi */
const CACHE = 'denge-${version}';
const ASSETS = ${JSON.stringify(assets)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('denge-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Sayfa gezintisi: önce ağ, çevrimdışıysa önbellekteki index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./', copy));
          return response;
        })
        .catch(() => caches.match('./').then((hit) => hit || caches.match('index.html')))
    );
    return;
  }

  // Statik dosyalar: önce önbellek, yoksa ağdan alıp önbelleğe yaz
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Göreli taban yol: uygulama herhangi bir alt dizinde (GitHub Pages vb.) çalışır
  base: './',
  plugins: [react(), tailwindcss(), offlineServiceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0'),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
});
