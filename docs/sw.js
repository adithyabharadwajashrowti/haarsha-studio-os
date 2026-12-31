// Studio OS app: opens fast and still opens with a weak connection. Network first, cached copy as fallback.
// Data never comes from this cache: it always goes to Supabase (and live mode keeps unsaved changes and retries).
const C = 'studio-os-v18';
const SHELL = ['index.html', 'safe-dom.js', 'config.js', 'live.js', 'data.js', 'site-data.js', 'data-extra.js', 'photos.js', 'core.js', 'views1.js', 'views2.js', 'views3.js', 'views4.js', 'practice.js', 'practice2.js', 'meeting.js', 'consult-data.js', 'consultants.js', 'stamp.js', 'chatlink.js', 'housekeeping.js', 'ui.js', 'boot.js', 'theme.js', 'photo-ui.js', 'assistant.js', 'site.js', 'app.js', 'live-ui.js', 'importer.js', 'import-ui.js', 'vendor/supabase-2.119.2.js', 'vendor/pdf-lib-1.17.1.min.js', 'shapes.js', 'records.js', 'net.js', 'pwa.js', 'app.css', 'refine.css',
  'styles.css', 'ui.css', 'theme.css', 'photo.css', 'assistant.css', 'live.css', 'site.css', 'app.webmanifest', 'icons/icon-192.png',
  'inspect.html', 'inspect.js', 'inspect.css', 'inspect.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(() => { })); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k !== C && k.startsWith('studio-os')).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
