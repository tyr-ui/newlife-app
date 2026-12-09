import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  define: { __NEWLIFE_BUILD__: JSON.stringify(/^[0-9a-f]{40}$/i.test(process.env.GITHUB_SHA??'')?process.env.GITHUB_SHA.slice(0,12):'開発・ローカルビルド') },
  plugins: [
    react(),
    {
      name: 'newlife-app-shell',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle).filter((name) => /\.(?:js|css)$/.test(name)).sort();
        const hash = createHash('sha256').update(assets.join('\n'));
        for (const file of ['index.html', 'public/manifest.webmanifest', 'public/icon-180.png', 'public/icon-192.png', 'public/icon-512.png']) {
          hash.update(readFileSync(file));
        }
        const version = hash.digest('hex').slice(0, 16);
        const shell = ['/', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png', ...assets.map((name) => '/' + name)];
        this.emitFile({
          type: 'asset', fileName: 'sw.js',
          source: `
const cacheName = 'newlife-shell-${version}';
const shell = ${JSON.stringify(shell)};
const paths = new Set(shell);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter(
    (key) => key.startsWith('newlife-shell-') && key !== cacheName,
  ).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search
      || !paths.has(url.pathname) || (url.pathname === '/' && event.request.mode !== 'navigate')) return;
  event.respondWith(caches.open(cacheName).then(async (cache) => {
    if (url.pathname === '/') {
      // Keep HTML and its hashed assets on the same installed version.
      return (await cache.match('/')) ?? fetch(event.request);
    }
    return (await cache.match(url.pathname)) ?? fetch(event.request);
  }));
});
`,
        });
      },
    },
  ],
});
