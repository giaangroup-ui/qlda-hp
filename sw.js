/* QLDA Hợp Phát – service worker: cài như ứng dụng, mở nhanh, đọc tệp /_blob/<id> từ Firestore qua trang đang mở. */
const VER = 'qlda-hp-v83';   // tăng số này (và số trong version.json) mỗi lần đẩy bản mới
const BASE = new URL(self.registration.scope).pathname;           // ví dụ /qlda-hp/
const SHELL = ['', 'index.html', 'app-shim.js', 'hp-voice.js', 'hp-live.js', 'kv-jarvis.js', 'hp-gate.js', 'hp-extra.js', 'hp-tet.js', 'hp-tet-music.js', 'firebase-config.js', 'manifest.webmanifest', 'vuon.webp', 'icons/b07.webp', 'app-icons/pi-icon-192.png', 'app-icons/pi-icon-512.png', 'assets/nosleep.mp4', 'assets/tet/petal-1.webp', 'assets/tet/petal-2.webp', 'assets/tet/petal-3.webp', 'assets/tet/petal-4.webp', 'assets/tet/petal-5.webp', 'assets/tet/petal-6.webp', 'assets/tet/petal-7.webp', 'assets/tet/petal-8.webp', 'assets/tet/bg-portrait.webp', 'assets/tet/bg-landscape.webp', 'assets/pi/glass.webp', 'assets/pi/ear-up.webp', 'assets/pi/ear-fold.webp', 'assets/pi/eye-galaxy.webp', 'assets/pi/eye-lid-l.webp', 'assets/pi/eye-lid-r.webp', 'assets/pi/drop-0.webp', 'assets/pi/drop-1.webp', 'assets/pi/drop-2.webp', 'assets/pi/drop-3.webp', 'assets/pi/space-bg.webp', 'assets/pi/prop-thumb.webp', 'assets/pi/prop-wave.webp', 'assets/pi/prop-point.webp', 'assets/pi/prop-pray.webp', 'assets/pi/prop-heart.webp', 'assets/pi/prop-fire.webp'].map(p => BASE + p);
const APP_JS = ['firebase-config.js', 'app-shim.js', 'hp-voice.js', 'hp-live.js', 'kv-jarvis.js', 'hp-gate.js', 'hp-extra.js', 'hp-tet.js', 'hp-tet-music.js'];

function relPath(u) { return u.pathname.slice(BASE.length); }
function isAppShell(rel) {
  return rel === '' || rel === 'index.html' || rel === 'version.json' || APP_JS.indexOf(rel) !== -1;
}
function shellCacheKey(rel, navigate) {
  if (navigate || rel === '' || rel === 'index.html') return BASE + 'index.html';
  return BASE + rel;
}

self.addEventListener('install', e => {
  // tự chuyển sang bản mới ngay khi cài xong; trang đang mở tự tải lại im lặng khi người dùng không gõ dở (xem hp-extra.js)
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('message', e => { if (e.data && e.data.kind === 'skip') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER && k !== 'qlda-blob' && k !== 'qlda-tts-cache-v1').map(k => caches.delete(k)))).then(() => self.clients.claim()));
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
  if (u.hostname === 'fkccxzworbmxonqtqnnl.supabase.co') return;
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  if (!u.pathname.startsWith(BASE)) return;
  const rel = relPath(u);
  if (rel.startsWith('_blob/')) { e.respondWith(blobFromPage(decodeURIComponent(rel.slice(6)))); return; }
  if (e.request.mode === 'navigate' || isAppShell(rel)) {
    // khớp theo pathname để hp-extra.js?v=... luôn đi mạng, không lệch với index.html trên Safari/PWA
    const cacheKey = shellCacheKey(rel, e.request.mode === 'navigate');
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => {
      if (r && r.ok) {
        const c = r.clone();
        caches.open(VER).then(ca => { ca.put(cacheKey, c.clone()); ca.put(e.request, c); }).catch(() => {});
      }
      return r;
    }).catch(() => caches.match(cacheKey).then(r => r || caches.match(e.request).then(r2 => {
      if (r2) return r2;
      // HTML chỉ dùng khi điều hướng trang; không bao giờ trả index.html cho .js/.json/.mp3
      if (e.request.mode === 'navigate') return caches.match(BASE + 'index.html');
      return new Response('', { status: 503, statusText: 'Offline' });
    }))));
    return;
  }
  if (/^(icons|app-icons|voice)\/|\.webp$|\.png$|\.mp3$/.test(rel)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      if (res && res.ok) {
        const c = res.clone();
        caches.open(VER).then(ca => ca.put(e.request, c)).catch(() => {});
      }
      return res;
    })));
  }
});

// Thông báo nhắc chấm công (Web Push chuẩn): hiện thông báo, chạm vào thì mở app.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) {
    try { d = { body: e.data ? e.data.text() : '' }; } catch (__) { d = {}; }
  }
  const n = d.notification || {}, x = d.data || {};
  const type = d.type || n.type || x.type || '';
  const isTask = type === 'new_task' || d.action === 'notify_task' || x.action === 'notify_task';
  const title = d.title || n.title || x.title || (isTask ? 'Việc mới' : 'QLDA Hợp Phát');
  const body = d.body || n.body || x.body || (isTask ? 'Bạn vừa được giao việc mới.' : 'Đến giờ chấm công rồi nhé!');
  const tag = d.tag || x.tag || (isTask ? ('qlda-task-' + (d.taskId || x.taskId || Date.now())) : 'qlda-cc');
  const url = d.url || x.url || (isTask && (d.taskId || x.taskId) ? ('./#viec=' + (d.taskId || x.taskId)) : './');
  const opt = {
    body,
    icon: BASE + 'app-icons/pi-icon-192.png',
    badge: BASE + 'app-icons/pi-icon-192.png',
    tag,
    data: { url, type: isTask ? 'new_task' : type, taskId: d.taskId || x.taskId || '' }
  };
  if (isTask) {
    opt.requireInteraction = true;
    opt.renotify = true;
    opt.silent = false;
    opt.vibrate = [220, 100, 220, 100, 320];
  }
  e.waitUntil(self.registration.showNotification(title, opt));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || BASE;
  const url = new URL(raw, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (c.url.startsWith(self.registration.scope)) { c.focus(); try { c.navigate(url); } catch (_) {} return; }
    return self.clients.openWindow(url);
  }));
});
