// Offline-Cache der App-Dateien (keine Daten)
const CACHE = 'finanzanalyse-__VERSION__';
const DATEIEN = ['./', 'index.html', 'style.css', 'mobil.css', 'web.js', 'tresor.js', 'holdings.js', 'kern.js', 'analyse.js', 'charts.js', 'finanzen.js', 'app.js', 'signatur.js', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Netz zuerst (Updates), sonst Cache (offline)
  e.respondWith(fetch(e.request).then((r) => { const k = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, k)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
