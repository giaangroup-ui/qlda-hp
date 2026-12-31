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
    var small = Math.min(innerWidth, innerHeight) < 430;
    return mem <= 2 || (cores <= 4 && small) || (small && (navigator.maxTouchPoints || 0) > 0 && innerWidth < 400);
  }

  function petalCount() {
    if (lowPower()) return 14;
    if (innerWidth < 800) return 26;
    return 46;
  }

  function yearLabel() {
    var d = new Date();
    return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
  }

  function addressing() {
    try {
      if (window.__HP && window.__HP.S && window.__HP.S.owner) {
        return { goi: 'anh Gia Ân', xung: 'anh', Xung: 'Anh', Goi: 'Anh Gia Ân' };
      }
    } catch (e) {}
    try {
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
    if (!tetOn()) return '#00463c';
    return dark ? '#4a1530' : '#9f1239';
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

  function ensureCanvas() {
    var cv = document.getElementById('tet-petals');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = 'tet-petals';
      cv.setAttribute('aria-hidden', 'true');
      document.body.prepend(cv);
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

  function spawnPetal(W, H, scatter) {
    var blossom = Math.random() < 0.38;
    return {
      x: Math.random() * W,
      y: scatter ? Math.random() * H : -12 - Math.random() * H * 0.2,
      r: blossom ? 5.5 + Math.random() * 7.5 : 4 + Math.random() * 6,
      s: 0.35 + Math.random() * 0.85,
      drift: (Math.random() - 0.5) * 0.6,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.04,
      flutter: Math.random() * Math.PI * 2,
      vf: 0.04 + Math.random() * 0.06,
      blossom: blossom,
      hue: Math.random(),
      a: 0.55 + Math.random() * 0.4
    };
  }

  function petalColor(p) {
    if (p.hue < 0.33) return 'rgba(255, 182, 193, ' + p.a + ')';
    if (p.hue < 0.66) return 'rgba(255, 158, 181, ' + p.a + ')';
    return 'rgba(244, 114, 152, ' + p.a + ')';
  }

  function drawPetal(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    var flap = 0.62 + 0.38 * Math.abs(Math.cos(p.flutter));
    ctx.scale(1, flap);
    if (p.blossom) {
      ctx.fillStyle = petalColor(p);
      for (var i = 0; i < 5; i++) {
        ctx.rotate((Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -p.r * 0.52, p.r * 0.34, p.r * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.fillStyle = 'rgba(246, 211, 106, ' + Math.min(1, p.a + 0.15) + ')';
      ctx.arc(0, 0, p.r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = petalColor(p);
      ctx.beginPath();
      ctx.moveTo(0, -p.r);
      ctx.bezierCurveTo(p.r * 0.9, -p.r * 0.4, p.r * 0.7, p.r * 0.7, 0, p.r);
      ctx.bezierCurveTo(-p.r * 0.7, p.r * 0.7, -p.r * 0.9, -p.r * 0.4, 0, -p.r);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawStatic(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);
    var n = Math.min(18, petalCount());
    for (var i = 0; i < n; i++) {
      var p = spawnPetal(W, H, true);
      p.y = (i / n) * H;
      drawPetal(ctx, p);
    }
    state.staticDrawn = true;
  }

  function stopLoop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function loop(ts) {
    if (!state.running) return;
    var cv = document.getElementById('tet-petals');
    if (!cv) { stopLoop(); return; }
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) { stopLoop(); return; }
    var W = innerWidth, H = innerHeight;
    if (document.hidden) {
      state.raf = requestAnimationFrame(loop);
      return;
    }
    var dt = Math.min(34, ts - (state.last || ts)) / 16.67;
    state.last = ts;
    if (Math.random() < 0.012 * dt) state.windTarget = (Math.random() - 0.28) * 1.7;
    state.wind += (state.windTarget - state.wind) * 0.03 * dt;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < state.petals.length; i++) {
      var p = state.petals[i];
      p.flutter += p.vf * dt;
      p.rot += p.vr * dt;
      p.y += p.s * dt;
      p.x += (state.wind + p.drift + Math.sin(p.flutter) * 0.45) * dt;
      if (p.y > H + 16) {
        state.petals[i] = spawnPetal(W, H, false);
        continue;
      }
      if (p.x < -20) p.x = W + 16;
      if (p.x > W + 20) p.x = -16;
      drawPetal(ctx, p);
    }
    state.raf = requestAnimationFrame(loop);
  }

  function startPetals() {
    var cv = ensureCanvas();
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return;
    fitCanvas(cv, ctx);
    var W = innerWidth, H = innerHeight;
    if (reducedMotion()) {
      stopLoop();
      drawStatic(ctx, W, H);
      return;
    }
    var n = petalCount();
    state.petals = [];
    for (var i = 0; i < n; i++) state.petals.push(spawnPetal(W, H, true));
    state.last = 0;
    state.staticDrawn = false;
    if (!state.running) {
      state.running = true;
      state.raf = requestAnimationFrame(loop);
    }
  }

  function teardown() {
    stopLoop();
    ['tet-bg', 'tet-petals', 'tet-ribbon', 'tet-greet'].forEach(function (id) {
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
      }
      if (ov.hidden) seen = false;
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
    var cv = document.getElementById('tet-petals');
    var ctx = cv && cv.getContext && cv.getContext('2d');
    if (cv && ctx) {
      fitCanvas(cv, ctx);
      if (reducedMotion()) drawStatic(ctx, innerWidth, innerHeight);
    }
  }

  function boot() {
    apply();
    watchGate();
    watchOrb();
    document.addEventListener('visibilitychange', function () {
      if (!state.on) return;
      if (!document.hidden && !reducedMotion() && !state.running) startPetals();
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
    setTimeout(maybeShowGreeting, 400);
    setTimeout(refreshGreetingText, 1200);
    setTimeout(refreshGreetingText, 2800);
  }

  window.HPTet = {
    THEME: THEME,
    on: tetOn,
    apply: apply,
    seasonOpen: seasonOpen,
    greetCopy: greetCopy,
    showGreeting: showGreeting
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
