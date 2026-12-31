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
    wind: 0.18,
    windTarget: 0.22,
    last: 0,
    running: false,
    staticDrawn: false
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

  function petalCount() {
    var w = innerWidth;
    var phone = w < 800;
    var n;
    if (lowPower()) n = phone ? 36 : 72;
    else if (w >= 1400) n = 148;
    else if (w >= 960) n = 118;
    else n = phone ? 54 : 96;
    if (overlayLow()) n = Math.max(16, Math.round(n * 0.32));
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
      else document.body.prepend(cv);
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

  function spawnPetal(W, H, scatter, front) {
    var blossom = Math.random() < 0.42;
    return {
      x: Math.random() * W,
      y: scatter ? Math.random() * H : -18 - Math.random() * H * 0.25,
      r: blossom ? 9 + Math.random() * 9 : 7 + Math.random() * 8,
      s: 0.4 + Math.random() * 0.9,
      drift: (Math.random() - 0.5) * 0.7,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.045,
      flutter: Math.random() * Math.PI * 2,
      vf: 0.04 + Math.random() * 0.06,
      blossom: blossom,
      hue: Math.random(),
      a: front ? 0.88 + Math.random() * 0.12 : 0.7 + Math.random() * 0.22,
      front: !!front
    };
  }

  function petalFill(p) {
    if (p.hue < 0.34) return 'rgba(244, 164, 184, ' + p.a + ')';
    if (p.hue < 0.67) return 'rgba(232, 120, 150, ' + p.a + ')';
    return 'rgba(255, 176, 196, ' + p.a + ')';
  }

  function drawPetal(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    var flap = 0.62 + 0.38 * Math.abs(Math.cos(p.flutter));
    ctx.scale(1, flap);
    ctx.shadowColor = 'rgba(136, 19, 55, 0.42)';
    ctx.shadowBlur = p.front ? 5 : 3;
    ctx.shadowOffsetY = 1.2;
    ctx.fillStyle = petalFill(p);
    ctx.strokeStyle = 'rgba(159, 18, 57, 0.92)';
    ctx.lineWidth = 1.25;
    if (p.blossom) {
      for (var i = 0; i < 5; i++) {
        ctx.rotate((Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -p.r * 0.52, p.r * 0.36, p.r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.fillStyle = 'rgba(232, 184, 74, 0.95)';
      ctx.arc(0, 0, p.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -p.r);
      ctx.bezierCurveTo(p.r * 0.95, -p.r * 0.42, p.r * 0.72, p.r * 0.72, 0, p.r);
      ctx.bezierCurveTo(-p.r * 0.72, p.r * 0.72, -p.r * 0.95, -p.r * 0.42, 0, -p.r);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStatic(ctx, W, H, front) {
    ctx.clearRect(0, 0, W, H);
    var n = Math.min(front ? 28 : 16, petalCount());
    for (var i = 0; i < n; i++) {
      var p = spawnPetal(W, H, true, front);
      p.y = ((i + 0.35) / n) * H;
      p.x = ((i * 47) % 100) / 100 * W;
      drawPetal(ctx, p);
    }
    state.staticDrawn = true;
  }

  function stopLoop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function stepPetals(list, W, H, dt, front) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      p.flutter += p.vf * dt;
      p.rot += p.vr * dt;
      p.y += p.s * dt;
      p.x += (state.wind + p.drift + Math.sin(p.flutter) * 0.45) * dt;
      if (p.y > H + 20) {
        list[i] = spawnPetal(W, H, false, front);
        continue;
      }
      if (p.x < -24) p.x = W + 18;
      if (p.x > W + 24) p.x = -18;
    }
  }

  function paintLayer(id, list, W, H) {
    var cv = document.getElementById(id);
    var ctx = cv && cv.getContext && cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < list.length; i++) drawPetal(ctx, list[i]);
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
    var dt = Math.min(34, ts - (state.last || ts)) / 16.67;
    state.last = ts;
    if (Math.random() < 0.012 * dt) state.windTarget = (Math.random() - 0.28) * 1.7;
    state.wind += (state.windTarget - state.wind) * 0.03 * dt;
    stepPetals(state.petals, W, H, dt, false);
    stepPetals(state.front, W, H, dt, true);
    paintLayer('tet-petals', state.petals, W, H);
    paintLayer('tet-petals-front', state.front, W, H);
    state.raf = requestAnimationFrame(loop);
  }

  function startPetals() {
    var back = ensureCanvas('tet-petals', false);
    var front = ensureCanvas('tet-petals-front', true);
    var ctxB = back.getContext && back.getContext('2d');
    var ctxF = front.getContext && front.getContext('2d');
    if (!ctxB || !ctxF) return;
    fitCanvas(back, ctxB);
    fitCanvas(front, ctxF);
    var W = innerWidth, H = innerHeight;
    if (reducedMotion()) {
      stopLoop();
      drawStatic(ctxB, W, H, false);
      drawStatic(ctxF, W, H, true);
      return;
    }
    var n = petalCount();
    var nFront = Math.round(n * 0.62);
    var nBack = Math.max(12, n - nFront);
    state.petals = [];
    state.front = [];
    for (var i = 0; i < nBack; i++) state.petals.push(spawnPetal(W, H, true, false));
    for (var j = 0; j < nFront; j++) state.front.push(spawnPetal(W, H, true, true));
    state.last = 0;
    state.staticDrawn = false;
    if (!state.running) {
      state.running = true;
      state.raf = requestAnimationFrame(loop);
    }
  }

  function teardown() {
    stopLoop();
    ['tet-bg', 'tet-petals', 'tet-petals-front', 'tet-ribbon', 'tet-greet'].forEach(function (id) {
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
    });
    mo.observe(g, { attributes: true, attributeFilter: ['hidden'] });
  }

  function onResize() {
    if (!state.on) return;
    var back = document.getElementById('tet-petals');
    var front = document.getElementById('tet-petals-front');
    var ctxB = back && back.getContext && back.getContext('2d');
    var ctxF = front && front.getContext && front.getContext('2d');
    if (back && ctxB) fitCanvas(back, ctxB);
    if (front && ctxF) fitCanvas(front, ctxF);
    if (reducedMotion()) {
      if (ctxB) drawStatic(ctxB, innerWidth, innerHeight, false);
      if (ctxF) drawStatic(ctxF, innerWidth, innerHeight, true);
    }
  }

  function boot() {
    apply();
    watchGate();
    watchOrb();
    document.addEventListener('visibilitychange', function () {
      if (!state.on) return;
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
          if (state.on) startPetals();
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

  window.HPTet = {
    THEME: THEME,
    on: tetOn,
    apply: apply,
    seasonOpen: seasonOpen,
    greetCopy: greetCopy,
    showGreeting: showGreeting,
    onIdentity: onIdentity,
    petalsRunning: function () { return !!state.running; },
    petalCount: petalCount
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
