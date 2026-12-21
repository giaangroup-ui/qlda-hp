/* QLDA Hợp Phát – service worker: cài như ứng dụng, mở nhanh, đọc tệp /_blob/<id> từ Firestore qua trang đang mở. */
const VER = 'qlda-hp-v14';   // tăng số này (và số trong version.json) mỗi lần đẩy bản mới
const BASE = new URL(self.registration.scope).pathname;           // ví dụ /qlda-hp/
const SHELL = ['', 'index.html', 'app-shim.js', 'hp-extra.js', 'firebase-config.js', 'manifest.webmanifest', 'vuon.webp', 'app-icons/icon-192.png', 'app-icons/icon-512.png'].map(p => BASE + p);

self.addEventListener('install', e => {
  // tự chuyển sang bản mới ngay khi cài xong; trang đang mở tự tải lại khi người dùng không gõ dở (xem hp-extra.js)
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('message', e => { if (e.data && e.data.kind === 'skip') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER && k !== 'qlda-blob').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function blobFromPage(id) {
  const cache = await caches.open('qlda-blob');
  const key = BASE + '_blob/' + id;
  const hit = await cache.match(key);
  if (hit) return hit;
  const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of cs) {
    const r = await new Promise(res => {
      const ch = new MessageChannel();
      const to = setTimeout(() => res(null), 20000);
      ch.port1.onmessage = ev => { clearTimeout(to); res(ev.data); };
      c.postMessage({ kind: 'blob', id }, [ch.port2]);
    });
    if (r && r.ok) {
      const resp = new Response(r.buf, { headers: { 'Content-Type': r.type, 'Content-Disposition': 'inline; filename*=UTF-8\'\'' + encodeURIComponent(r.name || id), 'Cache-Control': 'private, max-age=31536000' } });
      cache.put(key, resp.clone()).catch(() => {});
      return resp;
    }
  }
  return new Response('<meta charset="utf-8"><p style="font-family:sans-serif;padding:24px">Chưa mở được tệp. Bạn mở app QLDA Hợp Phát và đăng nhập trước, rồi bấm lại vào tệp.</p>', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  if (!u.pathname.startsWith(BASE)) return;
  const rel = u.pathname.slice(BASE.length);
  if (rel.startsWith('_blob/')) { e.respondWith(blobFromPage(decodeURIComponent(rel.slice(6)))); return; }
  if (e.request.mode === 'navigate' || rel === 'index.html' || rel === 'app-shim.js' || rel === 'hp-extra.js' || rel === 'firebase-config.js') {
    // ưu tiên mạng để luôn có bản mới, mất mạng thì dùng bản đã lưu
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VER).then(ca => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match(BASE + 'index.html'))));
    return;
  }
  if (/^(icons|app-icons)\/|\.webp$|\.png$/.test(rel)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(VER).then(ca => ca.put(e.request, c)); return res; })));
  }
});
