// Guarda la página en el teléfono para que abra sin internet.
const CACHE = 'mis-vales-v5';
const ARCHIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'lector.js', 'lib/pdf.min.mjs', 'lib/pdf.worker.min.mjs', 'lib/jspdf.umd.min.js', 'recibos.js', 'manifest.json', 'icono.svg', 'icono-180.png', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
// Primero la red (para recibir mejoras); si no hay internet, lo guardado.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); return r; }).catch(() => caches.match(e.request)));
});
