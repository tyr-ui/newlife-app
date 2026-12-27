// Build the production shell worker. Keep version identity tied to the asset list and this source.
export function renderShellWorker(version,shell){
 return String.raw`
const cacheName = 'newlife-shell-${version}';
const shell = ${JSON.stringify(shell)};
const paths = new Set(shell);
const prefix = 'newlife-shell-';
const retentionPath = '/__newlife-retained-shells-v1';
const maxShellCaches = 4;
const freshClients = new Set();
const shellKeys = async () => (await caches.keys()).filter(key => key.startsWith(prefix));
const pendingWorker = () => Boolean(self.registration.installing || self.registration.waiting);
const isHashAsset = path => /^\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css)$/.test(path);
let cleanup;

async function cleanupRetained() {
  // Never infer a document's version from its current controller. A late old
  // document may already be controlled by this new worker.
  if (pendingWorker()) return;
  const stored = await caches.match(retentionPath, { cacheName });
  if (!stored) return;
  const keys = await stored.json();
  if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string' ||
      !key.startsWith(prefix) || key === cacheName)) return;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const liveIds = new Set(windows.map(client => client.id));
  for (const id of freshClients) if (!liveIds.has(id)) freshClients.delete(id);
  if (windows.some(client => !freshClients.has(client.id)) || pendingWorker()) return;
  // Only the activation-time snapshot is eligible, never a later install.
  // If a new install starts, defer cleanup; it can reuse a previous version.
  for (const key of keys) {
    if (pendingWorker()) return;
    await caches.delete(key);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    let created = false;
    try {
      const keys = await shellKeys();
      const exists = keys.includes(cacheName);
      // One migration from legacy workers may already have orphan caches.
      // Once a managed version is active, cap further candidate shells.
      if (!exists && keys.length >= maxShellCaches &&
          (await Promise.all(keys.map(key => caches.match(retentionPath, { cacheName: key })))).some(Boolean)) {
        throw Error('Retained app shells require safe cleanup');
      }
      created = !exists;
      const cache = await caches.open(cacheName);
      await cache.addAll(shell);
      if (!(await caches.has(cacheName))) throw Error('App shell was removed during installation');
    } catch (error) {
      if (created) { try { await caches.delete(cacheName); } catch {} }
      throw error;
    }
  })());
});

// Explicit request only. Do not activate while another window might contain a draft.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'newlife-shell-ready-v1') {
    // Only documents whose HTML was actually served by this worker can authorize
    // cleanup. A new controller or an unauthenticated message alone is not proof.
    if (!freshClients.has(event.source?.id)) return;
    if (!cleanup) cleanup = cleanupRetained().catch(() => {}).finally(() => { cleanup = undefined; });
    event.waitUntil(cleanup);
    return;
  }
  if (event.data?.type !== 'newlife-activate-update-v1' || !event.ports[0]) return;
  const port = event.ports[0];
  event.waitUntil((async () => {
    try {
      // Keep the staged candidate available for normal activation after closing
      // all app windows, instead of deleting a shell that might still be in use.
      const keys = await shellKeys();
      if (keys.length >= maxShellCaches &&
          (await Promise.all(keys.map(key => caches.match(retentionPath, { cacheName: key })))).some(Boolean)) {
        port.postMessage({ type: 'newlife-update-capacity' }); return;
      }
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.length !== 1 || windows[0].id !== event.source?.id) {
        port.postMessage({ type: 'newlife-update-blocked' }); return;
      }
      port.postMessage({ type: 'newlife-update-accepted' });
      await self.skipWaiting();
    } catch { port.postMessage({ type: 'newlife-update-failed' }); }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // A client can open after the final explicit-update client check. Retain its
    // assets unless every live window is known to have our current HTML.
    // Metadata/cleanup failures must not prevent activation or delete more data.
    try {
      const before = pendingWorker() ? [] : (await shellKeys()).filter(key => key !== cacheName);
      const retained = pendingWorker() ? [] : before;
      const cache = await caches.open(cacheName);
      await cache.put(retentionPath, new Response(JSON.stringify(retained), {
        headers: { 'Content-Type': 'application/json' },
      }));
      await cleanupRetained();
    } catch {}
    await self.clients.claim();
  })());
});

async function oldHashResponse(url) {
  for (const key of await shellKeys()) {
    if (key === cacheName) continue;
    const response = await caches.match(url.pathname, { cacheName: key });
    if (!response?.ok) continue;
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    // A Hosting rewrite may have returned HTML for a missing asset. Never
    // serve that as an old script or stylesheet, even if its name looks hashed.
    if (url.pathname.endsWith('.css') ? type === 'text/css' :
        /^(?:application|text)\/(?:javascript|ecmascript)$/.test(type)) return response;
  }
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search ||
      (url.pathname === '/' && event.request.mode !== 'navigate')) return;
  const known = paths.has(url.pathname);
  const hashAsset = event.request.mode !== 'navigate' && isHashAsset(url.pathname);
  if (!known && !hashAsset) return;
  event.respondWith((async () => {
    if (known) {
      const response = await caches.match(url.pathname, { cacheName });
      if (response) {
        if (url.pathname === '/' && event.resultingClientId) freshClients.add(event.resultingClientId);
        return response;
      }
    }
    if (hashAsset) {
      try {
        const retained = await oldHashResponse(url);
        if (retained) return retained;
      } catch {}
    }
    // Non-hashed paths and navigations never fall back to prior shells.
    return fetch(event.request);
  })());
});

// Web Push (FCM) for ToDo due dates. iOS revokes permission if a push does
// not show a notification, so always display one, even for unknown payloads.
self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { payload = {}; }
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || '新生活ノート';
  event.waitUntil(self.registration.showNotification(title, {
    body: notification.body || data.body || '今日のToDoがあります。',
    icon: notification.icon || '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || notification.tag || 'newlife-todo',
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) { await existing.focus(); return; }
    await self.clients.openWindow(target);
  })());
});

`;
}
