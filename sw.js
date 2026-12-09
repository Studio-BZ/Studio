const C = 'studio-v10';
const FILES = ['./', 'index.html', 'app.js', 'config.js', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.searchParams.has('ping')) return;   // test de connexion : jamais depuis le cache
  const same = u.origin === location.origin;
  const firebase = u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/');   // pour démarrer hors ligne
  if (!same && !firebase) return;
  // Réseau d'abord (mises à jour automatiques), cache si hors ligne
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request).then(m => m || Response.error())));
});
