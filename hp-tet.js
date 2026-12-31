/* QLDA Hợp Phát – giao diện Tết hồng 2027: hoa đào rơi, lời chúc năm mới. */
(function () {
  'use strict';

  var THEME = 'tet2027';
  window.HP_THEME = THEME;

  var SEASON_START = Date.parse('2026-12-31T00:00:00');
  var SEASON_END = Date.parse('2027-03-01T00:00:00');
  var PREF_KEY = 'hp-tet2027';
  var GREET_KEY = 'hp-tet-greet';
  var ORB_WISH_KEY = 'hp-tet-orbwish';

  var state = {
    on: false,
    raf: 0,
    petals: [],
    front: [],
    resting: [],
    motes: [],
    bokeh: [],
    sprites: null,
    wind: 0.18,
    windTarget: 0.22,
    last: 0,
    running: false,
    staticDrawn: false,
    sceneKey: '',
    density: 1,
    slowFrames: 0,
    frameMs: 16.7,
    glintLive: 0,
    t0: 0,
    warm: 0
  };

  function pref(k, d) {
    try {
      var v = localStorage.getItem(k);
      return v === null ? d : v;
    } catch (e) {
      return d;
    }
  }

  function seasonOpen(now) {
    var t = (now || new Date()).getTime();
    return t >= SEASON_START && t < SEASON_END;
  }

  function tetOn() {
    var v = pref(PREF_KEY, '');
    if (v === '0') return false;
    if (v === '1') return true;
    return seasonOpen();
  }

  function reducedMotion() {
    try {
      if (document.documentElement.classList.contains('calm')) return true;
      return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function lowPower() {
    var mem = navigator.deviceMemory || 4;
    var cores = navigator.hardwareConcurrency || 4;
    return mem <= 2 || cores <= 2;
  }

  function overlayLow() {
    var ov = document.getElementById('kv-jarvis-overlay');
    return !!(ov && !ov.hidden);
  }

  function sleeping() {
    return document.documentElement.classList.contains('hp-sleeping');
  }

  function cinematicScene() {
    return gateOpen() || sleeping();
  }

  function basePetalCount() {
    var w = innerWidth;
    var phone = w < 800;
    var n;
    if (lowPower()) n = phone ? 36 : 72;
    else if (w >= 1400) n = 148;
    else if (w >= 960) n = 118;
    else n = phone ? 54 : 96;
    return n;
  }

  function petalCount() {
    var n = basePetalCount();
    var dense = cinematicScene() ? 3.15 : 2.7;
    n = Math.round(n * dense);
    if (overlayLow()) n = Math.max(28, Math.round(n * 0.38));
    if (state.density < 1) n = Math.max(36, Math.round(n * state.density));
    return n;
  }

  function yearLabel() {
    var d = new Date();
    return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
  }

  function identityReady() {
    try {
      if (window.__HP && typeof window.__HP.identityReady === 'function') return !!window.__HP.identityReady();
      var S = window.__HP && window.__HP.S;
      if (!S) return false;
      if (S.mode === 'local') return true;
      if (!S.db || !S.uidReady) return false;
      return !!(S.okN || S.srvP || (S.pp && S.pp.size));
    } catch (e) { return false; }
  }

  function waitIdentity(ms) {
    ms = ms == null ? 2500 : ms;
    try {
      if (window.__HP && typeof window.__HP.waitIdentity === 'function') return window.__HP.waitIdentity(ms);
    } catch (e) {}
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        if (identityReady() || Date.now() - t0 >= ms) { resolve(identityReady()); return; }
        setTimeout(tick, 40);
      })();
    });
  }

  function addressing() {
    try {
      if (window.__HP && typeof window.__HP.myAddr === 'function') {
        var M = window.__HP.myAddr();
        if (M && M.goi) return M;
      }
    } catch (e) {}
    try {
      if (!identityReady()) return { goi: 'bạn', xung: 'bạn', Xung: 'Bạn', Goi: 'Bạn' };
      if (window.__HP && window.__HP.S && window.__HP.S.owner) {
        return { goi: 'anh Gia Ân', xung: 'anh', Xung: 'Anh', Goi: 'Anh Gia Ân' };
      }
      if (window.__HP && typeof window.__HP.getMemberAddressing === 'function') {
        var pid = window.__HP.myPid && window.__HP.myPid();
        if (pid) return window.__HP.getMemberAddressing(pid);
      }
    } catch (e2) {}
    return { goi: 'bạn', xung: 'bạn', Xung: 'Bạn', Goi: 'Bạn' };
  }

  function greetCopy() {
    var A = addressing();
    var y = yearLabel();
    var who = A.goi || 'bạn';
    return {
      title: 'Chúc Mừng Năm Mới ' + y + ' 🌸',
      line: 'Chúc ' + who + ' một năm mới an khang, vui vẻ, hạnh phúc và thành công!',
      team: 'Chúc cả đội Hợp Phát một năm mới an khang, vui vẻ, hạnh phúc và thành công!',
      ribbon: '🌸 Chúc mừng năm mới ' + y + ' · vui vẻ, hạnh phúc đến mọi người',
      voice: 'Chúc ' + who + ' năm mới ' + y + ' vui vẻ, hạnh phúc, an khang và thành công!'
    };
  }

  function themeColor() {
    var dark = false;
    try {
      var th = document.documentElement.getAttribute('data-theme');
      if (th === 'dark') dark = true;
      else if (th === 'light') dark = false;
      else dark = !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {}
    if (document.documentElement.classList.contains('gate-open')) return '#5a1f3d';
    if (!tetOn()) return '#00463c';
    return dark ? '#4a1530' : '#fff7fa';
  }

  function applyMeta() {
    var c = themeColor();
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', c);
  }

  function ensureBg() {
    var bg = document.getElementById('tet-bg');
    if (!bg) {
      bg = document.createElement('div');
      bg.id = 'tet-bg';
      bg.setAttribute('aria-hidden', 'true');
      document.body.prepend(bg);
    }
    return bg;
  }

  function ensureCanvas(id, front) {
    var cv = document.getElementById(id);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = id;
      cv.setAttribute('aria-hidden', 'true');
      if (front) document.body.appendChild(cv);
      else {
        var bg = document.getElementById('tet-bg');
        if (bg && bg.nextSibling) document.body.insertBefore(cv, bg.nextSibling);
        else if (bg) document.body.appendChild(cv);
        else document.body.prepend(cv);
      }
    }
    cv.style.pointerEvents = 'none';
    return cv;
  }

  function ensureRibbon() {
    var hd = document.querySelector('header.top');
    if (!hd) return;
    var rb = document.getElementById('tet-ribbon');
    if (!rb) {
      rb = document.createElement('div');
      rb.id = 'tet-ribbon';
      rb.setAttribute('role', 'note');
      hd.appendChild(rb);
    }
    rb.textContent = greetCopy().ribbon;
  }

  function sessionGreeted() {
    try { return sessionStorage.getItem(GREET_KEY) === '1'; } catch (e) { return false; }
  }

  function markGreeted() {
    try { sessionStorage.setItem(GREET_KEY, '1'); } catch (e) {}
  }

  function gateOpen() {
    var g = document.getElementById('gate');
    return !!(g && !g.hidden);
  }

  function hideGreeting() {
    var el = document.getElementById('tet-greet');
    if (el) el.hidden = true;
  }

  function showGreeting(force) {
    if (!tetOn()) { hideGreeting(); return; }
    if (!force && sessionGreeted()) return;
    if (gateOpen()) return;
    if (!identityReady()) {
      waitIdentity(2500).then(function () {
        if (!identityReady()) return waitIdentity(1500);
      }).then(function () { showGreeting(force); refreshGreetingText(); });
      return;
    }
    var copy = greetCopy();
    var el = document.getElementById('tet-greet');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tet-greet';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'tet-greet-t');
      document.body.appendChild(el);
    }
    el.hidden = false;
    el.innerHTML = '<div class="tet-greet-card">' +
      '<button type="button" id="tet-greet-x" aria-label="Đóng lời chúc">×</button>' +
      '<p class="tet-greet-kicker">Xuân mới · Hợp Phát</p>' +
      '<h2 id="tet-greet-t">' + copy.title + '</h2>' +
      '<p class="tet-greet-line">' + copy.line + '</p>' +
      '<p class="tet-greet-team">' + copy.team + '</p>' +
      '</div>';
    markGreeted();
    var x = document.getElementById('tet-greet-x');
    if (x) {
      x.onclick = function () { hideGreeting(); };
      try { x.focus(); } catch (e) {}
    }
  }

  function refreshGreetingText() {
    var copy = greetCopy();
    var rb = document.getElementById('tet-ribbon');
    if (rb) rb.textContent = copy.ribbon;
    var t = document.getElementById('tet-greet-t');
    if (t) t.textContent = copy.title;
    var line = document.querySelector('#tet-greet .tet-greet-line');
    if (line) line.textContent = copy.line;
  }

  function fitCanvas(cv, ctx) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = innerWidth, h = innerHeight;
    cv.width = Math.max(1, Math.floor(w * dpr));
    cv.height = Math.max(1, Math.floor(h * dpr));
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  var PETAL_VARIANTS = [
    { w: 46, h: 78, tip: 1, base: -1, twist: -0.08, baseCol: 'rgba(255,206,220,0.94)', mid: 'rgba(255,143,191,0.96)', sat: 'rgba(240,96,154,0.98)', lite: 'rgba(255,168,198,0.92)', edge: 'rgba(255,196,214,0.58)', cup: 'rgba(168,28,82,0.32)', cupX: -4, cupY: 6, foldL: 0.24, foldR: 0.18, hx: -8, hy: -10, specR: 18, specA: 0.58, specRot: -0.5 },
    { w: 52, h: 72, tip: -2, base: 2, twist: 0.12, baseCol: 'rgba(255,214,226,0.92)', mid: 'rgba(255,150,196,0.95)', sat: 'rgba(236,88,148,0.97)', lite: 'rgba(255,176,204,0.90)', edge: 'rgba(255,206,220,0.52)', cup: 'rgba(176,32,88,0.30)', cupX: 3, cupY: 8, foldL: 0.20, foldR: 0.22, hx: 6, hy: -6, specR: 16, specA: 0.52, specRot: 0.4 },
    { w: 40, h: 84, tip: 0, base: 0, twist: -0.18, baseCol: 'rgba(255,200,216,0.93)', mid: 'rgba(255,132,184,0.96)', sat: 'rgba(232,78,142,0.98)', lite: 'rgba(255,160,192,0.92)', edge: 'rgba(255,190,210,0.55)', cup: 'rgba(150,22,76,0.36)', cupX: -2, cupY: 10, foldL: 0.28, foldR: 0.16, hx: -4, hy: -16, specR: 15, specA: 0.62, specRot: -0.2 },
    { w: 50, h: 70, tip: 3, base: -2, twist: 0.05, baseCol: 'rgba(255,220,230,0.90)', mid: 'rgba(255,158,200,0.94)', sat: 'rgba(244,108,160,0.96)', lite: 'rgba(255,186,210,0.88)', edge: 'rgba(255,214,226,0.50)', cup: 'rgba(186,40,96,0.26)', cupX: 5, cupY: 4, foldL: 0.18, foldR: 0.20, hx: 10, hy: -4, specR: 17, specA: 0.54, specRot: 0.6 },
    { w: 44, h: 80, tip: -1, base: 1, twist: 0.2, baseCol: 'rgba(255,204,220,0.93)', mid: 'rgba(255,140,188,0.96)', sat: 'rgba(228,72,138,0.98)', lite: 'rgba(255,164,196,0.91)', edge: 'rgba(255,188,208,0.56)', cup: 'rgba(160,24,80,0.34)', cupX: -6, cupY: 7, foldL: 0.26, foldR: 0.18, hx: -10, hy: -8, specR: 14, specA: 0.56, specRot: -0.7 },
    { w: 54, h: 68, tip: 2, base: 0, twist: -0.04, baseCol: 'rgba(255,218,228,0.91)', mid: 'rgba(255,154,198,0.95)', sat: 'rgba(242,102,156,0.97)', lite: 'rgba(255,180,206,0.89)', edge: 'rgba(255,210,222,0.52)', cup: 'rgba(180,36,92,0.28)', cupX: 2, cupY: 5, foldL: 0.16, foldR: 0.21, hx: 4, hy: -12, specR: 19, specA: 0.50, specRot: 0.2 },
    { w: 42, h: 76, tip: 0, base: -1, twist: 0.1, baseCol: 'rgba(255,210,224,0.92)', mid: 'rgba(255,146,192,0.96)', sat: 'rgba(234,84,146,0.98)', lite: 'rgba(255,170,200,0.92)', edge: 'rgba(255,198,216,0.55)', cup: 'rgba(170,30,86,0.33)', cupX: -3, cupY: 9, foldL: 0.22, foldR: 0.17, hx: -6, hy: -14, specR: 15, specA: 0.60, specRot: -0.35 },
    { w: 48, h: 74, tip: -3, base: 2, twist: -0.14, baseCol: 'rgba(255,216,228,0.90)', mid: 'rgba(255,160,202,0.94)', sat: 'rgba(246,114,164,0.96)', lite: 'rgba(255,188,212,0.88)', edge: 'rgba(255,216,228,0.50)', cup: 'rgba(188,44,98,0.25)', cupX: 4, cupY: 3, foldL: 0.18, foldR: 0.23, hx: 8, hy: -2, specR: 18, specA: 0.48, specRot: 0.55 },
    { w: 38, h: 82, tip: 1, base: 0, twist: 0.16, baseCol: 'rgba(255,198,214,0.93)', mid: 'rgba(255,128,180,0.97)', sat: 'rgba(224,68,134,0.98)', lite: 'rgba(255,156,190,0.92)', edge: 'rgba(255,184,206,0.58)', cup: 'rgba(146,18,72,0.37)', cupX: -1, cupY: 11, foldL: 0.29, foldR: 0.15, hx: -3, hy: -18, specR: 13, specA: 0.64, specRot: -0.15 },
    { w: 51, h: 71, tip: 0, base: -2, twist: -0.06, baseCol: 'rgba(255,222,232,0.89)', mid: 'rgba(255,166,204,0.93)', sat: 'rgba(248,120,168,0.95)', lite: 'rgba(255,192,214,0.87)', edge: 'rgba(255,220,230,0.48)', cup: 'rgba(192,48,102,0.24)', cupX: 6, cupY: 6, foldL: 0.17, foldR: 0.20, hx: 11, hy: -8, specR: 16, specA: 0.46, specRot: 0.45 }
  ];

  function makePetalSprite(v) {
    var S = 160;
    var c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    var ctx = c.getContext('2d');
    ctx.translate(S / 2, S / 2 + 4);
    ctx.rotate(v.twist || 0);
    var w = v.w, h = v.h;
    function path(scale) {
      scale = scale || 1;
      var W = w * scale, H = h * scale;
      ctx.beginPath();
      ctx.moveTo(v.tip, -H * 0.50);
      ctx.bezierCurveTo(W * 0.38, -H * 0.52, W * 0.62, -H * 0.28, W * 0.54, -H * 0.02);
      ctx.bezierCurveTo(W * 0.50, H * 0.22, W * 0.34, H * 0.46, v.base, H * 0.50);
      ctx.bezierCurveTo(-W * 0.30, H * 0.48, -W * 0.54, H * 0.26, -W * 0.56, 0);
      ctx.bezierCurveTo(-W * 0.60, -H * 0.26, -W * 0.40, -H * 0.52, v.tip, -H * 0.50);
      ctx.closePath();
    }
    ctx.save();
    ctx.globalAlpha = 0.30;
    try { ctx.filter = 'blur(3.2px)'; } catch (e) {}
    path(1.06);
    ctx.fillStyle = v.edge;
    ctx.fill();
    ctx.restore();
    try { ctx.filter = 'none'; } catch (e2) {}

    path(1);
    var g = ctx.createLinearGradient(-w * 0.2, h * 0.5, w * 0.15, -h * 0.5);
    g.addColorStop(0, v.baseCol);
    g.addColorStop(0.28, v.mid);
    g.addColorStop(0.62, v.sat);
    g.addColorStop(0.88, v.lite);
    g.addColorStop(1, v.edge);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    path(1);
    ctx.clip();
    var cup = ctx.createRadialGradient(v.cupX, v.cupY, 4, 0, 4, h * 0.55);
    cup.addColorStop(0, v.cup);
    cup.addColorStop(0.55, 'rgba(180,40,90,0.12)');
    cup.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cup;
    ctx.fillRect(-S, -S, S * 2, S * 2);

    var fold = ctx.createLinearGradient(-w * 0.55, 0, w * 0.55, 0);
    fold.addColorStop(0, 'rgba(255,230,240,' + v.foldL + ')');
    fold.addColorStop(0.35, 'rgba(255,255,255,0)');
    fold.addColorStop(0.62, 'rgba(140,20,70,' + v.foldR + ')');
    fold.addColorStop(1, 'rgba(255,210,226,0.20)');
    ctx.fillStyle = fold;
    ctx.fillRect(-S, -S, S * 2, S * 2);

    var rim = ctx.createRadialGradient(0, 0, h * 0.18, 0, 0, h * 0.58);
    rim.addColorStop(0, 'rgba(255,255,255,0)');
    rim.addColorStop(0.72, 'rgba(255,255,255,0)');
    rim.addColorStop(1, 'rgba(255,236,244,0.44)');
    ctx.fillStyle = rim;
    ctx.fillRect(-S, -S, S * 2, S * 2);

    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = 'rgba(190,50,100,0.9)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(v.base * 0.3, h * 0.42);
    ctx.quadraticCurveTo(v.tip * 0.4, 0, v.tip, -h * 0.38);
    ctx.stroke();
    ctx.globalAlpha = 1;

    var spec = ctx.createRadialGradient(v.hx, v.hy, 1, v.hx, v.hy, v.specR);
    spec.addColorStop(0, 'rgba(255,255,255,' + v.specA + ')');
    spec.addColorStop(0.35, 'rgba(255,230,240,' + (v.specA * 0.45) + ')');
    spec.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spec;
    ctx.beginPath();
    ctx.ellipse(v.hx, v.hy, v.specR * 0.55, v.specR, v.specRot, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return c;
  }

  function blurSprite(src, radius) {
    var pad = Math.ceil(radius * 3) + 2;
    var c = document.createElement('canvas');
    c.width = src.width + pad * 2;
    c.height = src.height + pad * 2;
    var ctx = c.getContext('2d');
    try { ctx.filter = 'blur(' + radius + 'px)'; } catch (e) {}
    ctx.drawImage(src, pad, pad);
    try { ctx.filter = 'none'; } catch (e2) {}
    c._pad = pad;
    return c;
  }

  function ensureSprites() {
    if (state.sprites) return state.sprites;
    var sharp = [];
    var near = [];
    var far = [];
    for (var i = 0; i < PETAL_VARIANTS.length; i++) {
      var s = makePetalSprite(PETAL_VARIANTS[i]);
      sharp.push(s);
      near.push(blurSprite(s, 1.15));
      far.push(blurSprite(s, 3.4));
    }
    var glint = document.createElement('canvas');
    glint.width = 96;
    glint.height = 96;
    var gctx = glint.getContext('2d');
    var gg = gctx.createRadialGradient(48, 48, 1, 48, 48, 44);
    gg.addColorStop(0, 'rgba(255,255,248,1)');
    gg.addColorStop(0.22, 'rgba(255,232,170,0.9)');
    gg.addColorStop(0.58, 'rgba(255,206,130,0.34)');
    gg.addColorStop(1, 'rgba(255,196,120,0)');
    gctx.fillStyle = gg;
    gctx.beginPath();
    gctx.ellipse(48, 48, 22, 40, -0.4, 0, Math.PI * 2);
    gctx.fill();
    state.sprites = { sharp: sharp, near: near, far: far, n: sharp.length, glint: glint };
    return state.sprites;
  }

  function spriteFor(p) {
    var pack = ensureSprites();
    var i = p.variant % pack.n;
    if (p.depth === 0) return pack.far[i];
    if (p.depth === 2) return pack.near[i];
    return pack.sharp[i];
  }

  function spawnMotes(W, H) {
    var n = cinematicScene() ? 36 : 22;
    if (lowPower()) n = Math.round(n * 0.6);
    var list = [];
    for (var i = 0; i < n; i++) {
      list.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.8 + Math.random() * 1.8,
        a: 0.18 + Math.random() * 0.42,
        tw: Math.random() * Math.PI * 2,
        vt: 0.03 + Math.random() * 0.05,
        vx: (Math.random() - 0.35) * 0.18,
        vy: -0.04 - Math.random() * 0.12
      });
    }
    state.motes = list;
    var bokeh = [];
    var bn = cinematicScene() ? 12 : 7;
    for (var j = 0; j < bn; j++) {
      bokeh.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.85,
        r: 10 + Math.random() * 28,
        a: 0.05 + Math.random() * 0.08,
        tw: Math.random() * Math.PI * 2
      });
    }
    state.bokeh = bokeh;
  }

  function spawnPetal(W, H, scatter, front) {
    var cinematic = cinematicScene();
    var depth;
    if (front) depth = 2;
    else depth = Math.random() < 0.48 ? 0 : 1;
    var r;
    if (depth === 0) r = (cinematic ? 6 : 5) + Math.random() * 5;
    else if (depth === 1) r = (cinematic ? 11 : 9) + Math.random() * 7;
    else r = (cinematic ? 20 : 16) + Math.random() * 14;
    var a;
    if (depth === 0) a = cinematic ? 0.42 + Math.random() * 0.18 : 0.34 + Math.random() * 0.16;
    else if (depth === 1) a = cinematic ? 0.78 + Math.random() * 0.16 : 0.62 + Math.random() * 0.16;
    else a = cinematic ? 0.88 + Math.random() * 0.12 : 0.55 + Math.random() * 0.16;
    return {
      x: Math.random() * W,
      y: scatter ? Math.random() * H : -24 - Math.random() * H * 0.28,
      r: r,
      s: (depth === 0 ? 0.28 : depth === 1 ? 0.48 : 0.72) + Math.random() * (depth === 2 ? 0.7 : 0.45),
      drift: (Math.random() - 0.5) * 0.7,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.038,
      flutter: Math.random() * Math.PI * 2,
      vf: 0.035 + Math.random() * 0.055,
      flip: Math.random() * Math.PI * 2,
      vflip: 0.045 + Math.random() * 0.07,
      variant: (Math.random() * PETAL_VARIANTS.length) | 0,
      depth: depth,
      a: a,
      front: !!front,
      glint: 0,
      glintDur: 220,
      lastGlint: 0,
      rest: false
    };
  }

  function inSunBeam(p, W, H) {
    var x0 = W * 1.02, y0 = -H * 0.04;
    var x1 = W * 0.08, y1 = H * 0.92;
    var dx = x1 - x0, dy = y1 - y0;
    var len2 = dx * dx + dy * dy;
    var t = ((p.x - x0) * dx + (p.y - y0) * dy) / len2;
    if (t < -0.05 || t > 1.05) return false;
    var px = x0 + t * dx, py = y0 + t * dy;
    var dist = Math.hypot(p.x - px, p.y - py);
    return dist < Math.max(W, H) * 0.22;
  }

  function maybeGlint(p, W, H, now, dt) {
    if (p.glint > 0) return;
    if (state.glintLive >= (cinematicScene() ? 7 : 4)) return;
    if (now - (p.lastGlint || 0) < 1600) return;
    var beam = inSunBeam(p, W, H);
    var face = Math.abs(Math.cos(p.flip));
    var catchLight = face > 0.62;
    var chance = (beam ? 0.022 : 0.0045) * dt * (catchLight ? 1.7 : 0.45);
    if (p.depth === 0) return;
    if (Math.random() < chance) {
      p.glint = 1;
      p.glintDur = 150 + Math.random() * 150;
      p.glintAge = 0;
      p.lastGlint = now;
      state.glintLive++;
    }
  }

  function drawGlint(ctx, p, spr) {
    if (!(p.glint > 0) || p.depth === 0) return;
    var pack = ensureSprites();
    var u = Math.min(1, (p.glintAge || 0) / p.glintDur);
    var fade = u < 0.22 ? u / 0.22 : u > 0.72 ? (1 - u) / 0.28 : 1;
    if (fade <= 0) return;
    var sweep = -0.55 + u * 1.15;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.95 * fade;
    var gx = sweep * spr.width * 0.30;
    var gy = -spr.height * 0.04;
    var gw = spr.width * 0.46;
    var gh = spr.height * 0.58;
    ctx.drawImage(pack.glint, gx - gw / 2, gy - gh / 2, gw, gh);
    ctx.restore();
  }

  function drawPetal(ctx, p) {
    var spr = spriteFor(p);
    var sx = Math.cos(p.flip);
    if (Math.abs(sx) < 0.14) sx = sx < 0 ? -0.14 : 0.14;
    var scale = (p.r * 2.15) / 78;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(sx * scale, scale * (0.90 + 0.10 * Math.abs(sx)));
    ctx.globalAlpha = p.a;
    var dw = spr.width, dh = spr.height;
    ctx.drawImage(spr, -dw / 2, -dh / 2, dw, dh);
    drawGlint(ctx, p, spr);
    ctx.restore();
  }

  function ensureGlow() {
    if (state.glow) return state.glow;
    function blob(size, color) {
      var c = document.createElement('canvas');
      c.width = c.height = size;
      var gctx = c.getContext('2d');
      var g = gctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(255,220,170,0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, size, size);
      return c;
    }
    state.glow = {
      mote: blob(32, 'rgba(255,236,190,1)'),
      bokeh: blob(64, 'rgba(255,220,170,1)')
    };
    return state.glow;
  }

  function drawRays(ctx, W, H, ts, cinematic) {
    var alpha = cinematic ? 0.34 : 0.15;
    var breathe = 0.86 + 0.14 * Math.sin((ts || 0) * 0.00038);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    var ox = W * 1.02, oy = -H * 0.04;
    var beams = cinematic ? 8 : 6;
    for (var i = 0; i < beams; i++) {
      var ang = 2.08 + i * 0.108 + Math.sin((ts || 0) * 0.00014 + i) * 0.028;
      var spread = 0.038 + (i % 3) * 0.012;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(ang - spread) * H * 1.75, oy + Math.sin(ang - spread) * H * 1.75);
      ctx.lineTo(ox + Math.cos(ang + spread) * H * 1.75, oy + Math.sin(ang + spread) * H * 1.75);
      ctx.closePath();
      var g = ctx.createLinearGradient(ox, oy, W * 0.18, H * 0.88);
      var a0 = alpha * breathe * (0.72 + (i % 3) * 0.12);
      g.addColorStop(0, 'rgba(255, 217, 138, ' + a0 + ')');
      g.addColorStop(0.55, 'rgba(255, 217, 138, ' + (a0 * 0.28) + ')');
      g.addColorStop(1, 'rgba(255, 217, 138, 0)');
      ctx.fillStyle = g;
      ctx.fill();
    }
    var glowA = cinematic ? 0.40 : 0.13;
    var glow = ctx.createRadialGradient(W * 0.94, H * 0.01, 8, W * 0.90, 0, Math.max(W, H) * 0.74);
    glow.addColorStop(0, 'rgba(255, 210, 140, ' + (glowA * breathe) + ')');
    glow.addColorStop(1, 'rgba(255, 210, 140, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    var vig = ctx.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(255, 210, 150, 0)');
    vig.addColorStop(1, cinematic ? 'rgba(90, 28, 18, 0.22)' : 'rgba(180, 90, 70, 0.06)');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function paintRaysCache(W, H, ts, cinematic) {
    var cache = state.rayCache;
    if (!cache || cache.w !== W || cache.h !== H || cache.cinematic !== cinematic || (ts - cache.ts) > 90) {
      var cv = (cache && cache.canvas) || document.createElement('canvas');
      var dpr = 1;
      cv.width = Math.max(1, Math.floor(W * dpr));
      cv.height = Math.max(1, Math.floor(H * dpr));
      var rctx = cv.getContext('2d');
      rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rctx.clearRect(0, 0, W, H);
      drawRays(rctx, W, H, ts, cinematic);
      state.rayCache = { canvas: cv, w: W, h: H, cinematic: cinematic, ts: ts || 0 };
    }
    return state.rayCache.canvas;
  }

  function drawAtmosphere(ctx, W, H, ts, cinematic) {
    var rays = paintRaysCache(W, H, ts, cinematic);
    var breathe = 0.88 + 0.12 * Math.sin((ts || 0) * 0.00038);
    ctx.save();
    ctx.globalAlpha = breathe;
    ctx.drawImage(rays, 0, 0, W, H);
    ctx.restore();
    var glow = ensureGlow();
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (var i = 0; i < state.bokeh.length; i++) {
      var b = state.bokeh[i];
      var tw = 0.7 + 0.3 * Math.sin((ts || 0) * 0.001 + b.tw);
      ctx.globalAlpha = b.a * tw * (cinematic ? 1.3 : 0.7);
      ctx.drawImage(glow.bokeh, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    for (var j = 0; j < state.motes.length; j++) {
      var m = state.motes[j];
      var mt = 0.45 + 0.55 * Math.abs(Math.sin(m.tw));
      var beamBoost = (m.x > W * 0.42 && m.y < H * 0.72) ? 1.35 : 0.75;
      ctx.globalAlpha = m.a * mt * beamBoost * (cinematic ? 1 : 0.55);
      var rr = m.r * 3.2;
      ctx.drawImage(glow.mote, m.x - rr, m.y - rr, rr * 2, rr * 2);
    }
    ctx.restore();
  }

  function drawStatic(W, H) {
    ensureSprites();
    var rays = document.getElementById('tet-rays');
    var back = document.getElementById('tet-petals');
    var front = document.getElementById('tet-petals-front');
    var ctxR = rays && rays.getContext && rays.getContext('2d');
    var ctxB = back && back.getContext && back.getContext('2d');
    var ctxF = front && front.getContext && front.getContext('2d');
    var cinematic = cinematicScene();
    if (ctxR) {
      ctxR.clearRect(0, 0, W, H);
      if (!state.motes.length) spawnMotes(W, H);
      drawAtmosphere(ctxR, W, H, 0, cinematic);
    }
    var n = Math.min(cinematic ? 90 : 54, petalCount());
    if (ctxB) ctxB.clearRect(0, 0, W, H);
    if (ctxF) ctxF.clearRect(0, 0, W, H);
    for (var i = 0; i < n; i++) {
      var frontish = cinematic || i % 3 === 0;
      var p = spawnPetal(W, H, true, frontish);
      p.y = ((i + 0.35) / n) * H;
      p.x = ((i * 47) % 100) / 100 * W;
      if (i === 2) { p.glint = 1; p.glintAge = 90; p.glintDur = 240; }
      if (cinematic && ctxF) drawPetal(ctxF, p);
      else if (frontish && ctxF) drawPetal(ctxF, p);
      else if (ctxB) drawPetal(ctxB, p);
    }
    if (cinematic && ctxF) {
      for (var k = 0; k < 6; k++) {
        var rp = spawnPetal(W, H, true, true);
        rp.y = H - 18 - (k % 3) * 8;
        rp.x = ((k * 37) % 90) / 100 * W + 20;
        rp.rot = 1.1 + k * 0.2;
        drawPetal(ctxF, rp);
      }
    }
    state.staticDrawn = true;
  }

  function stopLoop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function stepMotes(W, H, dt) {
    for (var i = 0; i < state.motes.length; i++) {
      var m = state.motes[i];
      m.tw += m.vt * dt;
      m.x += (m.vx + state.wind * 0.15) * dt;
      m.y += m.vy * dt;
      if (m.y < -8) m.y = H + 6;
      if (m.x < -8) m.x = W + 6;
      if (m.x > W + 8) m.x = -6;
    }
  }

  function stepPetals(list, W, H, dt, front, now) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      p.flutter += p.vf * dt;
      p.flip += p.vflip * dt;
      p.rot += p.vr * dt;
      p.y += p.s * dt;
      p.x += (state.wind + p.drift + Math.sin(p.flutter) * 0.45) * dt;
      if (p.glint > 0) {
        p.glintAge = (p.glintAge || 0) + dt * 16.67;
        if (p.glintAge >= p.glintDur) {
          p.glint = 0;
          state.glintLive = Math.max(0, state.glintLive - 1);
        }
      } else {
        maybeGlint(p, W, H, now, dt);
      }
      if (p.y > H + 22) {
        if (cinematicScene() && front && state.resting.length < 10 && Math.random() < 0.16) {
          p.y = H - 10 - Math.random() * 16;
          p.s = 0;
          p.vr *= 0.2;
          p.rest = true;
          p.restAge = 0;
          p.a = Math.min(0.9, p.a);
          state.resting.push(p);
        }
        list[i] = spawnPetal(W, H, false, front);
        continue;
      }
      if (p.x < -28) p.x = W + 20;
      if (p.x > W + 28) p.x = -20;
    }
  }

  function stepResting(dt) {
    for (var i = state.resting.length - 1; i >= 0; i--) {
      var p = state.resting[i];
      p.restAge = (p.restAge || 0) + dt * 16.67;
      p.rot += p.vr * dt * 0.3;
      if (p.restAge > 5200) p.a -= 0.012 * dt;
      if (p.a <= 0.04 || p.restAge > 9000) state.resting.splice(i, 1);
    }
  }

  function paintScene(W, H, ts) {
    var cinematic = cinematicScene();
    var rays = document.getElementById('tet-rays');
    var back = document.getElementById('tet-petals');
    var front = document.getElementById('tet-petals-front');
    var ctxR = rays && rays.getContext && rays.getContext('2d');
    var ctxB = back && back.getContext && back.getContext('2d');
    var ctxF = front && front.getContext && front.getContext('2d');
    if (ctxR) {
      ctxR.clearRect(0, 0, W, H);
      drawAtmosphere(ctxR, W, H, ts, cinematic);
    }
    if (ctxF) ctxF.clearRect(0, 0, W, H);
    var i, p;
    if (cinematic) {
      if (ctxB) ctxB.clearRect(0, 0, W, H);
      if (ctxF) {
        for (i = 0; i < state.petals.length; i++) drawPetal(ctxF, state.petals[i]);
        for (i = 0; i < state.front.length; i++) drawPetal(ctxF, state.front[i]);
        for (i = 0; i < state.resting.length; i++) drawPetal(ctxF, state.resting[i]);
      }
    } else {
      if (ctxB) ctxB.clearRect(0, 0, W, H);
      if (ctxB) {
        for (i = 0; i < state.petals.length; i++) drawPetal(ctxB, state.petals[i]);
      }
      if (ctxF) {
        for (i = 0; i < state.front.length; i++) {
          p = state.front[i];
          drawPetal(ctxF, p);
        }
      }
    }
  }

  function adaptFps(ms) {
    state.frameMs = ms;
    state.warm++;
    if (ms > 20) state.slowFrames++;
    else state.slowFrames = Math.max(0, state.slowFrames - 1);
    if (state.warm < 55) return;
    if (state.slowFrames > 10 && state.density > 0.5) {
      state.density = Math.max(0.5, state.density * 0.86);
      state.slowFrames = 0;
      trimPetals();
    } else if (ms < 14 && state.density < 1 && state.slowFrames === 0) {
      state.density = Math.min(1, state.density + 0.02);
    }
  }

  function trimPetals() {
    var target = petalCount();
    var nFront = Math.round(target * 0.24);
    var nBack = Math.max(18, target - nFront);
    if (state.petals.length > nBack) state.petals.length = nBack;
    if (state.front.length > nFront) state.front.length = nFront;
  }

  function loop(ts) {
    if (!state.running) return;
    if (!document.getElementById('tet-petals') || !document.getElementById('tet-petals-front')) {
      stopLoop();
      return;
    }
    var W = innerWidth, H = innerHeight;
    if (document.hidden) {
      stopLoop();
      return;
    }
    var raw = ts - (state.last || ts);
    var dt = Math.min(34, raw) / 16.67;
    state.last = ts;
    if (!state.t0) state.t0 = ts;
    if (Math.random() < 0.012 * dt) state.windTarget = (Math.random() - 0.28) * 1.7;
    state.wind += (state.windTarget - state.wind) * 0.03 * dt;
    var now = ts;
    var p0 = performance.now();
    stepPetals(state.petals, W, H, dt, false, now);
    stepPetals(state.front, W, H, dt, true, now);
    stepResting(dt);
    stepMotes(W, H, dt);
    paintScene(W, H, ts);
    state.paintMs = performance.now() - p0;
    adaptFps(state.paintMs > 0 ? state.paintMs : (raw || 16.7));
    state.raf = requestAnimationFrame(loop);
  }

  function fillPetals(W, H) {
    var n = petalCount();
    var nFront = Math.round(n * 0.24);
    var nBack = Math.max(18, n - nFront);
    state.petals = [];
    state.front = [];
    state.resting = [];
    state.glintLive = 0;
    for (var i = 0; i < nBack; i++) {
      var bp = spawnPetal(W, H, true, false);
      if (i < Math.round(nBack * 0.62)) bp.depth = 0;
      else bp.depth = 1;
      if (bp.depth === 0) {
        bp.r = (cinematicScene() ? 6 : 5) + Math.random() * 5;
        bp.s = 0.26 + Math.random() * 0.32;
        bp.a = cinematicScene() ? 0.40 + Math.random() * 0.18 : 0.32 + Math.random() * 0.16;
      }
      state.petals.push(bp);
    }
    for (var j = 0; j < nFront; j++) state.front.push(spawnPetal(W, H, true, true));
    spawnMotes(W, H);
  }

  function startPetals() {
    ensureSprites();
    var rays = ensureCanvas('tet-rays', false);
    var back = ensureCanvas('tet-petals', false);
    var front = ensureCanvas('tet-petals-front', true);
    var ctxR = rays.getContext && rays.getContext('2d');
    var ctxB = back.getContext && back.getContext('2d');
    var ctxF = front.getContext && front.getContext('2d');
    if (!ctxB || !ctxF) return;
    if (ctxR) fitCanvas(rays, ctxR);
    fitCanvas(back, ctxB);
    fitCanvas(front, ctxF);
    var W = innerWidth, H = innerHeight;
    var sceneKey = (cinematicScene() ? 'cine' : 'page') + (overlayLow() ? ':ov' : '') + ':' + W + 'x' + H;
    if (reducedMotion()) {
      stopLoop();
      if (!state.motes.length) spawnMotes(W, H);
      drawStatic(W, H);
      state.sceneKey = sceneKey;
      return;
    }
    if (state.running && state.sceneKey === sceneKey && state.petals.length) {
      return;
    }
    fillPetals(W, H);
    state.last = 0;
    state.warm = 0;
    state.density = 1;
    state.slowFrames = 0;
    state.staticDrawn = false;
    state.sceneKey = sceneKey;
    if (!state.running) {
      state.running = true;
      state.raf = requestAnimationFrame(loop);
    }
  }

  function teardown() {
    stopLoop();
    ['tet-bg', 'tet-rays', 'tet-petals', 'tet-petals-front', 'tet-ribbon', 'tet-greet'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    document.documentElement.classList.remove('tet2027');
    applyMeta();
  }

  function apply() {
    var on = tetOn();
    state.on = on;
    if (!on) {
      var gate = document.getElementById('gate');
      if (gate && !gate.hidden) {
        ensureBg();
        startPetals();
        applyMeta();
        return;
      }
      teardown();
      return;
    }
    document.documentElement.classList.add('tet2027');
    applyMeta();
    if (!document.body) return;
    ensureBg();
    ensureRibbon();
    startPetals();
    showGreeting(false);
    refreshGreetingText();
  }

  function maybeShowGreeting() {
    if (!tetOn()) return;
    if (gateOpen()) return;
    showGreeting(false);
  }

  function onIdentity() {
    refreshGreetingText();
    maybeShowGreeting();
  }

  function orbWish() {
    if (!tetOn()) return;
    if (window.__HP_TEST_ROLE) return;
    var day = '';
    try { day = new Date().toISOString().slice(0, 10); } catch (e) { day = String(Date.now()); }
    try { if (localStorage.getItem(ORB_WISH_KEY) === day) return; } catch (e2) {}
    var ov = document.getElementById('kv-jarvis-overlay');
    if (!ov || ov.hidden) return;
    try {
      if (window.HPVoice && window.HPVoice.muted && window.HPVoice.muted()) return;
      if (window.HPVoice && window.HPVoice.speaking && window.HPVoice.speaking()) return;
      if (window.HPVoice && typeof window.HPVoice.speak === 'function') {
        try { localStorage.setItem(ORB_WISH_KEY, day); } catch (e3) {}
        window.HPVoice.speak(greetCopy().voice);
      }
    } catch (e4) {}
  }

  function watchOrb() {
    var seen = false;
    var check = function () {
      var ov = document.getElementById('kv-jarvis-overlay');
      if (!ov) return;
      if (!ov.hidden && !seen) {
        seen = true;
        setTimeout(orbWish, 700);
        if (state.on) startPetals();
      }
      if (ov.hidden) {
        seen = false;
        if (state.on) startPetals();
      }
    };
    var mo = new MutationObserver(check);
    var attach = function () {
      var ov = document.getElementById('kv-jarvis-overlay');
      if (ov) mo.observe(ov, { attributes: true, attributeFilter: ['hidden'] });
    };
    attach();
    setTimeout(attach, 800);
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest && e.target.closest('#kv-mini-orb,#fab,#kv-goi-pi,#mybug');
      if (t) setTimeout(function () { attach(); check(); }, 50);
    }, true);
  }

  function watchGate() {
    var g = document.getElementById('gate');
    if (!g) return;
    var mo = new MutationObserver(function () {
      if (g.hidden) setTimeout(maybeShowGreeting, 80);
      if (state.on || !g.hidden) startPetals();
    });
    mo.observe(g, { attributes: true, attributeFilter: ['hidden'] });
  }

  function onResize() {
    if (!state.on && !gateOpen()) return;
    var rays = document.getElementById('tet-rays');
    var back = document.getElementById('tet-petals');
    var front = document.getElementById('tet-petals-front');
    var ctxR = rays && rays.getContext && rays.getContext('2d');
    var ctxB = back && back.getContext && back.getContext('2d');
    var ctxF = front && front.getContext && front.getContext('2d');
    if (rays && ctxR) fitCanvas(rays, ctxR);
    if (back && ctxB) fitCanvas(back, ctxB);
    if (front && ctxF) fitCanvas(front, ctxF);
    if (reducedMotion()) drawStatic(innerWidth, innerHeight);
  }

  function boot() {
    apply();
    watchGate();
    watchOrb();
    document.addEventListener('visibilitychange', function () {
      if (!state.on && !gateOpen()) return;
      if (document.hidden) { stopLoop(); return; }
      if (!reducedMotion() && !state.running) startPetals();
    });
    window.addEventListener('hashchange', function () {
      if (!state.on) return;
      ensureBg();
      startPetals();
    });
    window.addEventListener('resize', onResize);
    try {
      if (window.matchMedia) {
        matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyMeta);
        matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', function () {
          if (state.on || gateOpen()) startPetals();
        });
      }
    } catch (e) {}
    document.addEventListener('click', function (e) {
      if (e.target && e.target.id === 'tet-greet') hideGreeting();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hideGreeting();
    });
    setInterval(function () {
      refreshGreetingText();
      var want = tetOn();
      if (want !== state.on) apply();
    }, 20000);
    waitIdentity(2500).then(function () {
      if (!identityReady()) return waitIdentity(1500);
    }).then(function () { maybeShowGreeting(); refreshGreetingText(); });
    setTimeout(function () { refreshGreetingText(); }, 1200);
    setTimeout(function () { refreshGreetingText(); }, 2800);
  }

  function forceGlints(n) {
    n = n || 3;
    var lists = [state.front, state.petals];
    var made = 0;
    var W = innerWidth, H = innerHeight;
    state.glintLive = 0;
    var cand = [];
    for (var L = 0; L < lists.length; L++) {
      for (var i = 0; i < lists[L].length; i++) {
        var p = lists[L][i];
        if (p.depth === 0) continue;
        cand.push(p);
      }
    }
    cand.sort(function (a, b) {
      var ab = inSunBeam(a, W, H) ? 1 : 0;
      var bb = inSunBeam(b, W, H) ? 1 : 0;
      if (bb !== ab) return bb - ab;
      return b.r - a.r;
    });
    for (var c = 0; c < cand.length && made < n; c++) {
      cand[c].glint = 1;
      cand[c].glintDur = 280;
      cand[c].glintAge = 110;
      cand[c].lastGlint = performance.now();
      made++;
      state.glintLive++;
    }
    paintScene(W, H, performance.now());
    return made;
  }

  window.HPTet = {
    THEME: THEME,
    on: tetOn,
    apply: apply,
    seasonOpen: seasonOpen,
    greetCopy: greetCopy,
    showGreeting: showGreeting,
    onIdentity: onIdentity,
    petalsRunning: function () { return !!state.running; },
    petalCount: petalCount,
    livePetalCount: function () { return state.petals.length + state.front.length + state.resting.length; },
    lastFrameMs: function () { return state.paintMs || state.frameMs; },
    density: function () { return state.density; },
    adaptFps: adaptFps,
    forceGlints: forceGlints,
    glintLive: function () { return state.glintLive; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
