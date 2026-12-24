/* QLDA Hợp Phát – bản độc lập.
   Lớp này thay cho window.claude của bản chạy trên Claude: cùng giao diện use('db'|'user'|'room'|'assets'|'tts'|...),
   nhưng chạy bằng Firebase (Auth Google + Firestore). Không dùng Cloud Functions hay Storage (gói Spark miễn phí). */
(function () {
  'use strict';
  var ADMIN = 'giaangroup@gmail.com';
  var MAXFILE = 8 * 1048576;          // 8 MB mỗi tệp (lưu thành nhiều mảnh trong Firestore)
  var CHUNK = 700000;                 // ký tự base64 mỗi mảnh (< 1 MB mỗi tài liệu)
  window.__STANDALONE = true;
  var BASEURL = new URL('./', location.href).href;   // ví dụ https://giaangroup-ui.github.io/qlda-hp/

  /* ---------- khởi động Firebase (cấu hình lấy từ Firebase Hosting) ---------- */
  var ready = (async function () {
    var cfg = window.FIREBASE_CONFIG || {};
    if (!cfg.apiKey || !cfg.projectId) throw new Error('App chưa có cấu hình Firebase. Mở file firebase-config.js và dán cấu hình web app của dự án Firebase vào.');
    if (!window.firebase) throw new Error('Chưa tải được thư viện Firebase. Bạn kiểm tra mạng rồi mở lại app.');
    firebase.initializeApp(cfg);
    var db = firebase.firestore();
    try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) {}
    return { auth: firebase.auth(), db: db };
  })();

  /* ---------- màn đăng nhập ---------- */
  function gateUI(html) {
    var el = document.getElementById('fb-login');
    if (!el) {
      el = document.createElement('div'); el.id = 'fb-login';
      el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
      el.style.cssText = 'position:fixed;inset:0;z-index:200;display:grid;place-items:center;padding:24px;background:linear-gradient(160deg,#00463c,#0b2a22);color:#fff;font-family:Inter,system-ui,sans-serif;text-align:center';
      (document.body || document.documentElement).appendChild(el);
    }
    var hat = '';
    try {
      var now = new Date();
      if (now.getMonth() === 11 && now.getDate() <= 26) {
        hat = '<svg viewBox="0 0 48 36" aria-hidden="true" style="position:absolute;left:58%;top:-10px;width:52px;height:38px;transform:translateX(-42%) rotate(14deg)"><path d="M8 28 C12 12 22 4 36 8 C40 10 42 16 38 20 C34 14 26 14 20 28Z" fill="#c81e1e"/><rect x="5" y="25" width="22" height="8" rx="4" fill="#f7f4ee"/><circle cx="38" cy="9" r="5" fill="#f7f4ee"/></svg>';
      }
    } catch (e) {}
    el.innerHTML = '<div style="max-width:380px;width:100%"><div style="position:relative;width:112px;height:112px;margin:0 auto"><img src="icons/b07.webp" alt="Kiến Vàng" width="112" height="112" style="object-fit:contain;filter:drop-shadow(0 10px 16px rgba(0,0,0,.35))">' + hat + '</div>' +
      '<h1 style="font-size:26px;margin:18px 0 6px">QLDA Hợp Phát</h1>' + html + '</div>';
    return el;
  }
  function btnStyle() { return 'min-height:52px;width:100%;border:0;border-radius:999px;background:#c8f169;color:#0b3a31;font:700 16px Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:10px;margin-top:18px;cursor:pointer'; }
  var GLOGO = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.2-8.5 2.2-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

  var authed = ready.then(function (fb) {
    return new Promise(function (resolve) {
      var showLogin = function (msg) {
        var el = gateUI('<p style="margin:0;color:#cfe6dc;line-height:1.5">' + (msg || 'Đăng nhập bằng tài khoản Google đã được anh Gia Ân mời vào đội.') + '</p>' +
          '<button id="fb-g" style="' + btnStyle() + '">' + GLOGO + 'Đăng nhập bằng Google</button><p id="fb-err" style="color:#ffb2a6;font-size:14px;min-height:20px;margin:12px 0 0"></p>');
        el.querySelector('#fb-g').onclick = async function () {
          var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
          try { await fb.auth.signInWithPopup(p); }
          catch (e) {
            if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) { try { await fb.auth.signInWithRedirect(p); return; } catch (e2) { e = e2; } }
            el.querySelector('#fb-err').textContent = 'Chưa đăng nhập được: ' + ((e && e.code) || 'lỗi không rõ');
          }
        };
      };
      fb.auth.getRedirectResult().catch(function () {});
      fb.auth.onAuthStateChanged(async function (u) {
        if (!u) { showLogin(); return; }
        var email = String(u.email || '').toLowerCase(), admin = email === ADMIN && u.emailVerified;
        var ok = admin, boss = admin, lv = admin ? 4 : 1;
        var why = '';
        if (!ok) {
          // Ai có link và đăng nhập Google là vào được: lần đầu app tự ghi tên vào danh sách đội. Người bị quản trị chặn thì không vào được.
          try {
            if ((await fb.db.collection('blocked').doc(email).get()).exists) why = 'blocked';
            else if (!u.emailVerified) why = 'unverified';
            else {
              var md = await fb.db.collection('members').doc(email).get();
              if (!md.exists) { await fb.db.collection('members').doc(email).set({ email: email, uid: u.uid, ten: String(u.displayName || '').slice(0, 80), t: Date.now(), tuVao: true }); md = await fb.db.collection('members').doc(email).get(); }
              ok = md.exists; var mdd = md.data() || {}; lv = !ok ? 0 : mdd.cap === 'qt' ? 3 : (mdd.cap === 'gs' || mdd.sep) ? 2 : 1; boss = ok && lv >= 2;
            }
          } catch (e) { ok = false; why = why || 'err'; }
        }
        if (!ok) {
          var msg = why === 'blocked' ? 'Tài khoản <b>' + esc(email) + '</b> đã bị quản trị tạm khóa khỏi app. Bạn liên hệ anh Gia Ân nếu cần mở lại.'
            : why === 'unverified' ? 'Tài khoản <b>' + esc(email) + '</b> chưa xác minh email. Bạn đăng nhập bằng tài khoản Google khác.'
            : 'Chưa vào được app bằng tài khoản <b>' + esc(email) + '</b>. Bạn kiểm tra mạng rồi đăng nhập lại.';
          var el = gateUI('<p style="margin:0;color:#cfe6dc;line-height:1.5">' + msg + '</p>' +
            '<button id="fb-out" style="' + btnStyle() + '">Đăng nhập tài khoản khác</button>');
          el.querySelector('#fb-out').onclick = function () { fb.auth.signOut(); };
          return;
        }
        var el2 = document.getElementById('fb-login'); if (el2) el2.remove();
        if (admin) seedIfEmpty(fb.db).catch(function () {});
        resolve({ fb: fb, user: u, admin: admin, boss: boss, lv: lv, email: email, name: String(u.displayName || '') });
      });
    });
  });
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- nạp dữ liệu ban đầu (chỉ quản trị, khi kho còn trống) ---------- */
  async function seedIfEmpty(db) {
    var pp = await db.collection('people').limit(1).get();
    if (!pp.empty) return;
    var seed = await (await fetch('seed.json', { cache: 'no-store' })).json();
    var b = db.batch();
    Object.keys(seed.people || {}).forEach(function (id) { b.set(db.collection('people').doc(id), seed.people[id]); });
    Object.keys(seed.projects || {}).forEach(function (id) { b.set(db.collection('projects').doc(id), seed.projects[id]); });
    await b.commit();
  }

  /* ---------- tệp: lưu nhiều mảnh trong Firestore, đọc qua service worker ở /_blob/<id> ---------- */
  function b64(buf) { var s = '', a = new Uint8Array(buf), n = 0x8000; for (var i = 0; i < a.length; i += n) s += String.fromCharCode.apply(null, a.subarray(i, i + n)); return btoa(s); }
  async function shrinkImage(f) {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 600000) return f;
    try {
      var bmp = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      var bl = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.85); });
      return bl && bl.size < f.size ? new File([bl], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
    } catch (e) { return f; }
  }
  var blobCache = new Map();
  async function readFile(db, id) {
    if (blobCache.has(id)) return blobCache.get(id);
    var meta = await db.collection('files').doc(id).get();
    if (!meta.exists) throw new Error('missing');
    var m = meta.data(), parts = [];
    var cs = await db.collection('files').doc(id).collection('c').orderBy('i').get();
    cs.forEach(function (d) { parts.push(d.data().d); });
    var bin = atob(parts.join('')), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var out = { type: m.type || 'application/octet-stream', name: m.name || id, buf: u8.buffer };
    blobCache.set(id, out); return out;
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', async function (ev) {
      var d = ev.data || {};
      if (d.kind !== 'blob' || !ev.ports || !ev.ports[0]) return;
      try { var a = await authed, f = await readFile(a.fb.db, d.id); ev.ports[0].postMessage({ ok: true, type: f.type, name: f.name, buf: f.buf }, [f.buf.slice(0)]); }
      catch (e) { ev.ports[0].postMessage({ ok: false }); }
    });
  }

  /* ---------- giọng đọc dùng giọng tiếng Việt của máy ---------- */
  // Nói để nhập chữ: Web Speech API, tiếng Việt. Trả null nếu trình duyệt không có.
  function makeDictation() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null, fin = [], par = [], st = [], on = false;
    function emit(L, v) { L.forEach(function (f) { try { f(v); } catch (e) {} }); }
    function setOn(v) { on = v; emit(st, { state: v ? 'listening' : 'idle' }); }
    return {
      onFinal: function (f) { fin.push(f); }, onPartial: function (f) { par.push(f); }, onState: function (f) { st.push(f); },
      start: function () {
        return new Promise(function (res, rej) {
          try { if (rec) try { rec.abort(); } catch (e) {} } catch (e) {}
          // Mỗi lần bấm là một câu (continuous = false): Safari trên iPhone bắt câu ngắn chuẩn hơn và tự dừng khi ngừng nói.
          rec = new SR(); rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 3;
          var ok = false;
          rec.onstart = function () { ok = true; setOn(true); res(); };
          rec.onresult = function (ev) {
            var inter = '';
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
              var r = ev.results[i], best = r[0]; for (var j = 1; j < r.length; j++) if (r[j] && (r[j].confidence || 0) > ((best && best.confidence) || 0)) best = r[j]; var t = (best && best.transcript || '').trim();
              if (!t) continue;
              if (r.isFinal) emit(fin, { text: t }); else inter += (inter ? ' ' : '') + t;
            }
            if (inter) emit(par, { text: inter });
          };
          rec.onerror = function (e) {
            var code = e && (e.error === 'not-allowed' || e.error === 'service-not-allowed') ? 'not_granted' : (e && e.error) || 'error';
            if (!ok) { var x = new Error(code); x.code = code; rej(x); }
            if (code === 'not_granted') setOn(false);
          };
          rec.onend = function () { rec = null; setOn(false); if (!ok) { var x = new Error('ended'); x.code = 'ended'; rej(x); } };
          try { rec.start(); } catch (e) { var x = new Error('start'); x.code = 'start'; rej(x); }
        });
      },
      stop: function () { try { if (rec) rec.stop(); } catch (e) {} return Promise.resolve(); }
    };
  }
  function makeTTS() {
    var sy = window.speechSynthesis; if (!window.HPVoice && (!sy || !window.SpeechSynthesisUtterance)) return null;
    var lineCb = null;
    return {
      speak: async function (lines) {
        if (typeof lines === 'string') lines = [{ text: lines }];
        if (window.HPVoice) {
          await window.HPVoice.speakLines(lines.map(function (l) { return { t: l.text || l.t || '' }; }), function (i) {
            if (lineCb && lines[i] && lines[i].id != null) try { lineCb({ id: lines[i].id }); } catch (e) {}
          });
          return;
        }
        var vs = sy.getVoices().filter(function (v) { return /^vi/i.test(v.lang); });
        var v = vs.find(function (x) { return /HoaiMy|NamMinh|Natural|Online|Neural|Nâng cao|enhanced|premium|Linh/i.test(x.name); }) || vs[0] || null;
        for (var i = 0; i < lines.length; i++) {
          var l = lines[i]; if (lineCb && l.id != null) try { lineCb({ id: l.id }); } catch (e) {}
          await new Promise(function (r) { var u = new SpeechSynthesisUtterance(l.text); if (v) u.voice = v; u.lang = v ? v.lang : 'vi-VN'; u.rate = 0.95; u.pitch = 1.02; var done = false, end = function () { if (!done) { done = true; r(); } }; u.onend = u.onerror = end; setTimeout(end, Math.max(6000, String(l.text).length * 150)); sy.speak(u); });
        }
      },
      stop: function () { try { window.HPVoice && window.HPVoice.stop(); } catch (e) {} try { sy && sy.cancel(); } catch (e) {} },
      onLine: function (cb) { lineCb = cb; }
    };
  }

  /* ---------- các khả năng ---------- */
  var caps = {
    db: async function (a) { return a.fb.db; },
    user: async function (a) { return { isOwner: async function () { return a.admin; }, isBoss: async function () { return a.boss; }, level: async function () { return a.lv || 1; }, id: async function () { return a.user.uid; }, email: a.email, name: a.name }; },
    assets: async function (a) {
      var db = a.fb.db;
      return {
        upload: async function (f, o) {
          f = await shrinkImage(f);
          if (f.size > MAXFILE) throw new Error('Bản độc lập nhận tệp tối đa 8 MB');
          var id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
          var s = b64(await f.arrayBuffer()), n = Math.ceil(s.length / CHUNK);
          var meta = { name: f.name.slice(0, 180), type: f.type || 'application/octet-stream', size: f.size, n: n, owner: a.user.uid, t: Date.now() };
          if (o && o.scope === 'nk') meta.scope = 'nk';     // tệp của nhật ký công việc: chỉ người gửi và sếp mở được
          await db.collection('files').doc(id).set(meta);
          for (var i = 0; i < n; i++) await db.collection('files').doc(id).collection('c').doc(String(i)).set({ i: i, d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
          return { id: id, url: new URL('_blob/' + id, BASEURL).href, sizeBytes: f.size, contentType: f.type };
        },
        delete: async function (id) {
          var cs = await db.collection('files').doc(id).collection('c').get(), b = db.batch();
          cs.forEach(function (d) { b.delete(d.ref); }); b.delete(db.collection('files').doc(id)); await b.commit();
        }
      };
    },
    room: async function (a) {
      var db = a.fb.db, uid = a.user.uid, t0 = Date.now(), handlers = {};
      db.collection('rings').where('t', '>', t0).onSnapshot(function (s) {
        s.docChanges().forEach(function (c) { if (c.type === 'added') { var d = c.doc.data(); (handlers[d.topic] || []).forEach(function (f) { try { f(d.data || {}); } catch (e) {} }); } });
      }, function () {});
      return {
        on: function (topic, f) { (handlers[topic] = handlers[topic] || []).push(f); },
        emit: function (topic, data) { return db.collection('rings').add({ topic: topic, data: data || {}, t: Date.now(), by: uid }); },
        presence: function (state) { return db.collection('presence').doc(uid).set({ state: state || {}, t: Date.now() }); },
        onPeers: function (cb) {
          db.collection('presence').onSnapshot(function (s) {
            var now = Date.now(), out = [];
            s.forEach(function (d) { var v = d.data(); if (now - (+v.t || 0) < 90000) out.push({ you: d.id === uid, state: v.state || {} }); });
            cb(out);
          }, function () {});
        }
      };
    },
    tts: async function () { return makeTTS(); },
    dictation: async function () { return makeDictation(); },   // nhận giọng tiếng Việt của trình duyệt (Safari dùng bộ nhận giọng của Apple); không có thì dùng mic bàn phím
    sample: async function (a) {                      // trợ lý Claude: chỉ máy quản trị, bằng khóa anh dán trong Cài đặt (xem hp-extra.js)
      for (var i = 0; i < 100 && !window.HPX; i++) await new Promise(function (r) { setTimeout(r, 100); });
      return window.HPX ? window.HPX.sampleFor(a) : null;
    }
  };

  window.claude = {
    use: function (name) {
      return authed.then(function (a) { return caps[name] ? caps[name](a) : null; }).catch(function (e) {
        gateUI('<p style="color:#ffb2a6">' + esc(e && e.message || 'Không khởi động được app') + '</p>'); return null;
      });
    }
  };
  window.__fbSignOut = function () { ready.then(function (fb) { fb.auth.signOut(); }); };
  window.__fbMembers = function () { return authed.then(function (a) { return a; }); };

  if ('serviceWorker' in navigator) addEventListener('load', function () { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {}); });
})();
