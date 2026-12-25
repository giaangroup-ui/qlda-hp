/* QLDA Hợp Phát – phiên nói chuyện liên tục kiểu J.A.R.V.I.S. với Kiến Vàng.
   Bấm mic: mở quả cầu giữa màn hình, nghe liên tục, ngừng 3 giây thì gửi câu.
   Kiến Vàng nói xong thì tự nghe tiếp. Nói tạm biệt thì chào rồi vào màn hình nghỉ. */
(function () {
  'use strict';

  var SILENCE_MS = 3000;
  var COLORS = ['#00f5ff', '#8b5cf6', '#34d399', '#fbbf24', '#f43f5e'];
  var isIOS = /iP(hone|ad|od)/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);

  var S = {
    active: false,
    closing: false,
    phase: 'idle',
    rec: null,
    recOn: false,
    recGen: 0,
    finals: '',
    interim: '',
    lastHeard: 0,
    silenceTimer: 0,
    countTimer: 0,
    countLeft: 0,
    needTap: false,
    listenEnergy: 0.12,
    speakEnergy: 0.2,
    raf: 0,
    t0: 0,
    analyser: null,
    micStream: null,
    audioCtx: null,
    freq: null,
    replyWait: 0,
    speakWatch: 0,
    thinkAt: 0,
    speakUiTimer: 0,
    history: [],
    lastVoiceAt: 0,
    canvas: null,
    ctx: null,
    dpr: 1,
    cssSize: 240
  };

  function $(id) { return document.getElementById(id); }
  function host() { return window.__KVJarvisHost || null; }
  function hp() { return window.HPVoice || null; }
  function now() { return Date.now(); }

  function injectCss() {
    if ($('kv-jarvis-css')) return;
    var css = document.createElement('style');
    css.id = 'kv-jarvis-css';
    css.textContent = [
      '#kv-jarvis-overlay{position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow-y:auto;',
      'padding:max(18px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(18px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));',
      'background:rgba(4,14,18,.94);color:#e8f7ff;text-align:center;-webkit-tap-highlight-color:transparent;pointer-events:auto;touch-action:manipulation}',
      '#kv-jarvis-overlay[hidden]{display:none!important}',
      '#kv-jarvis-overlay:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 42%,rgba(0,245,255,.16),transparent 42%),radial-gradient(circle at 50% 58%,rgba(139,92,246,.12),transparent 48%)}',
      '#kv-jarvis-stage{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:14px;width:min(560px,100%)}',
      '#kv-jarvis-orbwrap{position:relative;width:240px;height:240px;display:grid;place-items:center}',
      '#kv-jarvis-canvas{width:240px;height:240px;display:block;cursor:pointer;border-radius:50%;background:transparent}',
      '#kv-jarvis-ring{position:absolute;inset:-10px;border-radius:50%;pointer-events:none;opacity:0;transition:opacity .2s}',
      '#kv-jarvis-ring.on{opacity:1}',
      '#kv-jarvis-ring svg{width:100%;height:100%;transform:rotate(-90deg)}',
      '#kv-jarvis-ring circle{fill:none;stroke-width:3.2;stroke-linecap:round}',
      '#kv-jarvis-ring .bg{stroke:rgba(255,255,255,.12)}',
      '#kv-jarvis-ring .fg{stroke:#00f5ff;filter:drop-shadow(0 0 6px #00f5ff)}',
      '#kv-jarvis-count{position:absolute;bottom:-6px;left:50%;transform:translateX(-50%);font:600 12px Inter,system-ui,sans-serif;color:#b8f6ff;letter-spacing:.04em;opacity:0}',
      '#kv-jarvis-count.on{opacity:1}',
      '#kv-jarvis-status{margin:8px 0 0;padding:7px 14px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(0,245,255,.28);font:600 13.5px Inter,system-ui,sans-serif;color:#d7fbff;max-width:100%}',
      '#kv-jarvis-caption{min-height:56px;width:100%;margin:0;padding:12px 14px;border-radius:16px;background:rgba(8,24,28,.72);border:1px solid rgba(139,92,246,.28);color:#f4fbff;font:500 16px/1.45 Inter,system-ui,sans-serif;white-space:pre-wrap}',
      '#kv-jarvis-tap{display:none;margin:0;color:#fbbf24;font:600 14px Inter,system-ui,sans-serif}',
      '#kv-jarvis-tap.on{display:block}',
      '#kv-jarvis-voices{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;width:100%;max-width:100%}',
      '#kv-jarvis-voices button{min-height:36px;padding:0 11px;border-radius:999px;border:1.5px solid rgba(0,245,255,.32);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 13px Inter,system-ui,sans-serif;white-space:nowrap}',
      '#kv-jarvis-voices button[aria-pressed=true]{background:#c8f169;color:#0b3a31;border-color:#c8f169}',
      '#kv-jarvis-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:4px}',
      '#kv-jarvis-actions button{min-height:46px;padding:0 16px;border-radius:999px;border:1.5px solid rgba(0,245,255,.35);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 14px Inter,system-ui,sans-serif}',
      '#kv-jarvis-end{border-color:rgba(244,63,94,.55)!important;background:rgba(244,63,94,.16)!important}',
      '@media(max-width:480px){#kv-jarvis-voices button{padding:0 9px;font-size:12.5px}}',
      '@media(min-width:768px){#kv-jarvis-orbwrap,#kv-jarvis-canvas{width:280px;height:280px}}'
    ].join('');
    document.head.appendChild(css);
  }

  function ensureDom() {
    injectCss();
    var ov = $('kv-jarvis-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'kv-jarvis-overlay';
    ov.hidden = true;
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Phiên nói chuyện với Kiến Vàng');
    ov.innerHTML = '<div id="kv-jarvis-stage">' +
      '<div id="kv-jarvis-orbwrap">' +
      '<div id="kv-jarvis-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="56"></circle><circle class="fg" id="kv-jarvis-ringfg" cx="60" cy="60" r="56" stroke-dasharray="351.86" stroke-dashoffset="351.86"></circle></svg></div>' +
      '<canvas id="kv-jarvis-canvas" width="240" height="240" aria-label="Quả cầu Kiến Vàng"></canvas>' +
      '<div id="kv-jarvis-count"></div></div>' +
      '<p id="kv-jarvis-status">🎙️ Đang nghe… (ngừng 3 giây để gửi)</p>' +
      '<p id="kv-jarvis-tap">Chạm quả cầu để nói tiếp</p>' +
      '<p id="kv-jarvis-caption" aria-live="polite">Anh nói đi, em đang nghe.</p>' +
      '<div id="kv-jarvis-voices" role="group" aria-label="Giọng Kiến Vàng"></div>' +
      '<div id="kv-jarvis-actions">' +
      '<button type="button" id="kv-jarvis-mute">🔊 Đang bật tiếng</button>' +
      '<button type="button" id="kv-jarvis-end">⏹ Kết thúc phiên nói chuyện</button>' +
      '</div></div>';
    document.body.appendChild(ov);
    S.canvas = $('kv-jarvis-canvas');
    S.ctx = S.canvas.getContext('2d');
    function overlayControl(el) {
      return !!(el && el.closest && el.closest('button, a, input, textarea, select, canvas, [data-mcg]'));
    }
    function swallowOverlay(e) {
      if (!e) return;
      try { e.stopPropagation(); } catch (err) {}
    }
    ov.addEventListener('pointerdown', swallowOverlay);
    ov.addEventListener('pointerup', swallowOverlay);
    ov.addEventListener('mousedown', swallowOverlay);
    ov.addEventListener('mouseup', swallowOverlay);
    ov.addEventListener('touchstart', swallowOverlay, { passive: true });
    ov.addEventListener('touchend', swallowOverlay, { passive: true });
    ov.addEventListener('click', function (e) {
      swallowOverlay(e);
      if (!overlayControl(e.target)) {
        try { e.preventDefault(); } catch (err) {}
      }
    });
    $('kv-jarvis-mute').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); toggleMute(); });
    $('kv-jarvis-end').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closeSession(false); });
    $('kv-jarvis-voices').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mcg]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      pickVoice(b.getAttribute('data-mcg'));
    });
    fillVoices();
    S.canvas.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onOrbTap(); });
    window.addEventListener('resize', resizeCanvas);
    return ov;
  }

  function resizeCanvas() {
    if (!S.canvas) return;
    var desk = window.innerWidth >= 768;
    S.cssSize = desk ? 280 : 240;
    S.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    S.canvas.style.width = S.cssSize + 'px';
    S.canvas.style.height = S.cssSize + 'px';
    S.canvas.width = Math.round(S.cssSize * S.dpr);
    S.canvas.height = Math.round(S.cssSize * S.dpr);
  }

  function setStatus(text) {
    var el = $('kv-jarvis-status');
    if (el) el.textContent = text;
  }
  function setCaption(text) {
    var el = $('kv-jarvis-caption');
    if (el) el.textContent = text || '';
  }
  function setTap(on) {
    S.needTap = !!on;
    var el = $('kv-jarvis-tap');
    if (el) el.classList.toggle('on', !!on);
  }
  function setPhase(phase) {
    S.phase = phase;
    if (!S.history.length || S.history[S.history.length - 1] !== phase) S.history.push(phase);
    if (phase === 'thinking') S.thinkAt = now();
    var ov = $('kv-jarvis-overlay');
    if (ov) ov.setAttribute('data-phase', phase);
    if (phase === 'listening') setStatus('🎙️ Đang nghe… (ngừng 3 giây để gửi)');
    else if (phase === 'thinking') setStatus('✨ Kiến Vàng đang suy nghĩ…');
    else if (phase === 'speaking') setStatus('🔊 Kiến Vàng đang trả lời… (chạm quả cầu để ngắt lời)');
    else if (phase === 'paused') setStatus('🎙️ Chạm quả cầu để nói tiếp');
  }
  function voiceList() {
    try {
      if (hp() && hp().VOICES && hp().VOICES.length) return hp().VOICES;
    } catch (e) {}
    return [
      { id: 'nu', icon: '👩', shortLabel: 'Hoài My' },
      { id: 'nam', icon: '👨', shortLabel: 'Nam Minh' },
      { id: 'trecon', icon: '🧒', shortLabel: 'Trẻ con' },
      { id: 'onggia', icon: '👴', shortLabel: 'Ông già' },
      { id: 'longtieng', icon: '🎬', shortLabel: 'Lồng tiếng' },
      { id: 'kechuyen', icon: '📖', shortLabel: 'Kể chuyện' }
    ];
  }
  function fillVoices() {
    var box = $('kv-jarvis-voices');
    if (!box) return;
    var cur = 'nu';
    try { if (hp() && hp().persona) cur = hp().persona(); } catch (e) {}
    var html = '';
    var list = voiceList();
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      html += '<button type="button" data-mcg="' + v.id + '" aria-pressed="' + String(v.id === cur) + '">' +
        (v.icon || '') + ' ' + (v.shortLabel || v.label || v.id) + '</button>';
    }
    box.innerHTML = html;
  }
  function syncVoices() {
    var box = $('kv-jarvis-voices');
    if (!box) return;
    if (!box.querySelector('[data-mcg]')) fillVoices();
    var cur = 'nu';
    try { if (hp() && hp().persona) cur = hp().persona(); } catch (e) {}
    var btns = box.querySelectorAll('[data-mcg]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', String(btns[i].getAttribute('data-mcg') === cur));
  }
  function pickVoice(id) {
    try { if (hp() && hp().setPersona) hp().setPersona(id); } catch (e) {}
    syncVoices();
    try {
      var nodes = document.querySelectorAll('[data-mcg]');
      var cur = 'nu';
      try { if (hp() && hp().persona) cur = hp().persona(); } catch (e2) {}
      for (var i = 0; i < nodes.length; i++) nodes[i].setAttribute('aria-pressed', String(nodes[i].getAttribute('data-mcg') === cur));
      var sets = document.querySelectorAll('[data-set=mcgioi]');
      for (var j = 0; j < sets.length; j++) sets[j].setAttribute('aria-pressed', String(sets[j].getAttribute('data-v') === cur));
    } catch (e) {}
  }

  function muteUi() {
    var btn = $('kv-jarvis-mute');
    if (!btn) return;
    var off = false;
    try { off = !!(hp() && hp().muted && hp().muted()); } catch (e) {}
    try {
      if (!off && window.localStorage && localStorage.getItem('kvvoice') === '0') off = true;
    } catch (e) {}
    btn.textContent = off ? '🔇 Tắt tiếng' : '🔊 Đang bật tiếng';
    btn.setAttribute('aria-pressed', String(!off));
  }

  function transcript() {
    return String((S.finals + ' ' + S.interim).replace(/\s+/g, ' ')).trim();
  }

  function bumpListen(amount) {
    S.listenEnergy = Math.min(1, Math.max(S.listenEnergy, amount || 0.45));
    S.lastVoiceAt = now();
  }

  function clearSilence() {
    if (S.silenceTimer) { clearTimeout(S.silenceTimer); S.silenceTimer = 0; }
    if (S.countTimer) { clearInterval(S.countTimer); S.countTimer = 0; }
    S.countLeft = 0;
    var ring = $('kv-jarvis-ring');
    var lab = $('kv-jarvis-count');
    if (ring) ring.classList.remove('on');
    if (lab) { lab.classList.remove('on'); lab.textContent = ''; }
    var fg = $('kv-jarvis-ringfg');
    if (fg) fg.setAttribute('stroke-dashoffset', '351.86');
  }

  function paintCount() {
    var ring = $('kv-jarvis-ring');
    var lab = $('kv-jarvis-count');
    var fg = $('kv-jarvis-ringfg');
    if (!transcript()) { clearSilence(); return; }
    if (ring) ring.classList.add('on');
    if (lab) {
      lab.classList.add('on');
      lab.textContent = S.countLeft > 0 ? ('Gửi sau ' + S.countLeft + 's') : '';
    }
    if (fg) {
      var p = Math.max(0, Math.min(1, S.countLeft / 3));
      fg.setAttribute('stroke-dashoffset', String(351.86 * (1 - p)));
    }
  }

  function armSilence() {
    clearSilence();
    if (!S.active || S.phase !== 'listening') return;
    if (!transcript()) return;
    S.lastHeard = now();
    S.countLeft = 3;
    paintCount();
    S.countTimer = setInterval(function () {
      if (!S.active || S.phase !== 'listening') { clearSilence(); return; }
      var leftMs = SILENCE_MS - (now() - S.lastHeard);
      S.countLeft = Math.max(0, Math.ceil(leftMs / 1000));
      paintCount();
    }, 200);
    S.silenceTimer = setTimeout(function () {
      S.silenceTimer = 0;
      commitUtterance();
    }, SILENCE_MS);
  }

  function stopAnalyser() {
    try {
      if (S.micStream) {
        var tracks = S.micStream.getTracks();
        for (var i = 0; i < tracks.length; i++) try { tracks[i].stop(); } catch (e) {}
      }
    } catch (e) {}
    S.micStream = null;
    S.analyser = null;
    S.freq = null;
    try { if (S.audioCtx && S.audioCtx.state !== 'closed') S.audioCtx.close(); } catch (e) {}
    S.audioCtx = null;
  }

  function startAnalyser() {
    if (isIOS) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    stopAnalyser();
    navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(function (stream) {
      if (!S.active || S.phase !== 'listening') {
        var tr = stream.getTracks();
        for (var i = 0; i < tr.length; i++) try { tr[i].stop(); } catch (e) {}
        return;
      }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        var ctx = new AC();
        var src = ctx.createMediaStreamSource(stream);
        var an = ctx.createAnalyser();
        an.fftSize = 256;
        src.connect(an);
        S.micStream = stream;
        S.audioCtx = ctx;
        S.analyser = an;
        S.freq = new Uint8Array(an.frequencyBinCount);
      } catch (e) {
        var tracks = stream.getTracks();
        for (var j = 0; j < tracks.length; j++) try { tracks[j].stop(); } catch (e2) {}
      }
    }).catch(function () {});
  }

  function analyserLevel() {
    if (!S.analyser || !S.freq) return 0;
    try {
      S.analyser.getByteFrequencyData(S.freq);
      var sum = 0;
      for (var i = 0; i < S.freq.length; i++) sum += S.freq[i];
      return Math.min(1, (sum / S.freq.length) / 90);
    } catch (e) { return 0; }
  }

  function stopRec() {
    S.recOn = false;
    var rec = S.rec;
    S.rec = null;
    if (!rec) return;
    try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.onspeechstart = null; rec.onsoundstart = null; rec.onspeechend = null; } catch (e) {}
    try { rec.stop(); } catch (e) {}
    try { rec.abort(); } catch (e) {}
  }

  function SR() { return window.SpeechRecognition || window.webkitSpeechRecognition; }

  function startRec() {
    if (!S.active || S.closing) return;
    var Ctor = SR();
    if (!Ctor) {
      setTap(true);
      setPhase('paused');
      setCaption('Máy này chưa nhận giọng nói trên trình duyệt. Anh dùng ô chữ trên màn hình Kiến Vàng giúp em.');
      return;
    }
    stopRec();
    stopAnalyser();
    var gen = ++S.recGen;
    var rec;
    try { rec = new Ctor(); } catch (e) {
      setTap(true);
      setPhase('paused');
      return;
    }
    rec.lang = 'vi-VN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    S.rec = rec;
    var startedAt = now();
    rec.onstart = function () {
      if (gen !== S.recGen) return;
      S.recOn = true;
      setTap(false);
      if (S.phase !== 'listening') setPhase('listening');
    };
    rec.onsoundstart = function () { if (gen === S.recGen) bumpListen(0.55); };
    rec.onspeechstart = function () { if (gen === S.recGen) bumpListen(0.72); };
    rec.onresult = function (ev) {
      if (gen !== S.recGen || !S.active || S.phase !== 'listening') return;
      var interim = '';
      var got = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var t = (r[0] && r[0].transcript) ? String(r[0].transcript) : '';
        if (!t) continue;
        got += t;
        if (r.isFinal) S.finals = (S.finals ? S.finals + ' ' : '') + t.trim();
        else interim += (interim ? ' ' : '') + t.trim();
      }
      S.interim = interim;
      bumpListen(Math.min(1, 0.38 + got.length / 28));
      var live = transcript();
      if (live) setCaption(live);
      armSilence();
    };
    rec.onerror = function (ev) {
      if (gen !== S.recGen) return;
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        setTap(true);
        setPhase('paused');
        setCaption('Máy chưa cho phép micro. Anh chạm quả cầu rồi cho phép giúp em.');
        return;
      }
      if (err === 'aborted') return;
    };
    rec.onend = function () {
      if (gen !== S.recGen) return;
      S.recOn = false;
      S.rec = null;
      if (!S.active || S.closing || S.phase !== 'listening') return;
      var lived = now() - startedAt;
      if (isIOS && lived < 700 && !transcript()) {
        setTap(true);
        setPhase('paused');
        return;
      }
      setTimeout(function () {
        if (!S.active || S.closing || S.phase !== 'listening' || S.needTap) return;
        startRec();
      }, 180);
    };
    try {
      rec.start();
      S.recOn = true;
      setPhase('listening');
      startAnalyser();
    } catch (e) {
      S.recOn = false;
      setTap(true);
      setPhase('paused');
    }
  }

  function resumeListen() {
    if (!S.active || S.closing) return;
    S.finals = '';
    S.interim = '';
    clearSilence();
    setCaption('Anh nói tiếp đi, em đang nghe.');
    setTap(false);
    setPhase('listening');
    startRec();
  }

  function waitSpeakThen(next) {
    clearTimeout(S.replyWait);
    clearTimeout(S.speakWatch);
    var t0 = now();
    var saw = false;
    function tick() {
      if (!S.active) return;
      var talking = false;
      try { talking = !!(hp() && hp().speaking && hp().speaking()); } catch (e) {}
      if (talking) {
        saw = true;
        var wait = 0;
        if (S.phase === 'thinking' && S.thinkAt) wait = Math.max(0, 480 - (now() - S.thinkAt));
        if (wait) {
          clearTimeout(S.speakUiTimer);
          S.speakUiTimer = setTimeout(showSpeaking, wait);
        } else showSpeaking();
        S.speakWatch = setTimeout(tick, 120);
        return;
      }
      if (!saw && now() - t0 < 900) {
        S.speakWatch = setTimeout(tick, 80);
        return;
      }
      next();
    }
    tick();
  }

  function afterReply(text) {
    if (!S.active) return;
    if (text) setCaption(String(text));
    if (S.closing) return;
    waitSpeakThen(function () {
      if (!S.active || S.closing) return;
      resumeListen();
    });
  }

  function commitUtterance() {
    if (!S.active || S.closing || S.phase !== 'listening') return;
    var text = transcript();
    if (!text) return;
    clearSilence();
    stopRec();
    stopAnalyser();
    S.finals = '';
    S.interim = '';
    setCaption(text);
    setPhase('thinking');
    try { if (hp() && hp().stop) hp().stop(); } catch (e) {}
    var H = host();
    var farewell = false;
    try { farewell = !!(H && H.isFarewell && H.isFarewell(text)); } catch (e) {}
    if (farewell) S.closing = true;
    try {
      if (H && H.send) {
        Promise.resolve(H.send(text)).then(function () {
          if (!S.active || S.closing) return;
          if (S.phase === 'thinking') afterReply(($('st-lead') && $('st-lead').textContent) || text);
        }).catch(function () {
          if (S.active && !S.closing) resumeListen();
        });
      } else if (S.active && !S.closing) resumeListen();
    } catch (e) {
      if (S.active && !S.closing) resumeListen();
    }
  }

  function onOrbTap() {
    if (!S.active) return;
    if (S.needTap || S.phase === 'paused') {
      setTap(false);
      resumeListen();
      return;
    }
    var talking = false;
    try { talking = !!(hp() && hp().speaking && hp().speaking()); } catch (e) {}
    if (S.phase === 'speaking' || talking) {
      try { hp() && hp().stop && hp().stop(); } catch (e) {}
      resumeListen();
    }
  }

  function toggleMute() {
    var voice = hp();
    var off = false;
    try { off = !!(voice && voice.muted && voice.muted()); } catch (e) {}
    try {
      if (off) {
        voice && voice.setMuted && voice.setMuted(false);
        try { localStorage.setItem('kvvoice', '1'); } catch (e) {}
      } else {
        voice && voice.setMuted && voice.setMuted(true);
        voice && voice.stop && voice.stop();
        try { localStorage.setItem('kvvoice', '0'); } catch (e) {}
      }
    } catch (e) {}
    muteUi();
    try {
      var bar = document.getElementById('kv-vmute');
      if (bar) {
        var mutedNow = !!(voice && voice.muted && voice.muted());
        bar.textContent = mutedNow ? '🔇 Đang tắt tiếng' : '🔊 Đang bật tiếng';
      }
    } catch (e) {}
  }

  function haltAll() {
    clearSilence();
    clearTimeout(S.replyWait);
    clearTimeout(S.speakWatch);
    stopRec();
    stopAnalyser();
    try { hp() && hp().stop && hp().stop(); } catch (e) {}
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
  }

  function stopDraw() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
  }

  function hideOverlay() {
    var ov = $('kv-jarvis-overlay');
    if (ov) ov.hidden = true;
    stopDraw();
  }

  function closeSession(fromFarewell) {
    if (!S.active && (!$('kv-jarvis-overlay') || $('kv-jarvis-overlay').hidden)) {
      haltAll();
      return;
    }
    S.active = false;
    S.closing = false;
    S.phase = 'idle';
    clearTimeout(S.speakUiTimer);
    haltAll();
    hideOverlay();
    setTap(false);
    if (!fromFarewell) {
      try {
        var stage = document.getElementById('stage');
        if (stage) stage.hidden = false;
      } catch (e) {}
    }
    try {
      if (window.HPX && HPX._upd && typeof HPX._upd.tryApply === 'function') setTimeout(function () { HPX._upd.tryApply(); }, 0);
    } catch (e) {}
  }

  function speakLevel() {
    var voice = hp();
    var talking = false;
    try { talking = !!(voice && voice.speaking && voice.speaking()); } catch (e) {}
    if (!talking) {
      S.speakEnergy *= 0.86;
      return S.speakEnergy;
    }
    var env = 0.28;
    try { if (voice.energy) env = voice.energy(); } catch (e) {}
    S.speakEnergy = S.speakEnergy * 0.55 + env * 0.45;
    return S.speakEnergy;
  }

  function listenLevel() {
    var live = analyserLevel();
    var decay = (now() - S.lastVoiceAt) < 180 ? S.listenEnergy : S.listenEnergy * 0.9;
    S.listenEnergy = Math.max(0.1, decay);
    return Math.max(S.listenEnergy, live);
  }

  function draw() {
    if (!S.active || !S.ctx || !S.canvas) return;
    S.raf = requestAnimationFrame(draw);
    var ctx = S.ctx;
    var w = S.canvas.width;
    var h = S.canvas.height;
    var cx = w / 2;
    var cy = h / 2;
    var t = (now() - S.t0) / 1000;
    var phase = S.phase;
    var energy = 0.16;
    if (phase === 'listening') energy = listenLevel();
    else if (phase === 'thinking') energy = 0.42 + 0.12 * Math.sin(t * 3.2);
    else if (phase === 'speaking') energy = speakLevel();
    else energy = 0.14 + 0.04 * Math.sin(t * 1.6);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';

    var base = Math.min(w, h) * 0.22;
    var pulse = base * (1 + energy * 0.38);

    var glow = ctx.createRadialGradient(0, 0, pulse * 0.1, 0, 0, pulse * 2.15);
    glow.addColorStop(0, 'rgba(0,245,255,0.55)');
    glow.addColorStop(0.35, 'rgba(139,92,246,0.28)');
    glow.addColorStop(0.7, 'rgba(244,63,94,0.12)');
    glow.addColorStop(1, 'rgba(4,14,18,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, pulse * 2.15, 0, Math.PI * 2);
    ctx.fill();

    var plasma = ctx.createRadialGradient(-pulse * 0.22, -pulse * 0.28, pulse * 0.08, 0, 0, pulse);
    plasma.addColorStop(0, 'rgba(255,255,255,0.95)');
    plasma.addColorStop(0.18, 'rgba(0,245,255,0.9)');
    plasma.addColorStop(0.42, 'rgba(139,92,246,0.78)');
    plasma.addColorStop(0.68, 'rgba(52,211,153,0.55)');
    plasma.addColorStop(0.86, 'rgba(251,191,36,0.42)');
    plasma.addColorStop(1, 'rgba(244,63,94,0.18)');
    ctx.fillStyle = plasma;
    ctx.beginPath();
    ctx.arc(0, 0, pulse, 0, Math.PI * 2);
    ctx.fill();

    var rings = phase === 'thinking' ? 5 : 4;
    for (var r = 0; r < rings; r++) {
      var rad = pulse * (1.18 + r * 0.16);
      ctx.beginPath();
      var steps = 72;
      for (var i = 0; i <= steps; i++) {
        var a = (i / steps) * Math.PI * 2;
        var wobble = Math.sin(a * (3 + r) + t * (phase === 'thinking' ? 4.4 : 2.1) + r) * (6 + energy * 16) * S.dpr;
        var rr = rad + wobble;
        var x = Math.cos(a + t * (0.25 + r * 0.08)) * rr;
        var y = Math.sin(a + t * (0.25 + r * 0.08)) * rr;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = COLORS[r % COLORS.length];
      ctx.globalAlpha = 0.28 + energy * 0.45;
      ctx.lineWidth = (1.4 + energy * 2.2) * S.dpr;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (phase === 'thinking') {
      for (var k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(0, 0, pulse * (0.55 + k * 0.18), t * (2.4 + k) , t * (2.4 + k) + 1.4);
        ctx.strokeStyle = COLORS[(k + 1) % COLORS.length];
        ctx.lineWidth = 3.2 * S.dpr;
        ctx.stroke();
      }
    }

    var sparks = 18;
    for (var s = 0; s < sparks; s++) {
      var ang = t * (0.7 + (s % 5) * 0.13) + s * 0.72;
      var orbit = pulse * (1.35 + (s % 4) * 0.12) + Math.sin(t * 3 + s) * 8 * S.dpr * energy;
      var sx = Math.cos(ang) * orbit;
      var sy = Math.sin(ang * 1.03) * orbit;
      ctx.beginPath();
      ctx.fillStyle = COLORS[s % COLORS.length];
      ctx.globalAlpha = 0.45 + energy * 0.5;
      ctx.arc(sx, sy, (1.4 + energy * 2.4) * S.dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function startDraw() {
    stopDraw();
    S.t0 = now();
    resizeCanvas();
    S.raf = requestAnimationFrame(draw);
  }

  function openSession() {
    ensureDom();
    try { hp() && hp().unlock && hp().unlock(); } catch (e) {}
    try { hp() && hp().stop && hp().stop(); } catch (e) {}
    S.active = true;
    S.closing = false;
    S.history = [];
    S.finals = '';
    S.interim = '';
    S.listenEnergy = 0.16;
    S.needTap = false;
    var ov = $('kv-jarvis-overlay');
    ov.hidden = false;
    muteUi();
    fillVoices();
    setCaption('Anh nói đi, em đang nghe.');
    setTap(false);
    setPhase('listening');
    startDraw();
    startRec();
  }

  function beginClose() {
    S.closing = true;
    stopRec();
    stopAnalyser();
    clearSilence();
    setPhase('speaking');
  }

  function finishClose() {
    closeSession(true);
  }

  function showSpeaking() {
    if (!S.active) return;
    setPhase('speaking');
  }

  function onVoice(ev) {
    if (!S.active || !ev) return;
    if (ev.state === 'persona') syncVoices();
    if (ev.state === 'start' || ev.state === 'chunk') {
      if (ev.text) setCaption(String(ev.text));
      var wait = 0;
      if (S.phase === 'thinking' && S.thinkAt) wait = Math.max(0, 480 - (now() - S.thinkAt));
      clearTimeout(S.speakUiTimer);
      if (wait) S.speakUiTimer = setTimeout(showSpeaking, wait);
      else showSpeaking();
    }
  }

  function bindVoice() {
    try {
      if (hp() && hp().on) hp().on(onVoice);
    } catch (e) {}
    document.addEventListener('hp-voice', function (e) { onVoice(e && e.detail); });
  }

  function simulateResult(text, isFinal) {
    if (!S.active) openSession();
    S.phase = 'listening';
    var t = String(text || '').trim();
    if (!t) return;
    if (isFinal === false) S.interim = t;
    else {
      S.finals = (S.finals ? S.finals + ' ' : '') + t;
      S.interim = '';
    }
    bumpListen(Math.min(1, 0.4 + t.length / 24));
    setCaption(transcript());
    armSilence();
  }

  window.KV_VOICE_SESSION = {
    SILENCE_MS: SILENCE_MS,
    open: openSession,
    close: function () { closeSession(false); },
    beginClose: beginClose,
    finishClose: finishClose,
    afterReply: afterReply,
    active: function () { return S.active; },
    closing: function () { return S.closing; },
    phase: function () { return S.phase; },
    history: function () { return S.history.slice(); },
    transcript: transcript,
    simulateResult: simulateResult,
    commit: commitUtterance,
    syncVoices: syncVoices
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { ensureDom(); bindVoice(); });
  else { ensureDom(); bindVoice(); }
})();
