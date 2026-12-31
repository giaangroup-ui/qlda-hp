/* QLDA Hợp Phát – nhạc Tết tự soạn bằng Web Audio (không dùng bài hát có bản quyền).
   Ngũ cung, tiếng đàn tranh / sáo giả lập, trống nhẹ. Vòng 72 giây. */
(function () {
  'use strict';

  var PREF_KEY = 'hp-tetnhac';
  var LOOP_SEC = 72;
  var BASE_VOL = 0.28;
  var DUCK_VOL = 0.05;
  var PENTA = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00];

  var M = {
    ctx: null,
    master: null,
    playing: false,
    unlocked: false,
    ducked: false,
    loopTimer: 0,
    watchTimer: 0,
    startedAt: 0
  };

  function tetOn() {
    try {
      if (window.HPTet && typeof HPTet.on === 'function') return !!HPTet.on();
    } catch (e) {}
    try {
      var v = localStorage.getItem('hp-tet2027');
      if (v === '0') return false;
      if (v === '1') return true;
      var t = Date.now();
      return t >= Date.parse('2026-12-31T00:00:00') && t < Date.parse('2027-03-01T00:00:00');
    } catch (e2) {
      return false;
    }
  }

  function prefOn() {
    if (!tetOn()) return false;
    try {
      var v = localStorage.getItem(PREF_KEY);
      if (v === '0') return false;
      if (v === '1') return true;
    } catch (e) {}
    return true;
  }

  function setPref(on) {
    try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch (e) {}
    syncUi();
    if (on) start(true);
    else stop();
  }

  function muted() {
    try { return !!(window.HPVoice && HPVoice.muted && HPVoice.muted()); } catch (e) { return false; }
  }

  function clearMedia() {
    try { window.HPVoice && HPVoice.clearMediaSession && HPVoice.clearMediaSession(); } catch (e) {}
    try {
      if (!navigator.mediaSession) return;
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
    } catch (e2) {}
  }

  function busyAudio() {
    try {
      if (window.HPVoice && ((HPVoice.speaking && HPVoice.speaking()) || (HPVoice.isSpeaking && HPVoice.isSpeaking()))) return true;
    } catch (e) {}
    try {
      if (window.HPGate && HPGate.visible && HPGate.visible()) {
        var p = HPGate.phase && HPGate.phase();
        if (p === 'listening' || p === 'speaking' || p === 'thinking') return true;
      }
    } catch (e2) {}
    try {
      if (window.KV_VOICE_SESSION && KV_VOICE_SESSION.active && KV_VOICE_SESSION.active()) {
        var ph = KV_VOICE_SESSION.phase && KV_VOICE_SESSION.phase();
        if (ph === 'listening' || ph === 'speaking' || ph === 'thinking' || ph === 'paused') return true;
      }
    } catch (e3) {}
    try {
      if (window.__HP && window.__HP.S && window.__HP.S.dicOn) return true;
    } catch (e4) {}
    try {
      if (document.querySelector('#kv-jarvis-overlay:not([hidden])')) {
        var cap = document.getElementById('kv-jarvis-status');
        if (cap && /nghe|nói|Đang nghe/i.test(cap.textContent || '')) return true;
      }
    } catch (e5) {}
    return false;
  }

  function ensureCtx() {
    if (M.ctx) return M.ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    M.ctx = new AC();
    M.master = M.ctx.createGain();
    M.master.gain.value = 0;
    M.master.connect(M.ctx.destination);
    return M.ctx;
  }

  function setVol(v) {
    if (!M.master || !M.ctx) return;
    try {
      M.master.gain.cancelScheduledValues(M.ctx.currentTime);
      M.master.gain.setTargetAtTime(Math.max(0, v), M.ctx.currentTime, 0.08);
    } catch (e) {
      try { M.master.gain.value = v; } catch (e2) {}
    }
  }

  function pluck(freq, t, dur, vol, type) {
    var ctx = M.ctx;
    if (!ctx || !M.master) return;
    var o = ctx.createOscillator();
    var o2 = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'triangle';
    o2.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 2.01, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.018);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, t + Math.min(0.22, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    o2.connect(g);
    g.connect(M.master);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.02);
    o2.stop(t + dur + 0.02);
  }

  function sao(freq, t, dur, vol) {
    var ctx = M.ctx;
    if (!ctx || !M.master) return;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    var lfo = ctx.createOscillator();
    var lg = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    lfo.frequency.value = 5.2;
    lg.gain.value = 3.4;
    lfo.connect(lg);
    lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(M.master);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.02);
    lfo.stop(t + dur + 0.02);
  }

  function drum(t, vol) {
    var ctx = M.ctx;
    if (!ctx || !M.master) return;
    var n = Math.floor(ctx.sampleRate * 0.08);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4);
    var src = ctx.createBufferSource();
    var f = ctx.createBiquadFilter();
    var g = ctx.createGain();
    src.buffer = buf;
    f.type = 'bandpass';
    f.frequency.value = 180;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(f);
    f.connect(g);
    g.connect(M.master);
    src.start(t);
  }

  function scheduleLoop(t0) {
    var beat = 60 / 92;
    var melody = [0, 2, 4, 5, 4, 2, 0, 4, 5, 7, 5, 4, 2, 0, 2, 4];
    var bars = Math.floor(LOOP_SEC / (beat * 4));
    for (var b = 0; b < bars; b++) {
      for (var i = 0; i < 4; i++) {
        var t = t0 + (b * 4 + i) * beat;
        if (t - t0 >= LOOP_SEC) break;
        var deg = melody[(b * 4 + i) % melody.length];
        pluck(PENTA[deg], t, beat * 0.92, 0.11, 'triangle');
        if (i === 0) drum(t, 0.07);
        if (i === 2) drum(t, 0.045);
        if (i === 0 && b % 2 === 0) sao(PENTA[Math.min(PENTA.length - 1, deg + 3)], t + beat * 0.1, beat * 1.6, 0.045);
      }
    }
  }

  function armLoop() {
    clearTimeout(M.loopTimer);
    if (!M.playing || !M.ctx) return;
    scheduleLoop(M.ctx.currentTime + 0.04);
    M.loopTimer = setTimeout(armLoop, (LOOP_SEC - 0.12) * 1000);
  }

  function start(fromPref) {
    if (!prefOn() || muted() || document.hidden) return;
    if (!M.unlocked && !fromPref) return;
    var ctx = ensureCtx();
    if (!ctx) return;
    var go = function () {
      if (!prefOn() || muted() || document.hidden) return;
      M.playing = true;
      M.startedAt = Date.now();
      applyDuck();
      if (!M.loopTimer) armLoop();
      clearMedia();
      syncUi();
    };
    if (ctx.state !== 'running') {
      ctx.resume().then(go).catch(function () {});
    } else go();
  }

  function stop() {
    M.playing = false;
    M.ducked = false;
    clearTimeout(M.loopTimer);
    M.loopTimer = 0;
    try {
      if (M.master) M.master.gain.value = 0;
    } catch (e) {}
    setVol(0);
    try { if (M.ctx && M.ctx.state === 'running') M.ctx.suspend(); } catch (e2) {}
    clearMedia();
    syncUi();
  }

  function applyDuck() {
    if (!M.playing) return;
    if (muted() || document.hidden) {
      stop();
      return;
    }
    M.ducked = busyAudio();
    setVol(M.ducked ? DUCK_VOL : BASE_VOL);
  }

  function unlock() {
    M.unlocked = true;
    try { sessionStorage.setItem('hp-audio-unlocked', '1'); } catch (e) {}
    if (prefOn() && !muted() && !document.hidden) start(true);
  }

  function syncUi() {
    var on = prefOn();
    var btn = document.getElementById('tet-music-btn');
    if (btn) {
      btn.hidden = !tetOn();
      btn.setAttribute('aria-pressed', String(on && !muted()));
      btn.title = on ? 'Tắt nhạc Tết' : 'Bật nhạc Tết';
      btn.setAttribute('aria-label', on ? 'Tắt nhạc Tết' : 'Bật nhạc Tết');
    }
  }

  function sync() {
    syncUi();
    if (!prefOn() || muted() || document.hidden) stop();
    else if (M.unlocked) start(true);
  }

  function watch() {
    if (M.watchTimer) return;
    M.watchTimer = setInterval(function () {
      if (!M.playing) return;
      applyDuck();
      clearMedia();
    }, 280);
  }

  function boot() {
    syncUi();
    watch();
    document.addEventListener('pointerdown', function () { unlock(); }, { passive: true, capture: true });
    document.addEventListener('keydown', function () { unlock(); }, { passive: true, capture: true });
    document.addEventListener('hp-voice', function (e) {
      var d = (e && e.detail) || {};
      if (d.state === 'mute') {
        if (d.muted) stop();
        else if (M.unlocked) start(true);
        return;
      }
      applyDuck();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop();
      else if (M.unlocked && prefOn() && !muted()) start(true);
    });
    var btn = document.getElementById('tet-music-btn');
    if (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        unlock();
        setPref(!prefOn());
      });
    }
    setInterval(syncUi, 8000);
  }

  window.HPTetMusic = {
    start: start,
    stop: stop,
    unlock: unlock,
    sync: sync,
    prefOn: prefOn,
    setPref: setPref,
    playing: function () { return !!M.playing; },
    ducked: function () { return !!M.ducked; },
    volume: function () { return M.master ? M.master.gain.value : 0; },
    ctxState: function () { return M.ctx ? M.ctx.state : 'none'; },
    unlocked: function () { return !!M.unlocked; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
