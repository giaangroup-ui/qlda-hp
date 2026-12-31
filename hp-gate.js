/* QLDA Hợp Phát – cổng chào chỉ còn quả cầu J.A.R.V.I.S. */
(function () {
  'use strict';

  var G = {
    phase: 'idle',
    greeted: false,
    entered: false,
    lastTap: 0,
    taps: [],
    tapTimer: 0,
    lastLine: -1,
    rec: null,
    recGen: 0,
    raf: 0,
    silence: 0,
    heard: '',
    micDenied: false,
    srMissing: false,
    holdTimer: 0,
    held: false,
    chat: []
  };

  function $(id) { return document.getElementById(id); }
  function gateEl() { return $('gate'); }
  function visible() {
    var g = gateEl();
    return !!(g && !g.hidden);
  }

  function prefGateOn() {
    try {
      var v = localStorage.getItem('hp-gate');
      return v !== '0';
    } catch (e) {
      return true;
    }
  }

  function seen() {
    try { return sessionStorage.getItem('hp-gate') === '1'; } catch (e) { return false; }
  }

  function markSeen() {
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
  }

  function audioUnlocked() {
    try { return sessionStorage.getItem('hp-audio-unlocked') === '1'; } catch (e) { return false; }
  }

  function markUnlocked() {
    try { sessionStorage.setItem('hp-audio-unlocked', '1'); } catch (e) {}
  }

  function muted() {
    try { return !!(window.HPVoice && HPVoice.muted && HPVoice.muted()); } catch (e) { return false; }
  }

  function nrm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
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

  function addr() {
    try {
      if (window.__HP && typeof window.__HP.myAddr === 'function') {
        var M = window.__HP.myAddr();
        if (M && M.xung) return M;
      }
    } catch (e) {}
    try {
      if (!identityReady()) return { xung: 'bạn', Xung: 'Bạn', goi: 'bạn' };
      if (window.__HP && window.__HP.S && window.__HP.S.owner) {
        return { xung: 'anh', Xung: 'Anh', goi: 'anh Gia Ân' };
      }
      if (window.__HP && typeof window.__HP.getMemberAddressing === 'function') {
        var pid = window.__HP.myPid && window.__HP.myPid();
        if (pid) {
          var A = window.__HP.getMemberAddressing(pid);
          if (A && A.xung) return A;
        }
      }
    } catch (e2) {}
    return { xung: 'bạn', Xung: 'Bạn', goi: 'bạn' };
  }

  function cap(text, on) {
    var el = $('gate-cap');
    if (!el) return;
    if (!on || !text) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = text;
  }

  function hint(on) {
    var el = $('gate-hint');
    if (!el) return;
    el.hidden = !on;
  }

  function needHint() {
    return !!(G.micDenied || G.srMissing);
  }

  function setPhase(p) {
    G.phase = p;
    var g = gateEl();
    if (g) g.classList.toggle('talk', p === 'speaking' || p === 'listening');
  }

  function paint() {
    var cv = $('gate-orb');
    if (!cv || !visible()) return;
    try {
      if (window.KV_VOICE_SESSION && KV_VOICE_SESSION.paintOrb) KV_VOICE_SESSION.paintOrb(cv, G.phase === 'idle' ? 'idle' : G.phase);
    } catch (e) {}
  }

  function loop() {
    G.raf = 0;
    if (!visible()) return;
    paint();
    G.raf = requestAnimationFrame(loop);
  }

  function startPaint() {
    if (!G.raf) G.raf = requestAnimationFrame(loop);
  }

  function stopPaint() {
    if (G.raf) cancelAnimationFrame(G.raf);
    G.raf = 0;
  }

  function squish() {
    var cv = $('gate-orb');
    if (!cv) return;
    cv.classList.add('squish');
    setTimeout(function () { cv.classList.remove('squish'); }, 140);
  }

  function pickLine() {
    var A = addr();
    var X = A.Xung || 'Bạn';
    var x = A.xung || 'bạn';
    var lines = [
      'Á! ' + X + ' làm em đau đó nha!',
      X + ' sao chọc em vậy nè!',
      'Ui da, nhẹ tay thôi ạ!',
      'Ơ, ' + x + ' chạm em rồi kìa!',
      'Hihi, em đây, quả cầu của Hợp Phát nè!'
    ];
    var i = Math.floor(Math.random() * lines.length);
    if (i === G.lastLine) i = (i + 1) % lines.length;
    G.lastLine = i;
    var tet = document.documentElement.classList.contains('tet2027');
    var invite = tet
      ? ' Chúc mừng năm mới! ' + X + ' nói OK là em mở cửa vào app, hoặc cứ nói chuyện với em luôn nha.'
      : ' ' + X + ' nói OK là em mở cửa vào app, hoặc cứ nói chuyện với em luôn nha.';
    return lines[i] + invite;
  }

  function stopListen() {
    G.recGen++;
    clearTimeout(G.silence);
    G.silence = 0;
    var rec = G.rec;
    G.rec = null;
    if (rec) {
      try { rec.onresult = rec.onerror = rec.onend = rec.onstart = null; } catch (e) {}
      try { rec.stop(); } catch (e2) {}
      try { rec.abort(); } catch (e3) {}
    }
  }

  function armMic() {
    try { window.HPVoice && HPVoice.listenMic && HPVoice.listenMic(); } catch (e) {}
    try {
      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'play-and-record'; } catch (e2) {
          try { navigator.audioSession.type = 'auto'; } catch (e3) {}
        }
      }
    } catch (e4) {}
  }

  function isEnter(text) {
    var t = nrm(text);
    if (!t) return false;
    var words = t.split(' ');
    if (words.length > 6) return false;
    if (/^(ok|oke|okay|o ke|ok e|ok em|ok nhe|ok nha)$/.test(t)) return true;
    if (/^(vao|vao app|vao di|mo cua|dong y|duoc|duoc roi|vao luon)$/.test(t)) return true;
    if (/^(ok|oke|o ke)\b/.test(t) && t.length <= 16) return true;
    return false;
  }

  async function speak(text) {
    cap(text, true);
    setPhase('speaking');
    if (muted() || !window.HPVoice || typeof HPVoice.speak !== 'function') {
      await new Promise(function (r) { setTimeout(r, Math.min(2200, 700 + String(text).length * 18)); });
      return;
    }
    try {
      HPVoice.unlock && HPVoice.unlock();
      await HPVoice.speak(text);
    } catch (e) {}
  }

  async function askAi(text) {
    var A = addr();
    var prompt = 'Bạn là quả cầu J.A.R.V.I.S. đứng ở cổng app QLDA Hợp Phát. Người dùng chưa vào app. Gọi họ là "' + (A.goi || A.xung) + '". Trả lời ngắn, vui, tiếng Việt, dưới 40 chữ. Nếu họ muốn vào app thì nhắc nói OK. Họ nói: ' + text;
    try {
      if (window.__HP && typeof window.__HP.kvAskAi === 'function') {
        var r = await window.__HP.kvAskAi([{ role: 'user', content: prompt }], { cache: false, max_tokens: 220 });
        var out = r && (r.text || (r.content && r.content[0] && r.content[0].text) || '');
        if (out) return String(out).trim();
      }
    } catch (e) {}
    try {
      if (window.__HP && window.__HP.S && typeof window.__HP.S.ai === 'function') {
        var r2 = await window.__HP.S.ai(prompt, { cache: false });
        if (r2 && r2.text) return String(r2.text).trim();
      }
    } catch (e2) {}
    return 'Em nghe rồi nè. ' + (A.Xung || 'Bạn') + ' nói OK là em mở cửa vào app nha.';
  }

  function enter() {
    if (G.entered) return;
    G.entered = true;
    stopListen();
    stopPaint();
    try { window.HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e) {}
    markSeen();
    var g = gateEl();
    if (g) g.hidden = true;
    document.documentElement.classList.remove('gate-open');
    cap('', false);
    try { window.__HP && window.__HP.kvSyncHome && window.__HP.kvSyncHome(); } catch (e2) {}
    try { window.HPTet && HPTet.apply && HPTet.apply(); } catch (e3) {}
    try { window.HPTetMusic && HPTetMusic.sync && HPTetMusic.sync(); } catch (e5) {}
    try { if (window.HPX && HPX._upd && HPX._upd.tryApply) setTimeout(function () { HPX._upd.tryApply(); }, 0); } catch (e4) {}
  }

  async function enterSpoken() {
    await waitIdentity(2500);
    if (!identityReady()) await waitIdentity(1500);
    var A = addr();
    await speak('Mời ' + (A.xung || 'bạn') + ' vào!');
    enter();
  }

  async function afterHeard(text) {
    if (!visible() || G.entered) return;
    var said = String(text || '').trim();
    if (!said) {
      startListen();
      return;
    }
    cap(said, true);
    if (isEnter(said)) {
      await enterSpoken();
      return;
    }
    setPhase('thinking');
    cap('Em đang nghĩ…', true);
    var reply = await askAi(said);
    if (!visible() || G.entered) return;
    await speak(reply);
    if (!visible() || G.entered) return;
    startListen();
  }

  function startListen() {
    if (!visible() || G.entered) return;
    stopListen();
    var Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      G.srMissing = true;
      setPhase('idle');
      hint(true);
      cap('Chạm 3 lần để vào app', true);
      return;
    }
    armMic();
    var gen = ++G.recGen;
    var rec;
    try { rec = new Ctor(); } catch (e) {
      G.srMissing = true;
      hint(true);
      cap('Chạm 3 lần để vào app', true);
      return;
    }
    G.rec = rec;
    window.__HP_GATE_SR = rec;
    rec.lang = 'vi-VN';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    G.heard = '';
    rec.onstart = function () {
      if (gen !== G.recGen) return;
      setPhase('listening');
      cap('Em đang nghe…', true);
    };
    rec.onresult = function (ev) {
      if (gen !== G.recGen) return;
      var said = '';
      var fin = false;
      for (var i = 0; i < ev.results.length; i++) {
        var r = ev.results[i];
        var bit = (r[0] && r[0].transcript) || '';
        if (bit) said += (said ? ' ' : '') + bit;
        if (r.isFinal) fin = true;
      }
      if (said) {
        G.heard = said.trim();
        cap(G.heard, true);
      }
      clearTimeout(G.silence);
      G.silence = setTimeout(function () {
        if (gen !== G.recGen) return;
        var t = G.heard;
        stopListen();
        afterHeard(t);
      }, fin ? 900 : 1000);
    };
    rec.onerror = function (ev) {
      if (gen !== G.recGen) return;
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') {
        G.micDenied = true;
        setPhase('idle');
        hint(true);
        cap('Chạm 3 lần để vào app', true);
      }
    };
    rec.onend = function () {
      if (gen !== G.recGen) return;
      if (G.heard) {
        var t = G.heard;
        G.heard = '';
        afterHeard(t);
      } else if (visible() && !G.entered && G.phase === 'listening') {
        setTimeout(function () { if (visible() && !G.entered && !G.rec) startListen(); }, 240);
      }
    };
    try { rec.start(); } catch (e) {
      G.srMissing = true;
      hint(true);
      cap('Chạm 3 lần để vào app', true);
    }
  }

  async function greet() {
    if (!visible() || G.entered) return;
    if (G.greetWait) return G.greetWait;
    G.greetWait = (async function () {
      await waitIdentity(2500);
      if (!identityReady()) await waitIdentity(1500);
      if (!visible() || G.entered) return;
      G.greeted = true;
      var line = pickLine();
      await speak(line);
      if (!visible() || G.entered) return;
      if (muted()) {
        setPhase('idle');
        cap(line, true);
        return;
      }
      startListen();
      if (needHint()) hint(true);
    })();
    try { await G.greetWait; } finally { G.greetWait = null; }
  }

  function unlock() {
    try { window.HPVoice && HPVoice.unlock && HPVoice.unlock(); } catch (e) {}
    markUnlocked();
  }

  async function afterTapWindow() {
    if (!visible() || G.entered) return;
    if (muted()) {
      if (!G.greeted) {
        await waitIdentity(2500);
        if (!identityReady()) await waitIdentity(1500);
        if (!visible() || G.entered) return;
        G.greeted = true;
        cap(pickLine(), true);
        if (needHint()) hint(true);
        return;
      }
      if (needHint()) hint(true);
      return;
    }

    if (G.phase === 'speaking') {
      try { HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e) {}
      startListen();
      return;
    }

    if (!G.greeted) {
      await greet();
      if (needHint()) hint(true);
      return;
    }

    if (needHint()) {
      hint(true);
      cap('Chạm 3 lần để vào app', true);
      return;
    }

    startListen();
  }

  function onTap() {
    if (!visible() || G.entered || G.held) return;
    squish();
    unlock();
    try { window.HPTetMusic && HPTetMusic.unlock && HPTetMusic.unlock(); } catch (e) {}
    var now = Date.now();
    G.taps = (G.taps || []).filter(function (t) { return now - t <= 1200; });
    G.taps.push(now);
    G.lastTap = now;
    if (G.taps.length >= 3) {
      G.taps = [];
      clearTimeout(G.tapTimer);
      G.tapTimer = 0;
      try { HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e2) {}
      enter();
      return;
    }
    clearTimeout(G.tapTimer);
    G.tapTimer = setTimeout(function () {
      G.tapTimer = 0;
      afterTapWindow();
    }, 400);
  }

  function bindOrb() {
    var cv = $('gate-orb');
    if (!cv || cv.dataset.bound) return;
    cv.dataset.bound = '1';
    cv.addEventListener('pointerdown', function () {
      G.held = false;
      clearTimeout(G.holdTimer);
      G.holdTimer = setTimeout(function () {
        G.held = true;
        enter();
      }, 1100);
    });
    cv.addEventListener('pointerup', function () { clearTimeout(G.holdTimer); });
    cv.addEventListener('pointercancel', function () { clearTimeout(G.holdTimer); });
    cv.addEventListener('click', function (e) {
      e.preventDefault();
      onTap();
    });
  }

  function show() {
    var g = gateEl();
    if (!g) return;
    if (!prefGateOn()) return;
    if (seen()) return;
    G.entered = false;
    G.greeted = false;
    G.taps = [];
    clearTimeout(G.tapTimer);
    G.tapTimer = 0;
    G.micDenied = false;
    G.srMissing = !(window.SpeechRecognition || window.webkitSpeechRecognition);
    hint(G.srMissing);
    g.hidden = false;
    document.documentElement.classList.add('gate-open');
    bindOrb();
    cap('', false);
    setPhase('idle');
    startPaint();
    try { var cv = $('gate-orb'); if (cv) cv.setAttribute('tabindex', '0'); } catch (e) {}
    if (audioUnlocked() && !muted()) {
      waitIdentity(2500).then(function () {
        if (!identityReady()) return waitIdentity(1500);
      }).then(function () {
        if (visible() && !G.greeted && !G.entered) greet();
      });
    }
  }

  function onIdentity() {
    if (!visible() || G.entered || G.greeted) return;
    if (audioUnlocked() && !muted()) greet();
  }

  function cvFocus() {
    var cv = $('gate-orb');
    if (cv) cv.focus && cv.setAttribute('tabindex', '0');
    if (cv) cv.focus();
  }

  window.HPGate = {
    show: show,
    enter: enter,
    tap: onTap,
    hear: function (text) { return afterHeard(text); },
    phase: function () { return G.phase; },
    greeted: function () { return G.greeted; },
    visible: visible,
    onIdentity: onIdentity,
    addr: addr
  };
})();
