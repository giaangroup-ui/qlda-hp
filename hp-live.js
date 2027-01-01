/* QLDA Hợp Phát – PI nói chuyện hai chiều bằng Gemini Live native audio.
   Token ngắn hạn lấy từ Edge Function qlda-live-token. Không nhúng API key trên trình duyệt. */
(function () {
  'use strict';

  var TOKEN_URL = 'https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token';
  var WS_BASE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';
  var MODEL = 'models/gemini-2.5-flash-native-audio-preview-12-2025';
  var MODEL_FALLBACK = 'models/gemini-2.5-flash-native-audio-latest';
  var PI_LIVE_VOICE = 'Aoede';
  var IN_RATE = 16000;
  var OUT_RATE = 24000;
  var SILENCE_MS = 800;
  var TOKEN_MS = 2800;
  var SETUP_MS = 7000;
  var HIST_MAX = 20;

  var STYLE = {
    cute: { voice: PI_LIVE_VOICE, label: 'mặc định', say: 'PI về giọng mặc định rồi nè!', hint: 'Speak as a cute young Vietnamese woman: warm, playful, natural companion voice.' },
    child: { voice: 'Leda', label: 'cô bé', say: 'Hihi, PI đổi giọng cô bé rồi nè!', hint: 'Speak like a ~6-year-old Vietnamese little girl: innocent, chirpy, playful, very cute.' },
    mature: { voice: 'Sulafat', voiceAlt: 'Despina', label: 'trưởng thành', say: 'PI nói giọng trưởng thành rồi nha.', hint: 'Speak as a mature warm Vietnamese woman: calm, gentle, confident.' },
    expert: { voice: 'Kore', label: 'chuyên gia', say: 'PI nói giọng chuyên gia, chậm và rõ hơn rồi ạ.', hint: 'Speak as a calm confident expert: slower, clear, measured.' },
    mc: { voice: 'Zephyr', label: 'MC', say: 'PI lên giọng MC rồi đây!', hint: 'Speak as a bright energetic announcer / MC: lively, clear, upbeat.' },
    male: { voice: 'Puck', label: 'nam', say: 'PI nói giọng nam rồi nha.', hint: 'Speak as a young cheerful male: bright, friendly, youthful.' },
    maleDeep: { voice: 'Charon', label: 'nam trầm', say: 'PI nói giọng nam trầm rồi nha.', hint: 'Speak as a deep warm adult male: low, calm, warm.' }
  };

  var MC_MAP = { cute: 'kechuyen', child: 'trecon', mature: 'nu', expert: 'nu', mc: 'nu', male: 'nam', maleDeep: 'nam' };

  var FEAT = { affective: true, proactive: false, search: true };
  var LOG_KEY = 'hp-pi-log';
  var LOG_MAX = 200;
  var SWITCH_GAP_MS = 5000;
  var PLAY_TAIL_MS = 300;
  var RECONNECT_MAX = 3;

  var L = {
    active: false,
    ready: false,
    muted: false,
    micOff: false,
    phase: 'idle',
    ws: null,
    gen: 0,
    model: MODEL,
    voice: PI_LIVE_VOICE,
    style: 'cute',
    soft: false,
    slow: false,
    male: false,
    langOk: true,
    handle: '',
    ctx: null,
    micStream: null,
    micSrc: null,
    worklet: null,
    proc: null,
    playGain: null,
    playHead: 0,
    sources: [],
    playing: 0,
    outText: '',
    inText: '',
    greetSent: false,
    switching: false,
    mode: 'gate',
    wakeHold: 0,
    wake: null,
    noSleep: null,
    visBound: false,
    hooks: {},
    lastError: '',
    fallbackReason: '',
    micGen: 0,
    sessionGen: 0,
    reconnecting: false,
    reconnectTries: 0,
    lastSwitchAt: 0,
    playTailUntil: 0,
    bargeUntil: 0,
    playEl: null,
    playDest: null,
    micSink: null,
    micFrames: 0,
    silentFrames: 0,
    replyHold: false,
    startPromise: null,
    micPromise: null,
    micFramesWindow: 0,
    micRms: 0,
    micStatAt: 0,
    audioChunks: 0,
    replyHoldAt: 0
  };

  function stale(gen) {
    return gen !== L.sessionGen;
  }

  function identityReadyNow() {
    try {
      if (window.__HP && typeof window.__HP.identityReady === 'function') return !!window.__HP.identityReady();
    } catch (e) {}
    return false;
  }
  function liveReason() {
    var pref = '';
    try { pref = localStorage.getItem('hp-pi-live-beta') || ''; } catch (e) {}
    if (pref === '1') return 'opt-in';
    if (pref === '0') return 'toggled-off';
    if (!identityReadyNow()) return 'identity-pending';
    try {
      var S = window.__HP && window.__HP.S;
      if (S && (S.owner || S.boss)) return S.owner ? 'owner' : 'boss';
    } catch (e2) {}
    return 'not-admin';
  }
  function liveEnabled() {
    var why = liveReason();
    return why === 'opt-in' || why === 'owner' || why === 'boss';
  }
  function logEngine(engine, reason) {
    logEvent('engine', engine + ' (' + (reason || '') + ')');
  }

  function logEvent(type, detail) {
    var row = { t: Date.now(), type: String(type || ''), detail: detail == null ? '' : detail };
    try {
      var list = [];
      try { list = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { list = []; }
      if (!Array.isArray(list)) list = [];
      list.push(row);
      if (list.length > LOG_MAX) list = list.slice(-LOG_MAX);
      localStorage.setItem(LOG_KEY, JSON.stringify(list));
      window.__HP_PI_LOG = list;
    } catch (e2) {}
  }
  function readLog() {
    try {
      var list = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      return Array.isArray(list) ? list.slice(-LOG_MAX) : [];
    } catch (e) { return []; }
  }

  function lsGet(k, d) {
    try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function uid() {
    try { return (window.__HP && window.__HP.S && window.__HP.S.me) || 'anon'; } catch (e) { return 'anon'; }
  }
  function prefKey(name) { return 'hp-pi-live-' + name + '-' + uid(); }

  function loadPrefs() {
    var style = lsGet(prefKey('style'), 'cute');
    if (!STYLE[style]) style = 'cute';
    L.style = style;
    L.soft = lsGet(prefKey('soft'), '0') === '1';
    L.slow = lsGet(prefKey('slow'), '0') === '1';
    L.male = style === 'male' || style === 'maleDeep' || lsGet(prefKey('male'), '0') === '1';
    L.voice = voiceFor(style);
  }
  function savePrefs() {
    lsSet(prefKey('style'), L.style);
    lsSet(prefKey('soft'), L.soft ? '1' : '0');
    lsSet(prefKey('slow'), L.slow ? '1' : '0');
    lsSet(prefKey('male'), L.male ? '1' : '0');
    lsSet(prefKey('voice'), L.voice);
  }

  function voiceFor(style) {
    var s = STYLE[style] || STYLE.cute;
    return s.voice || PI_LIVE_VOICE;
  }

  function nrm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function hook(name) {
    var fn = L.hooks && L.hooks[name];
    if (typeof fn !== 'function') return;
    var args = Array.prototype.slice.call(arguments, 1);
    try { return fn.apply(null, args); } catch (e) {}
  }

  function setPhase(p) {
    L.phase = p;
    hook('onPhase', p);
  }
  function cap(text) { hook('onCaption', text); }

  function emit(ev) {
    ev = ev || {};
    ev.engine = 'live';
    ev.voice = L.voice;
    ev.style = L.style;
    try { document.dispatchEvent(new CustomEvent('hp-live', { detail: ev })); } catch (e) {}
  }

  function b64FromBytes(bytes) {
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function bytesFromB64(s) {
    var bin = atob(String(s || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function workletSource() {
    return [
      'class HpLiveCap extends AudioWorkletProcessor {',
      '  constructor() { super(); this._f = 0; this._r = sampleRate / 16000; }',
      '  process(inputs) {',
      '    var ch = inputs[0] && inputs[0][0];',
      '    if (!ch || !ch.length) return true;',
      '    var out = []; var i = this._f;',
      '    while (i < ch.length) {',
      '      var s = Math.max(-1, Math.min(1, ch[i | 0]));',
      '      out.push(s < 0 ? s * 0x8000 : s * 0x7fff);',
      '      i += this._r;',
      '    }',
      '    this._f = i - ch.length;',
      '    if (out.length) {',
      '      var pcm = new Int16Array(out);',
      '      this.port.postMessage(pcm.buffer, [pcm.buffer]);',
      '    }',
      '    return true;',
      '  }',
      '}',
      'registerProcessor("hp-live-cap", HpLiveCap);'
    ].join('\n');
  }

  function ensureCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!L.ctx) {
      try { L.ctx = new AC(); } catch (e) { L.ctx = null; }
    }
    if (L.ctx && !L.playGain) {
      try {
        L.playGain = L.ctx.createGain();
        L.playGain.gain.value = playGainValue();
        routePlayback(L.ctx);
      } catch (e2) { L.playGain = null; }
    }
    return L.ctx;
  }

  function halfDuplex() {
    try { if (window.__HP_FORCE_HALFDUPLEX) return true; } catch (e) {}
    return isIOSDevice();
  }

  function routePlayback(ctx) {
    if (!L.playGain || !ctx) return;
    // iOS: an <audio> element playing a MediaStream can flip the session to playback and mute the mic.
    var useEl = false && halfDuplex() && typeof ctx.createMediaStreamDestination === 'function';
    if (useEl) {
      try {
        L.playDest = ctx.createMediaStreamDestination();
        L.playGain.connect(L.playDest);
        if (!L.playEl) {
          L.playEl = document.createElement('audio');
          L.playEl.setAttribute('playsinline', 'true');
          L.playEl.setAttribute('webkit-playsinline', 'true');
          L.playEl.autoplay = true;
          L.playEl.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
          document.body.appendChild(L.playEl);
        }
        L.playEl.srcObject = L.playDest.stream;
        var p = L.playEl.play();
        if (p && p.catch) p.catch(function (err) {
          logEvent('play-reject', String(err && (err.name || err.message) ? (err.name || err.message) : err));
          hook('onNeedTap');
        });
        logEvent('play-route', 'media-element');
        return;
      } catch (e) {
        logEvent('play-route-fail', String(e && e.message ? e.message : e));
      }
    }
    try { L.playGain.connect(ctx.destination); } catch (e2) {}
    logEvent('play-route', 'audiocontext');
  }

  function pcmBytes(buf) {
    if (!buf) return new Uint8Array(0);
    if (buf instanceof Uint8Array) return buf;
    if (buf instanceof Int16Array) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
    if (buf.buffer) return new Uint8Array(buf.buffer, buf.byteOffset || 0, buf.byteLength || buf.length || 0);
    return new Uint8Array(buf);
  }

  function micBlocked() {
    if (!halfDuplex()) return false;
    if (Date.now() < L.bargeUntil) return false;
    if (L.replyHold) return true;
    if (L.playing > 0) return true;
    if (Date.now() < L.playTailUntil) return true;
    return false;
  }

  function playGainValue() {
    if (L.muted) return 0;
    return L.soft ? 0.6 : 1;
  }
  function applyGain() {
    try { if (L.playGain) L.playGain.gain.value = playGainValue(); } catch (e) {}
  }

  async function resumeCtx() {
    var ctx = ensureCtx();
    if (!ctx) return false;
    if (ctx.state === 'running') return true;
    try {
      await Promise.race([
        Promise.resolve(ctx.resume()),
        new Promise(function (r) { setTimeout(r, 350); })
      ]);
    } catch (e) {
      logEvent('ctx-resume-fail', String(e && (e.name || e.message) ? (e.name || e.message) : e));
    }
    logEvent('ctx-state', ctx.state || '');
    return ctx.state === 'running';
  }

  function primeMic() {
    if (L.micPrime || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return L.micPrime;
    try {
      L.micPrime = navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      logEvent('mic-prime', 'gesture');
    } catch (e) {
      logEvent('mic-prime-fail', String(e && e.name ? e.name : e));
    }
    return L.micPrime;
  }

  function unlockAudio() {
    primeMic();
    var ctx = ensureCtx();
    logEvent('ctx-unlock', ctx ? ctx.state : 'none');
    if (ctx && ctx.state !== 'running') {
      try {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function (err) { logEvent('ctx-resume-fail', String(err && err.name ? err.name : err)); });
      } catch (e) {
        logEvent('ctx-resume-fail', String(e && e.name ? e.name : e));
      }
    }
    if (L.playEl) {
      try {
        var play = L.playEl.play();
        if (play && play.catch) play.catch(function (err) { logEvent('play-reject', String(err && err.name ? err.name : err)); });
      } catch (e2) {}
    }
    return !!(ctx && (ctx.state === 'running' || ctx.state === 'suspended'));
  }

  function setMicSession() {
    try {
      if (!navigator.audioSession) return;
      try { navigator.audioSession.type = 'play-and-record'; } catch (e2) {
        try { navigator.audioSession.type = 'auto'; } catch (e3) {}
      }
    } catch (e) {}
  }

  function flushPlayback() {
    var list = L.sources.splice(0, L.sources.length);
    for (var i = 0; i < list.length; i++) {
      try { list[i].onended = null; } catch (e) {}
      try { list[i].stop(); } catch (e2) {}
      try { list[i].disconnect(); } catch (e3) {}
    }
    L.playing = 0;
    L.playHead = 0;
    L.playTailUntil = Date.now() + PLAY_TAIL_MS;
    emit({ state: 'flush' });
  }

  function playPcm(bytes) {
    if (!bytes || !bytes.length || L.muted) return;
    var ctx = ensureCtx();
    if (!ctx) return;
    var n = Math.floor(bytes.length / 2);
    if (!n) return;
    var buf;
    try { buf = ctx.createBuffer(1, n, OUT_RATE); } catch (e) { return; }
    var ch = buf.getChannelData(0);
    var view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    for (var i = 0; i < n; i++) ch[i] = view.getInt16(i * 2, true) / 32768;
    var src;
    try { src = ctx.createBufferSource(); } catch (e2) { return; }
    src.buffer = buf;
    try { src.connect(L.playGain || ctx.destination); } catch (e3) {}
    var now = ctx.currentTime || 0;
    if (!L.playHead || L.playHead < now + 0.02) L.playHead = now + 0.02;
    try { src.start(L.playHead); } catch (e4) { return; }
    L.playHead += buf.duration || (n / OUT_RATE);
    L.sources.push(src);
    L.playing++;
    L.playTailUntil = 0;
    window.__HP_LIVE_PLAYED = (window.__HP_LIVE_PLAYED || 0) + 1;
    setPhase('speaking');
    src.onended = function () {
      L.playing = Math.max(0, L.playing - 1);
      var ix = L.sources.indexOf(src);
      if (ix >= 0) L.sources.splice(ix, 1);
      if (!L.playing) {
        L.playTailUntil = Date.now() + PLAY_TAIL_MS;
        L.replyHold = false;
      }
      if (!L.playing && L.active && !L.muted) setPhase(L.micOff ? 'idle' : 'listening');
    };
    emit({ state: 'audio', bytes: bytes.length });
  }

  function sendJson(obj) {
    if (!L.ws || L.ws.readyState !== 1) return false;
    try { L.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  function noteMic(bytes, silent) {
    try {
    var sum = 0;
    var n = Math.floor(bytes.length / 2);
    var view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    for (var i = 0; i < n; i++) {
      var s = view.getInt16(i * 2, true) / 32768;
      sum += s * s;
    }
    var rms = n ? Math.sqrt(sum / n) : 0;
    if (rms > (L.micRmsWindow || 0)) L.micRmsWindow = rms;
    L.micRms = rms;
    if (rms > 0.01) L.lastVoiceAt = Date.now();
    L.micFramesWindow++;
    if (!L.micStatAt) L.micStatAt = Date.now();
    if (Date.now() - L.micStatAt >= 5000) {
      var winRms = Math.round((L.micRmsWindow || 0) * 1000) / 1000;
      var anRms = Math.round((L.analyserRms || 0) * 1000) / 1000;
      logEvent('mic-5s', { frames: L.micFramesWindow, rms: winRms, analyser: anRms, silent: !!silent, hold: !!L.replyHold, playing: L.playing });
      if (!L.replyHold && !L.playing && winRms === 0 && anRms === 0) L.zeroWindows = (L.zeroWindows || 0) + 1;
      else L.zeroWindows = 0;
      L.micRmsWindow = 0;
      L.micFramesWindow = 0;
      L.micStatAt = Date.now();
      if (L.zeroWindows >= 3 && !L.micRecovered) {
        L.micRecovered = true;
        L.zeroWindows = 0;
        logEvent('mic-recover', 'rms0');
        startMic();
      }
    }
    if (L.replyHold && L.replyHoldAt && Date.now() - L.replyHoldAt > 8000 && !L.playing) {
      L.replyHold = false;
      logEvent('half-duplex', 'replyHold-timeout');
    }
    } catch (eN) {}
  }

  function sendPcm(buf) {
    if (!L.active || L.micOff || !L.ready) return;
    var bytes = pcmBytes(buf);
    if (!bytes.length) return;
    noteMic(bytes, micBlocked());
    if (micBlocked()) {
      var silent = new Uint8Array(bytes.length);
      L.silentFrames++;
      window.__HP_LIVE_SILENT = L.silentFrames;
      sendJson({
        realtimeInput: {
          audio: { data: b64FromBytes(silent), mimeType: 'audio/pcm;rate=16000' }
        }
      });
      return;
    }
    L.micFrames++;
    window.__HP_LIVE_MIC = L.micFrames;
    sendJson({
      realtimeInput: {
        audio: { data: b64FromBytes(bytes), mimeType: 'audio/pcm;rate=16000' }
      }
    });
  }

  async function startMic() {
    if (L.micPromise) return L.micPromise;
    L.micPromise = startMicInner().finally(function () { L.micPromise = null; });
    return L.micPromise;
  }

  async function startMicInner() {
    if (L.micOff) return false;
    var session = L.sessionGen;
    if (L.micStream || L.worklet || L.proc) stopMic();
    var gen = ++L.micGen;
    logEvent('mic-start', L.mode);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      L.lastError = 'no-getUserMedia';
      return false;
    }
    setMicSession();
    var stream;
    try {
      stream = await Promise.race([
        L.micPrime || navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        }),
        new Promise(function (_, rej) { setTimeout(function () { rej(new Error('mic-timeout')); }, 8000); })
      ]);
      L.micPrime = null;
    } catch (e) {
      L.lastError = 'mic-denied';
      logEvent('mic-denied', String(e && e.name ? e.name : '') + ' ' + String(e && e.message ? e.message : e));
      hook('onMicDenied');
      return false;
    }
    if (gen !== L.micGen || !L.active || stale(session)) {
      try { stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (eStop) {}
      logEvent('mic-stale', session);
      return false;
    }
    L.micStream = stream;
    logMicTracks(stream);
    if (isIOSDevice() && L.ctx) {
      try { L.ctx.close(); } catch (eClose) {}
      L.ctx = null;
      L.playGain = null;
      L.playDest = null;
      logEvent('ctx-recreate', 'after-mic');
    }
    var ctx = ensureCtx();
    if (!ctx) return false;
    await resumeCtx();
    try { L.micSrc = ctx.createMediaStreamSource(stream); } catch (e2) { logEvent('mic-source-fail', String(e2 && e2.message ? e2.message : e2)); return false; }
    startAnalyser(ctx);
    var usedWorklet = false;
    if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function') {
      try {
        var blob = new Blob([workletSource()], { type: 'application/javascript' });
        var url = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        if (stale(session) || gen !== L.micGen) {
          logEvent('mic-stale', 'worklet');
          return false;
        }
        var node = new AudioWorkletNode(ctx, 'hp-live-cap');
        node.port.onmessage = function (ev) { if (gen === L.micGen) sendPcm(ev.data); };
        L.micSrc.connect(node);
        try {
          L.micSink = ctx.createGain();
          L.micSink.gain.value = 0;
          node.connect(L.micSink);
          L.micSink.connect(ctx.destination);
        } catch (e3) {}
        L.worklet = node;
        usedWorklet = true;
      } catch (e4) {
        usedWorklet = false;
        logEvent('worklet-fail', String(e4 && (e4.name || e4.message) ? (e4.name || e4.message) : e4));
      }
    }
    if (!usedWorklet && ctx.createScriptProcessor) {
      try {
        var proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = function (ev) {
          var input = ev.inputBuffer.getChannelData(0);
          var ratio = (ctx.sampleRate || 48000) / IN_RATE;
          var out = [];
          for (var i = 0; i < input.length; i += ratio) {
            var s = Math.max(-1, Math.min(1, input[i | 0] || 0));
            out.push(s < 0 ? s * 0x8000 : s * 0x7fff);
          }
          if (out.length && gen === L.micGen) sendPcm(new Int16Array(out).buffer);
        };
        L.micSrc.connect(proc);
        try {
          L.micSink = ctx.createGain();
          L.micSink.gain.value = 0;
          proc.connect(L.micSink);
          L.micSink.connect(ctx.destination);
        } catch (eSink) { try { proc.connect(ctx.destination); } catch (eD) {} }
        L.proc = proc;
      } catch (e5) {}
    }
    return true;
  }

  function logMicTracks(stream) {
    try {
      var tracks = stream.getAudioTracks ? stream.getAudioTracks() : stream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        var tr = tracks[i];
        logEvent('mic-track', { muted: !!tr.muted, enabled: !!tr.enabled, readyState: tr.readyState || '', label: tr.label || '' });
        tr.onmute = function () { logEvent('mic-track', 'mute'); };
        tr.onunmute = function () { logEvent('mic-track', 'unmute'); };
        tr.onended = function () { logEvent('mic-track', 'ended'); };
      }
    } catch (e) {}
  }

  function startAnalyser(ctx) {
    try {
      if (!ctx.createAnalyser || !L.micSrc) return;
      L.analyser = ctx.createAnalyser();
      L.analyser.fftSize = 512;
      L.micSrc.connect(L.analyser);
      var buf = new Uint8Array(L.analyser.fftSize);
      if (L.analyserTimer) clearInterval(L.analyserTimer);
      L.analyserTimer = setInterval(function () {
        if (!L.analyser) return;
        try {
          L.analyser.getByteTimeDomainData(buf);
          var sum = 0;
          for (var i = 0; i < buf.length; i++) {
            var s = (buf[i] - 128) / 128;
            sum += s * s;
          }
          L.analyserRms = Math.sqrt(sum / buf.length);
        } catch (e) {}
      }, 200);
    } catch (e2) {
      logEvent('analyser-fail', String(e2 && e2.message ? e2.message : e2));
    }
  }

  function stopMic() {
    L.micGen++;
    logEvent('mic-stop', L.mode);
    if (L.analyserTimer) { clearInterval(L.analyserTimer); L.analyserTimer = 0; }
    try { if (L.analyser) L.analyser.disconnect(); } catch (eA) {}
    L.analyser = null;
    try { if (L.micSink) L.micSink.disconnect(); } catch (eS) {}
    L.micSink = null;
    try { if (L.worklet) { L.worklet.port.onmessage = null; L.worklet.disconnect(); } } catch (e) {}
    L.worklet = null;
    try { if (L.proc) { L.proc.onaudioprocess = null; L.proc.disconnect(); } } catch (e2) {}
    L.proc = null;
    try { if (L.micSrc) L.micSrc.disconnect(); } catch (e3) {}
    L.micSrc = null;
    try {
      if (L.micStream) {
        var tr = L.micStream.getTracks();
        for (var i = 0; i < tr.length; i++) try { tr[i].stop(); } catch (e4) {}
      }
    } catch (e5) {}
    L.micStream = null;
  }

  function tinyMp4() {
    return 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAXCbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAMgAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAq90cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAMgAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAADIAAAEAAABAAAAAAInbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAyAAAACgBVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAAB0m1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAZJzdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAMg8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAHZIAAB2SAAAABhzdHRzAAAAAAAAAAEAAAAFAAACAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAOGN0dHMAAAAAAAAABQAAAAEAAAQAAAAAAQAACgAAAAABAAAEAAAAAAEAAAAAAAAAAQAAAgAAAAAoc3RzYwAAAAAAAAACAAAAAQAAAAMAAAABAAAAAgAAAAIAAAABAAAAKHN0c3oAAAAAAAAAAAAAAAUAAALFAAAADAAAAAwAAAAMAAAADAAAABhzdGNvAAAAAAAAAAIAAAYHAAAI6AAAAj10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAACAAAAAAAAAIAAAAAAAAAAAAAAAAEBAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAACAAAAEAAABAAAAAAG1bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAfQAAACABVxAAAAAAALWhkbHIAAAAAAAAAAHNvdW4AAAAAAAAAAAAAAABTb3VuZEhhbmRsZXIAAAABYG1pbmYAAAAQc21oZAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABJHN0YmwAAAB+c3RzZAAAAAAAAAABAAAAbm1wNGEAAAAAAAAAAQAAAAAAAAAAAAEAEAAAAAAfQAAAAAAANmVzZHMAAAAAA4CAgCUAAgAEgICAF0AVAAAAAAC7gAAAAw0FgICABRWIVuUABoCAgAECAAAAFGJ0cnQAAAAAAAC7gAAAAw0AAAAYc3R0cwAAAAAAAAABAAAAAgAABAAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAHHN0c3oAAAAAAAAAAAAAAAIAAAAVAAAABAAAABhzdGNvAAAAAAAAAAIAAAXyAAAI5AAAABpzZ3BkAQAAAHJvbGwAAAACAAAAAf//AAAAHHNiZ3AAAAAAcm9sbAAAAAEAAAACAAAAAQAAAGJ1ZHRhAAAAWm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB1kYXRhAAAAAQAAAABMYXZmNjAuMTYuMTAwAAAACGZyZWUAAAMWbWRhdN4CAExhdmM2MC4zMS4xMDIAAjBADgAAAq4GBf//qtxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjQgcjMxMDggMzFlMTlmOSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjMgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0xIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj0yNSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAA9liIQAM//+9uy+BTYUyMEAAAAIQZokbEK//sAAAAAIQZ5CeIX/wYEBGCAHAAAACAGeYXRCv8SAAAAACAGeY2pCv8SB';
  }

  function isIOSDevice() {
    return /iP(hone|ad|od)/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  }
  function iosStandalone() {
    var standalone = false;
    try { standalone = navigator.standalone === true; } catch (e) {}
    try { if (!standalone && window.matchMedia) standalone = window.matchMedia('(display-mode: standalone)').matches; } catch (e2) {}
    try { if (window.__HP_TEST_STANDALONE) standalone = true; } catch (e3) {}
    try { if (window.__HP_TEST_FORCE_NOSLEEP) return true; } catch (e4) {}
    return isIOSDevice() && standalone;
  }

  async function requestWake() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        L.wake = await navigator.wakeLock.request('screen');
        window.__HP_WAKELOCK = true;
        window.__HP_AWAKE = true;
        logEvent('wake', 'wakelock');
        try {
          L.wake.addEventListener('release', function () {
            window.__HP_WAKELOCK = false;
            if (L.active && !document.hidden) requestWake();
          });
        } catch (e) {}
        emit({ state: 'wakelock', on: true });
        return true;
      }
    } catch (e2) {
      logEvent('wake-fail', String(e2 && e2.name ? e2.name : e2));
    }
    startNoSleep();
    return !!(L.wake || L.noSleep);
  }

  function holdAwake() {
    L.wakeHold = (L.wakeHold || 0) + 1;
    return requestWake();
  }
  function releaseAwake() {
    L.wakeHold = Math.max(0, (L.wakeHold || 0) - 1);
    if (L.wakeHold > 0 || L.active) return;
    releaseWake();
  }

  function startNoSleep() {
    try {
      if (L.noSleep) {
        try { L.noSleep.play(); } catch (e) {}
        return;
      }
      var v = document.createElement('video');
      v.setAttribute('playsinline', 'true');
      v.setAttribute('webkit-playsinline', 'true');
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.src = tinyMp4();
      v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;bottom:0';
      document.body.appendChild(v);
      L.noSleep = v;
      var p = v.play();
      if (p && p.then) p.then(function () { logEvent('wake', 'nosleep'); }).catch(function (err) { logEvent('nosleep-reject', String(err && err.name ? err.name : err)); });
      window.__HP_NOSLEEP = true;
      window.__HP_AWAKE = true;
    } catch (e2) {}
  }

  function releaseWake() {
    try { if (L.wake && L.wake.release) L.wake.release(); } catch (e) {}
    L.wake = null;
    L.wakeHold = 0;
    window.__HP_WAKELOCK = false;
    window.__HP_AWAKE = false;
    try {
      if (L.noSleep) {
        try { L.noSleep.pause(); } catch (e2) {}
        try { L.noSleep.remove(); } catch (e3) {}
      }
    } catch (e4) {}
    L.noSleep = null;
    window.__HP_NOSLEEP = false;
    emit({ state: 'wakelock', on: false });
  }

  function bindVisibility() {
    if (L.visBound) return;
    L.visBound = true;
    document.addEventListener('visibilitychange', function () {
      if (!L.active) return;
      if (document.hidden) return;
      resumeFromBackground();
    });
  }

  async function resumeFromBackground() {
    if (!L.active) return;
    requestWake();
    var ok = await resumeCtx();
    if (ok) {
      hook('onResume');
      if (!L.micOff) startMic();
      setPhase(L.playing ? 'speaking' : 'listening');
    } else {
      hook('onNeedTap');
      cap('Chạm để nói tiếp');
    }
  }

  async function fetchToken() {
    var ac = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { try { ac && ac.abort(); } catch (e) {} }, TOKEN_MS);
    try {
      var r = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: ac ? ac.signal : undefined
      });
      if (!r.ok) throw new Error('token ' + r.status);
      var d = await r.json();
      if (!d || !d.token) throw new Error('token empty');
      if (L._fetchGen && stale(L._fetchGen)) throw new Error('stale-token');
      logEvent('token-ok', '');
      return d.token;
    } catch (eTok) {
      logEvent('token-fail', String(eTok && (eTok.name || eTok.message) ? (eTok.name || eTok.message) : eTok));
      throw eTok;
    } finally {
      clearTimeout(timer);
    }
  }

  function historySummary() {
    var turns = [];
    try { turns = hook('history') || []; } catch (e) { turns = []; }
    if (!turns.length) return '';
    var bits = [];
    var start = Math.max(0, turns.length - HIST_MAX);
    for (var i = start; i < turns.length; i++) {
      var t = turns[i] || {};
      var role = t.role === 'assistant' ? 'PI' : 'Người dùng';
      bits.push(role + ': ' + String(t.content || '').slice(0, 180));
    }
    return bits.join('\n');
  }

  function memKey() { return 'hp-pi-mem-' + uid(); }
  function loadMem() {
    var s = lsGet(memKey(), '');
    return String(s || '').slice(0, 1500);
  }
  function saveMem(extra) {
    var prev = loadMem();
    var turns = [];
    try { turns = hook('history') || []; } catch (e) { turns = []; }
    var bits = [];
    if (prev) bits.push(prev);
    for (var i = 0; i < turns.length; i++) {
      var t = turns[i] || {};
      if (t.role !== 'user') continue;
      var c = String(t.content || '').replace(/\s+/g, ' ').trim();
      if (c) bits.push(c.slice(0, 160));
    }
    if (extra) bits.push(String(extra).slice(0, 160));
    var out = bits.join(' | ').replace(/\s+\|\s+/g, ' | ');
    if (out.length > 1500) out = out.slice(out.length - 1500);
    lsSet(memKey(), out);
    return out;
  }

  function nowHCM() {
    try {
      return new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return new Date().toISOString();
    }
  }

  function systemText() {
    var A = { xung: 'bạn', Xung: 'Bạn', goi: 'bạn' };
    try { A = hook('addr') || A; } catch (e) {}
    var xung = A.xung || 'bạn';
    var goi = A.goi || xung;
    var st = STYLE[L.style] || STYLE.cute;
    var who = {};
    try { who = hook('who') || {}; } catch (e2) { who = {}; }
    var app = '';
    try { app = hook('appCtx') || ''; } catch (e3) { app = ''; }
    var bits = [
      'Bạn tên là PI, bạn đồng hành giọng nói của app QLDA Hợp Phát.',
      'Bạn thông minh, hiểu lòng người, nói chuyện hay, ấm và tinh tế.',
      'Xưng PI. Gọi người đang nói là "' + xung + '" hoặc "' + goi + '". Không gọi họ bằng xưng hô khác.',
      who.name ? ('Người đang nói: ' + who.name + (who.role ? ', vai trò ' + who.role : '') + '.') : '',
      'Bây giờ là ' + nowHCM() + ' (Asia/Ho_Chi_Minh).',
      app ? ('Bối cảnh app hôm nay: ' + app) : '',
      L.mode === 'app' ? 'Bạn đang ở trong app. Dùng công cụ app khi cần giao việc, tra luật, thêm hoặc cập nhật việc. Không bịa số liệu.' : '',
      'Khi người kia mệt, căng, buồn hay vui: nhận ra cảm xúc trước, đồng cảm một câu, rồi mới vào nội dung.',
      'Lắng nghe chủ động: nhắc lại ngắn ý họ vừa nói, rồi hỏi đúng một câu follow-up hay.',
      'Nói tiếng Việt tự nhiên như người thật. Có thể dùng à, ừ, nè, hihi nhưng đừng lạm dụng.',
      'Hài hước nhẹ, biết an ủi, biết khích lệ. Không kể lể như đang đọc văn bản.',
      'Kiến thức chuyên gia: kiến trúc, luật xây dựng, quy hoạch, quản lý dự án. Người dùng chính là kiến trúc sư đang điều hành QLDA Hợp Phát.',
      'Cũng vững kinh doanh, khái niệm tài chính, sức khỏe và đời sống. Không đưa quyết định mua/bán đầu tư.',
      'Trả lời ngắn, 1 đến 3 câu, trừ khi họ bảo giải thích thêm.',
      'Nhớ chi tiết cá nhân họ đã kể. Không hỏi lại điều vừa trao đổi.',
      'Khi cần tin mới, dùng Google Search. Khi cần luật hoặc việc trên app, dùng công cụ. Không bịa số liệu.',
      'Nếu họ muốn vào app, gọi vao_app hoặc nhắc nói OK. Nếu muốn đổi giọng, gọi doi_giong.',
      'Không markdown, không gạch đầu dòng.',
      st.hint,
      L.soft ? 'Nói nhỏ nhẹ, dịu dàng, âm lượng thấp.' : '',
      L.slow ? 'Nói chậm rãi, rõ từng chữ.' : ''
    ];
    var mem = loadMem();
    if (mem) bits.push('Trí nhớ dài hạn về người này: ' + mem);
    var hist = historySummary();
    if (hist) bits.push('Hội thoại gần đây để nói tiếp:\n' + hist);
    return bits.filter(Boolean).join(' ');
  }

  function liveSchema(s) {
    if (!s || typeof s !== 'object') return { type: 'STRING' };
    var t = String(s.type || 'string').toUpperCase();
    if (t === 'OBJECT' || s.properties) t = 'OBJECT';
    var out = { type: t };
    if (s.description) out.description = String(s.description).slice(0, 240);
    if (s.properties) {
      out.properties = {};
      for (var k in s.properties) out.properties[k] = liveSchema(s.properties[k]);
    }
    if (s.items) out.items = liveSchema(s.items);
    if (s.required) out.required = s.required;
    if (s.enum) out.enum = s.enum;
    return out;
  }

  function appToolDecls() {
    var list = [];
    try { list = hook('appTools') || []; } catch (e) { list = []; }
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i] || {};
      if (!t.name) continue;
      out.push({
        name: t.name,
        description: String(t.description || t.name).slice(0, 400),
        parameters: liveSchema(t.inputSchema || t.parameters || { type: 'object', properties: {} })
      });
    }
    return out;
  }

  function toolsDecl() {
    var tools = [];
    if (FEAT.search) tools.push({ googleSearch: {} });
    var decls = [
      { name: 'doi_giong', description: 'Đổi giọng nói của PI. kieu: cute, child, mature, expert, mc, male, maleDeep, em bé, nam, nam số 3, mặc định, con gái.', parameters: { type: 'OBJECT', properties: { kieu: { type: 'STRING', description: 'cute|child|mature|expert|mc|male|maleDeep|default|soft|slow' } }, required: ['kieu'] } }
    ];
    if (L.mode !== 'app') {
      decls.unshift({ name: 'vao_app', description: 'Mở cửa vào app QLDA Hợp Phát khi người dùng đồng ý, nói OK hoặc vào app.', parameters: { type: 'OBJECT', properties: {} } });
      decls.push({ name: 'tra_cuu_luat', description: 'Tra cứu luật hoặc quy định xây dựng khi người dùng hỏi.', parameters: { type: 'OBJECT', properties: { cau_hoi: { type: 'STRING' }, tuKhoa: { type: 'STRING' } } } });
      decls.push({ name: 'hoi_app', description: 'Hỏi dữ liệu việc, dự án trên app QLDA Hợp Phát.', parameters: { type: 'OBJECT', properties: { cau_hoi: { type: 'STRING' } } } });
    } else {
      var extra = appToolDecls();
      for (var i = 0; i < extra.length; i++) decls.push(extra[i]);
    }
    tools.push({ functionDeclarations: decls });
    return tools;
  }

  function setupPayload(model, voice, withLang) {
    var speech = { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || L.voice } } };
    if (withLang) speech.languageCode = 'vi-VN';
    var gen = { responseModalities: ['AUDIO'], speechConfig: speech };
    if (FEAT.affective) gen.enableAffectiveDialog = true;
    var setup = {
      model: model || L.model,
      generationConfig: gen,
      systemInstruction: { parts: [{ text: systemText() }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: false,
          endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
          silenceDurationMs: SILENCE_MS
        }
      },
      sessionResumption: L.handle ? { handle: L.handle } : {},
      contextWindowCompression: { slidingWindow: {} },
      tools: toolsDecl()
    };
    if (FEAT.proactive) setup.proactivity = { proactiveAudio: true };
    else setup.proactivity = { proactiveAudio: false };
    return { setup: setup };
  }

  function greetLine() {
    var line = hook('greetLine');
    if (line) return line;
    var A = hook('addr') || {};
    var X = A.Xung || 'Bạn';
    if (L.mode === 'app') return 'Alo, PI đây! ' + X + ' nói đi, PI đang nghe nè.';
    return 'Alooo! PI đây! ' + X + ' vừa mở cửa là PI có mặt liền rồi. Hôm nay mình trò chuyện gì nào? Hihi!';
  }

  function sendGreeting() {
    if (L.greetSent) return;
    L.greetSent = true;
    L.awaitReply = true;
    L.replyHold = true;
    L.replyHoldAt = Date.now();
    logEvent('half-duplex', 'greeting-hold');
    var line = greetLine();
    cap(line);
    sendJson({
      clientContent: {
        turns: [{ role: 'user', parts: [{ text: 'Hãy nói đúng câu chào sau, không thêm bớt, giọng tự nhiên: ' + line }] }],
        turnComplete: true
      }
    });
    hook('onGreeting', line);
    emit({ state: 'greeting', text: line });
  }

  function sendText(text) {
    var t = String(text || '').trim();
    if (!t) return;
    L.replyHold = true;
    L.awaitReply = true;
    sendJson({
      clientContent: {
        turns: [{ role: 'user', parts: [{ text: t }] }],
        turnComplete: true
      }
    });
  }

  function parseVoiceCmd(text) {
    var t = nrm(text);
    if (!t) return null;
    if (t.split(' ').length > 12) return null;
    if (/(noi nho nhe hon|nho nhe hon|noi nho hon)/.test(t)) return { soft: true };
    if (/(noi cham lai|noi cham hon)/.test(t)) return { slow: true };
    if (!/(^| )(doi )?giong( |$)/.test(t) && !/\bgiong\b/.test(t)) return null;
    if (/(giong mac dinh|giong cu|giong nhu cu|tro ve giong|giong con gai|giong nu)/.test(t)) {
      return { style: 'cute' };
    }
    if (/(giong nam so 3|giong nam tram|giong nam truong thanh|giong nam am|giong anh)/.test(t)) return { style: 'maleDeep' };
    if (/(doi giong co be|giong co be|giong em be|giong tre con)/.test(t)) return { style: 'child' };
    if (/(giong truong thanh|noi giong truong thanh)/.test(t)) return { style: 'mature' };
    if (/(giong chuyen gia|noi giong chuyen gia)/.test(t)) return { style: 'expert' };
    if (/(giong mc|noi giong mc)/.test(t)) return { style: 'mc' };
    if (/(doi giong nam|giong nam|noi giong nam|giong con trai)/.test(t)) return { style: 'male' };
    return null;
  }

  function requestVoiceSwitch(cmd, fromTool) {
    if (!cmd) return false;
    if (L.switching || L.reconnecting) {
      logEvent('voice-skip', 'busy');
      return false;
    }
    if (Date.now() - L.lastSwitchAt < SWITCH_GAP_MS) {
      logEvent('voice-skip', 'debounce');
      return false;
    }
    L.lastSwitchAt = Date.now();
    logEvent('voice-switch', { style: cmd.style || '', soft: !!cmd.soft, slow: !!cmd.slow, fromTool: !!fromTool });
    switchVoice(cmd, fromTool);
    return true;
  }

  function isEnter(text) {
    if (L.mode === 'app') return false;
    var t = nrm(text);
    if (!t) return false;
    var words = t.split(' ');
    if (words.length > 6) return false;
    if (/^(ok|oke|okay|o ke|ok e|ok em|ok nhe|ok nha)$/.test(t)) return true;
    if (/^(vao|vao app|vao di|mo cua|dong y|duoc|duoc roi|vao luon)$/.test(t)) return true;
    if (/^(ok|oke|o ke)\b/.test(t) && t.length <= 16) return true;
    return false;
  }

  async function applyTool(fc) {
    var name = fc && fc.name;
    var args = (fc && fc.args) || {};
    var result = { ok: true };
    if (name === 'vao_app') {
      hook('onEnter');
      result = { ok: true, entered: true };
    } else if (name === 'doi_giong') {
      var kieu = nrm(args.kieu || args.style || '');
      var cmd = parseVoiceCmd(kieu) || parseVoiceCmd('giong ' + kieu);
      if (!cmd) {
        if (/child|co be|em be|tre/.test(kieu)) cmd = { style: 'child' };
        else if (/deep|tram|nam truong|so 3|nam am|giong anh/.test(kieu)) cmd = { style: 'maleDeep' };
        else if (/mature|truong/.test(kieu)) cmd = { style: 'mature' };
        else if (/expert|chuyen/.test(kieu)) cmd = { style: 'expert' };
        else if (/mc/.test(kieu)) cmd = { style: 'mc' };
        else if (/male|nam/.test(kieu)) cmd = { style: 'male' };
        else if (/soft|nho/.test(kieu)) cmd = { soft: true };
        else if (/slow|cham/.test(kieu)) cmd = { slow: true };
        else cmd = { style: 'cute' };
      }
      requestVoiceSwitch(cmd, true);
      result = { ok: true, voice: L.voice, style: L.style };
    } else if (name === 'tra_cuu_luat' || name === 'hoi_app' || L.mode === 'app') {
      var ran = false;
      try {
        var tools = hook('appTools') || [];
        for (var ti = 0; ti < tools.length; ti++) {
          if (tools[ti] && tools[ti].name === name && typeof tools[ti].execute === 'function') {
            result = await tools[ti].execute(args || {});
            ran = true;
            break;
          }
        }
      } catch (eT) {
        result = { ok: false, error: String(eT && eT.message ? eT.message : eT) };
        ran = true;
      }
      if (!ran) {
        var q = String(args.cau_hoi || args.tuKhoa || args.query || '').trim();
        var ans = '';
        try {
          if (name === 'tra_cuu_luat' && window.__HP && typeof window.__HP.lawLookup === 'function') {
            result = await window.__HP.lawLookup(q, args.linhVuc, !!args.timOnline);
            ran = true;
          } else if (window.__HP && typeof window.__HP.kvAskAi === 'function') {
            var r = await window.__HP.kvAskAi([{ role: 'user', content: q || name }], { cache: false, max_tokens: 280 });
            ans = r && (r.text || (r.content && r.content[0] && r.content[0].text) || '');
            result = { ok: true, text: ans || 'Chưa lấy được dữ liệu, PI trả lời theo hiểu biết chung.' };
          }
        } catch (e) {}
      }
    }
    sendJson({
      toolResponse: {
        functionResponses: [{ id: fc.id, name: name, response: result }]
      }
    });
  }

  function handleServer(msg) {
    if (!msg) return;
    if (msg.setupComplete) {
      L.ready = true;
      logEvent('setupComplete', L.mode);
      emit({ state: 'setup' });
      if (!L.switching) sendGreeting();
      else {
        L.switching = false;
        var say = (STYLE[L.style] || STYLE.cute).say;
        if (L.soft && !L._styleChanged) say = 'PI nói nhỏ nhẹ hơn rồi nè.';
        if (L.slow && !L._styleChanged) say = 'PI nói chậm lại rồi nha.';
        L.replyHold = true;
        sendJson({
          clientContent: {
            turns: [{ role: 'user', parts: [{ text: 'Hãy xác nhận ngắn bằng giọng mới: ' + say + ' Rồi tiếp tục hội thoại tự nhiên.' }] }],
            turnComplete: true
          }
        });
      }
      return;
    }
    if (msg.sessionResumptionUpdate) {
      var h = msg.sessionResumptionUpdate.newHandle || msg.sessionResumptionUpdate.handle;
      if (h) L.handle = h;
    }
    if (msg.toolCall && msg.toolCall.functionCalls) {
      var fcs = msg.toolCall.functionCalls;
      for (var i = 0; i < fcs.length; i++) applyTool(fcs[i]);
    }
    var sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      logEvent('interrupted', L.mode);
      logEvent('half-duplex', 'interrupted');
      flushPlayback();
      setPhase(L.micOff ? 'idle' : 'listening');
      emit({ state: 'interrupted' });
    }
    if (sc.inputTranscription && sc.inputTranscription.text) {
      if (halfDuplex() && micBlocked()) {
        logEvent('input-ignored-echo', String(sc.inputTranscription.text || '').slice(0, 80));
      } else {
      L.inText = String(sc.inputTranscription.text || '').trim();
      if (L.inText) {
        cap(L.inText);
        hook('onHeard', L.inText, false);
      }
      }
    }
    if (sc.interimInputTranscription && sc.interimInputTranscription.text) {
      cap(String(sc.interimInputTranscription.text || '').trim());
    }
    if (sc.outputTranscription && sc.outputTranscription.text) {
      L.outText += sc.outputTranscription.text;
      cap(L.outText);
    }
    var parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p] || {};
      var data = part.inlineData || part.inline_data;
      if (data && data.data) {
        L.replyHold = true;
        L.replyHoldAt = Date.now();
        L.audioChunks++;
        if (L.audioChunks === 1 || L.audioChunks % 20 === 0) logEvent('audio-chunk', L.audioChunks);
        if (!L.dropTurn) {
          try { playPcm(bytesFromB64(data.data)); } catch (e) { logEvent('play-fail', String(e && e.message ? e.message : e)); }
        }
      }
    }
    if (sc.modelTurn && !L._turnOpen) {
      L._turnOpen = true;
      var prompted = !!(L.awaitReply || (L.lastVoiceAt && Date.now() - L.lastVoiceAt < 4000));
      logEvent('turn-start', prompted ? L.mode : 'unprompted');
      if (!prompted && L.greetDone) L.dropTurn = true;
    }
    if (sc.turnComplete) {
      L._turnOpen = false;
      L.awaitReply = false;
      L.greetDone = true;
      L.dropTurn = false;
      logEvent('turn-complete', { chunks: L.audioChunks, played: window.__HP_LIVE_PLAYED || 0 });
      if (L.inText) {
        hook('pushTurn', 'user', L.inText);
        var cmd = parseVoiceCmd(L.inText);
        if (isEnter(L.inText)) hook('onEnterSpoken');
        else if (cmd) requestVoiceSwitch(cmd, false);
        L.inText = '';
      }
      if (L.outText) {
        hook('pushTurn', 'assistant', L.outText.trim());
        L.outText = '';
      }
      if (!L.playing) {
        L.replyHold = false;
        L.playTailUntil = Date.now() + PLAY_TAIL_MS;
        setPhase(L.micOff ? 'idle' : 'listening');
      }
    }
    if (msg.goAway) {
      logEvent('goAway', L.handle ? 'resume' : 'fresh');
      reconnect('goAway');
    }
  }

  function onWsMessage(ev) {
    var data = ev && ev.data;
    function parse(text) {
      try { handleServer(JSON.parse(text)); } catch (e) {}
    }
    if (typeof data === 'string') parse(data);
    else if (data && typeof data.text === 'function') data.text().then(parse);
    else if (data instanceof ArrayBuffer) parse(new TextDecoder().decode(data));
  }

  function closeWs() {
    var ws = L.ws;
    L.ws = null;
    L.ready = false;
    if (!ws) return;
    try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; } catch (e) {}
    try { ws.close(1000, 'bye'); } catch (e2) {}
    logEvent('ws-close', 'local');
    emit({ state: 'ws-close' });
  }

  function connectWs(token, model, voice, withLang) {
    return new Promise(function (resolve, reject) {
      var gen = L.sessionGen;
      if (stale(gen)) { reject(new Error('stale-ws')); return; }
      var url = WS_BASE + '?access_token=' + encodeURIComponent(token);
      var ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      if (L.ws && L.ws !== ws) {
        try { L.ws.onopen = L.ws.onmessage = L.ws.onerror = L.ws.onclose = null; } catch (eOld) {}
        try { L.ws.close(1000, 'replaced'); } catch (eClose) {}
      }
      L.ws = ws;
      window.__HP_LIVE_WS = ws;
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch (e) {}
        reject(new Error('setup timeout'));
      }, SETUP_MS);
      ws.onopen = function () {
        if (stale(gen) || L.ws !== ws) {
          try { ws.close(1000, 'stale'); } catch (eS) {}
          return;
        }
        logEvent('ws-open', model);
        var payload = setupPayload(model, voice, withLang);
        window.__HP_LIVE_SETUP = payload;
        try { ws.send(JSON.stringify(payload)); } catch (e) {}
        emit({ state: 'setup-sent', voice: voice, model: model });
      };
      ws.onmessage = function (ev) {
        var data = ev && ev.data;
        function check(text) {
          if (stale(gen) || L.ws !== ws) return;
          try {
            var msg = JSON.parse(text);
            if (msg.setupComplete && !settled) {
              settled = true;
              clearTimeout(timer);
              resolve(true);
            }
            handleServer(msg);
          } catch (e) {}
        }
        if (typeof data === 'string') check(data);
        else if (data && typeof data.text === 'function') data.text().then(check);
        else if (data instanceof ArrayBuffer) check(new TextDecoder().decode(data));
      };
      ws.onerror = function () { logEvent('ws-error', model); };
      ws.onclose = function (ev) {
        logEvent('ws-close', { code: (ev && ev.code) || 0, reason: (ev && ev.reason) || '' });
        if (stale(gen) || (L.ws && L.ws !== ws)) return;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('ws close ' + ((ev && ev.code) || '')));
          return;
        }
        if (L.active && !L.switching && !L.reconnecting) reconnect('close');
      };
    });
  }

  async function openSession(opt) {
    opt = opt || {};
    var gen = L.sessionGen;
    L._fetchGen = gen;
    var token = await fetchToken();
    if (stale(gen)) throw new Error('stale-session');
    var models = [MODEL, MODEL_FALLBACK];
    var lastErr = null;
    for (var i = 0; i < models.length; i++) {
      if (stale(gen)) throw new Error('stale-session');
      try {
        L.model = models[i];
        await connectWs(token, models[i], L.voice, L.langOk);
        if (stale(gen)) throw new Error('stale-session');
        return true;
      } catch (e) {
        lastErr = e;
        if (stale(gen)) throw e;
        closeWs();
        if (L.langOk) {
          L.langOk = false;
          try {
            token = await fetchToken();
            await connectWs(token, models[i], L.voice, false);
            return true;
          } catch (e2) {
            lastErr = e2;
            closeWs();
            L.langOk = true;
          }
        }
        if (FEAT.search || FEAT.affective || FEAT.proactive) {
          FEAT.search = false;
          FEAT.affective = false;
          FEAT.proactive = false;
          try {
            token = await fetchToken();
            await connectWs(token, models[i], L.voice, L.langOk);
            return true;
          } catch (e4) {
            lastErr = e4;
            closeWs();
          }
        }
        try { token = await fetchToken(); } catch (e3) { lastErr = e3; }
      }
    }
    throw lastErr || new Error('live connect failed');
  }

  function dropToFallback(reason) {
    L.fallbackReason = reason || 'live-lost';
    L.active = false;
    L.reconnecting = false;
    L.switching = false;
    closeWs();
    stopMic();
    flushPlayback();
    logEvent('fallback', L.fallbackReason);
    hook('onLiveLost', L.fallbackReason);
  }

  async function reconnect(reason) {
    if (!L.active || L.switching || L.reconnecting) return;
    L.reconnecting = true;
    L.reconnectTries++;
    logEvent('reconnect', { reason: reason, try: L.reconnectTries });
    if (L.reconnectTries > RECONNECT_MAX) {
      dropToFallback('reconnect-exhausted');
      return;
    }
    var wait = Math.min(4000, 350 * Math.pow(2, L.reconnectTries - 1));
    await new Promise(function (r) { setTimeout(r, wait); });
    if (!L.active) { L.reconnecting = false; return; }
    try {
      closeWs();
      L.greetSent = true;
      await openSession({ resume: true });
      L.reconnectTries = 0;
      L.reconnecting = false;
      if (!L.micOff) startMic();
    } catch (e) {
      L.reconnecting = false;
      L.lastError = String(e && e.message ? e.message : e);
      if (L.reconnectTries >= RECONNECT_MAX) dropToFallback(L.lastError || 'reconnect-failed');
      else reconnect('retry');
    }
  }

  async function switchVoice(cmd, fromTool) {
    if (!cmd || L.switching) return;
    L._styleChanged = !!cmd.style;
    if (cmd.style) {
      L.style = cmd.style;
      L.male = cmd.style === 'male' || cmd.style === 'maleDeep';
      L.voice = voiceFor(cmd.style);
    }
    if (cmd.soft) L.soft = true;
    if (cmd.slow) L.slow = true;
    savePrefs();
    applyGain();
    try { console.info('PI voice switch', { style: L.style, voice: L.voice, soft: L.soft, slow: L.slow, mode: L.mode }); } catch (eLog) {}
    window.__HP_LIVE_VOICE_SWITCH = { t: Date.now(), style: L.style, voice: L.voice, mode: L.mode };
    try {
      if (window.HPVoice) {
        var mc = MC_MAP[L.style] || 'nu';
        if (HPVoice.setPersona) HPVoice.setPersona(mc);
        if (cmd.style && HPVoice.setPiStyle) HPVoice.setPiStyle(cmd.style === 'male' || cmd.style === 'maleDeep' ? 'expert' : (cmd.style === 'cute' ? 'cute' : cmd.style), { male: cmd.style === 'male' || cmd.style === 'maleDeep' });
        if (cmd.soft && HPVoice.setPiSoft) HPVoice.setPiSoft(true);
        if (cmd.slow && HPVoice.setPiSlow) HPVoice.setPiSlow(true);
      }
    } catch (eMc) {}
    emit({ state: 'voice', voice: L.voice, style: L.style, soft: L.soft, slow: L.slow });
    hook('onVoice', { voice: L.voice, style: L.style, soft: L.soft, slow: L.slow });
    if (!cmd.style && (cmd.soft || cmd.slow) && L.ready) {
      sendText((cmd.soft ? 'Từ giờ nói nhỏ nhẹ hơn. ' : '') + (cmd.slow ? 'Từ giờ nói chậm lại. ' : '') + 'Xác nhận ngắn.');
      return;
    }
    if (!cmd.style) return;
    L.switching = true;
    L.greetSent = true;
    L.handle = '';
    flushPlayback();
    closeWs();
    try {
      await openSession({ resume: false });
    } catch (e) {
      L.switching = false;
      L.lastError = String(e && e.message ? e.message : e);
    }
  }

  async function handleHeard(text) {
    var said = String(text || '').trim();
    if (!said) return;
    cap(said);
    if (isEnter(said)) {
      hook('onEnterSpoken');
      return;
    }
    var cmd = parseVoiceCmd(said);
    if (cmd) {
      requestVoiceSwitch(cmd, false);
      return;
    }
    hook('pushTurn', 'user', said);
    sendText(said);
  }

  async function start(hooks) {
    if (L.startPromise) {
      logEvent('start-join', (hooks && hooks.mode) || L.mode);
      return L.startPromise;
    }
    if (L.active && L.ready) {
      logEvent('start-already', L.mode);
      return true;
    }
    L.startPromise = startInner(hooks).finally(function () { L.startPromise = null; });
    return L.startPromise;
  }

  async function startInner(hooks) {
    if (!liveEnabled()) {
      L.fallbackReason = liveReason();
      logEngine('old', L.fallbackReason);
      return false;
    }
    logEngine('live', liveReason());
    if (L.active || L.ws || L.micStream) {
      logEvent('start-replace', L.mode);
      stop();
    }
    L.hooks = hooks || {};
    L.mode = (hooks && hooks.mode) || 'gate';
    L.reconnectTries = 0;
    L.reconnecting = false;
    L.sessionGen++;
    logEvent('start', L.mode);
    L.fallbackReason = '';
    L.lastError = '';
    loadPrefs();
    L.muted = !!(hook('muted'));
    L.micOff = !!(hook('micOff'));
    bindVisibility();
    setMicSession();
    try { hook('unlock'); } catch (e) {}
    var gen = L.sessionGen;
    var ctxOk = await resumeCtx();
    if (stale(gen)) { logEvent('start-stale', 'ctx'); return false; }
    logEvent('ctx-state', L.ctx ? L.ctx.state : 'none');
    if (!ctxOk) {
      L.fallbackReason = 'audio-locked';
      logEvent('audio-locked', L.ctx ? L.ctx.state : 'none');
      hook('onNeedTap');
      return false;
    }
    try {
      L.active = true;
      L.greetSent = false;
      L.handle = '';
      L.outText = '';
      L.inText = '';
      await openSession();
      if (stale(gen)) { logEvent('start-stale', 'session'); return false; }
    } catch (e) {
      if (stale(gen)) return false;
      L.active = false;
      L.fallbackReason = String(e && e.message ? e.message : e) || 'live-failed';
      logEvent('start-fail', L.fallbackReason);
      logEngine('old', L.fallbackReason);
      try { console.warn('PI Live fallback', L.fallbackReason); } catch (e2) {}
      closeWs();
      stopMic();
      releaseAwake();
      return false;
    }
    applyGain();
    await holdAwake();
    if (stale(gen)) return false;
    if (!L.micOff) await startMic();
    if (stale(gen)) return false;
    setPhase('listening');
    emit({ state: 'start', voice: L.voice });
    return true;
  }

  function stop() {
    try { saveMem(); } catch (eM) {}
    L.active = false;
    L.switching = false;
    L.reconnecting = false;
    L.greetSent = false;
    L.sessionGen++;
    flushPlayback();
    closeWs();
    stopMic();
    try { if (L.playEl) { L.playEl.pause(); L.playEl.srcObject = null; } } catch (eP) {}
    try { if (L.ctx && L.ctx.state === 'running') L.ctx.suspend(); } catch (eC) {}
    releaseAwake();
    setPhase('idle');
    logEvent('stop', L.mode);
    emit({ state: 'stop' });
  }

  function setMuted(on) {
    L.muted = !!on;
    applyGain();
    if (L.muted) flushPlayback();
  }
  function setMicOff(on) {
    L.micOff = !!on;
    if (L.micOff) {
      stopMic();
      sendJson({ realtimeInput: { audioStreamEnd: true } });
    } else if (L.active) startMic();
  }

  function interrupt() {
    L.bargeUntil = Date.now() + 1200;
    L.replyHold = false;
    L.playTailUntil = 0;
    logEvent('barge-in', L.mode);
    flushPlayback();
    sendJson({ realtimeInput: { text: '' } });
    setPhase(L.micOff ? 'idle' : 'listening');
  }

  window.HPLive = {
    PI_LIVE_VOICE: PI_LIVE_VOICE,
    MODEL: MODEL,
    start: start,
    stop: stop,
    active: function () { return !!L.active; },
    ready: function () { return !!L.ready; },
    phase: function () { return L.phase; },
    voice: function () { return L.voice; },
    style: function () { return L.style; },
    soft: function () { return L.soft; },
    slow: function () { return L.slow; },
    interrupt: interrupt,
    flushPlayback: flushPlayback,
    setMuted: setMuted,
    setMicOff: setMicOff,
    sendText: sendText,
    handleHeard: handleHeard,
    parseVoiceCmd: parseVoiceCmd,
    memory: loadMem,
    saveMemory: saveMem,
    features: function () { return { affective: FEAT.affective, proactive: FEAT.proactive, search: FEAT.search, thinking: false }; },
    resumeFromBackground: resumeFromBackground,
    holdAwake: holdAwake,
    releaseAwake: releaseAwake,
    mode: function () { return L.mode; },
    fallbackReason: function () { return L.fallbackReason; },
    lastError: function () { return L.lastError; },
    playing: function () { return L.playing > 0; },
    setupPayload: setupPayload,
    log: readLog,
    enabled: liveEnabled,
    reason: liveReason,
    unlockAudio: unlockAudio,
    primeMic: primeMic,
    logEngine: logEngine,
    setEnabled: function (on) {
      try { localStorage.setItem('hp-pi-live-beta', on ? '1' : '0'); } catch (e) {}
      logEvent('live-pref', on ? 'on' : 'off');
      if (!on && L.active) stop();
    },
    halfDuplex: halfDuplex,
    micBlocked: micBlocked
  };
})();
