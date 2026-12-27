const OFFLINE_URL = '/cevrimdisi.html';
const CACHE = 'neyebinsem-offline-v5';
const PRIVATE_PATH = /^\/(api|foto|hesabim|yonetim|mesajlar|giris|ilan-ver|davet|garaj|favoriler|bildirimler|karsilastir|oylama|pasaport-devir)(\/|$)/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || PRIVATE_PATH.test(url.pathname)) return;
  event.respondWith(
    fetch(request).catch(async () =>
      (await caches.match(OFFLINE_URL)) ||
      new Response('İnternet bağlantısı yok. Bağlantını kontrol edip sayfayı yenile.', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      })
    )
  );
});

// Anlık araç eşleşme bildirimi ("Evet! İstediğiniz araç şu an ilanlarda")
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Evet! İstediğiniz araç şu an ilanlarda',
    body: 'Kriterlerine uygun yeni bir taşıt ilana girdi. Hemen incelemek için dokun.',
    url: '/bildirimler',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title ? parsed.title : payload.title,
          body: typeof parsed.body === 'string' && parsed.body ? parsed.body : payload.body,
          url: typeof parsed.url === 'string' && /^\/(?![/\\])/.test(parsed.url) ? parsed.url : '/bildirimler',
        };
      }
    }
  } catch {
    /* metin/boş push gelirse varsayılan mesaj gösterilir */
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/gorsel/logo.webp',
      badge: '/gorsel/logo.webp',
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = event.notification && event.notification.data && event.notification.data.url;
  const safePath = typeof raw === 'string' && /^\/(?![/\\])/.test(raw) ? raw : '/bildirimler';
  const targetUrl = new URL(safePath, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === targetUrl && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
