// EmirFly Hangar (iPhone) : l'app marche sans réseau (fichiers gardés dans le téléphone)
const CACHE = 'emirfly-v55';
const FICHIERS = ['./', './index.html', './carnet_pdf.js', './app.js', './manifest.webmanifest', './icone_180.png', './icone_192.png', './icone_512.png', './logo_rond.png', './emirfly_mot.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;   // v38 : les prévisions Open-Meteo ne passent pas par la copie du téléphone
  // réseau d'abord (pour recevoir les mises à jour), sinon la copie gardée dans le téléphone
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
