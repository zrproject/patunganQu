const CACHE = 'patunganqu-v1';
const HOSTS = [self.location.host, 'cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Internet dulu, cache dipakai saat offline
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !HOSTS.includes(new URL(r.url).host)) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok || res.type === 'opaque') {
      const salin = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(r, salin)));
    }
    return res;
  }).catch(async () => (await caches.match(r)) || Response.error()));
});
