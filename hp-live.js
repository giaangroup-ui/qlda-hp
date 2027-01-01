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
  var SILENCE_MS = 900;
  var PREFIX_MS = 300;
  var TOKEN_MS = 2800;
  var SETUP_MS = 6000;
  var HIST_MAX = 20;
  var MIC_ZERO_MS = 8000;
  var REPLY_WAIT_MS = 10000;
  var SPEECH_RMS = 0.018;
  var HEALTH_MS = 250;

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
  var LOG_MAX = 500;
  var SWITCH_GAP_MS = 5000;
  var PLAY_TAIL_MS = 400;
  var RECONNECT_MAX = 8;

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
    replyHoldAt: 0,
    workletReady: false,
    workletLoading: null,
    healthTimer: 0,
    micStartedAt: 0,
    micPeak: 0,
    speechAt: 0,
    speechHeard: false,
    replyDeadline: 0,
    ctxDeadAt: 0,
    gaveUp: false,
    keepOsc: null,
    keepGain: null,
    captureStream: null,
    capturePromise: null,
    micDenied: false,
    thinkOk: true,
    bgPaused: false,
    resumePromise: null,
    lastActiveAt: 0,
    idleTimer: 0,
    resumeLineAt: 0,
    wsLost: false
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

  function safeLogDetail(detail) {
    var text = '';
    try { text = typeof detail === 'string' ? detail : JSON.stringify(detail); } catch (e) { text = String(detail || ''); }
    return String(text || '').replace(/auth_tokens\/[A-Za-z0-9._-]+/g, 'auth_tokens/redacted').slice(0, 400);
  }

  function uploadPiLogs() {
    var uidNow = uid();
    if (!uidNow || uidNow === 'anon') return;
    var events = [];
    try { events = (readLog() || []).slice(-500).map(function (row) {
      return { t: row.t, type: row.type, detail: safeLogDetail(row.detail) };
    }); } catch (e) { events = []; }
    var payload = {
      events: events,
      updatedAt: Date.now(),
      version: (window.__HP_APP_VER || ''),
      userAgent: String(navigator.userAgent || '').slice(0, 240)
    };
    try { window.__HP_PI_LOG_UPLOAD = payload; } catch (eW) {}
    try {
      var db = window.__HP && window.__HP.S && window.__HP.S.db;
      if (db && db.collection) {
        var pr = db.collection('pi_logs').doc(uidNow).set(payload, { merge: true });
        if (pr && pr.catch) pr.catch(function () {});
      }
    } catch (e2) {}
    try {
      var body = JSON.stringify({ uid: uidNow, events: payload.events, version: payload.version, userAgent: payload.userAgent });
      fetch('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-pi-log', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body, keepalive: body.length < 60000, mode: 'cors' }).catch(function () {});
    } catch (e2) {
      logEvent('pi-log-upload-fail', String(e2 && e2.message ? e2.message : e2));
    }
  }

  function startLogUpload() {
    if (L.logTimer) return;
    L.logTimer = setInterval(uploadPiLogs, 30000);
    window.addEventListener('pagehide', uploadPiLogs);
    document.addEventListener('visibilitychange', function () { if (document.hidden) uploadPiLogs(); });
  }

  function logEvent(type, detail) {
    var key = String(type || '') + '|' + safeLogDetail(detail);
    var now = Date.now();
    if (L.logSpam && L.logSpam.key === key && now - L.logSpam.at < 2000) {
      L.logSpam.n++;
      L.logSpam.at = now;
      return;
    }
    if (L.logSpam && L.logSpam.n > 1) {
      var prev = { t: now, type: 'log-repeat', detail: L.logSpam.key + ' x' + L.logSpam.n };
      try {
        var held = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
        if (!Array.isArray(held)) held = [];
        held.push(prev);
        localStorage.setItem(LOG_KEY, JSON.stringify(held.slice(-LOG_MAX)));
      } catch (eR) {}
    }
    L.logSpam = { key: key, at: now, n: 1 };
    var row = { t: now, type: String(type || ''), detail: detail == null ? '' : detail };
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
      '  constructor() {',
      '    super();',
      '    this._ratio = sampleRate / 16000;',
      '    this._frac = 0;',
      '    this._lp = 0;',
      '    this._dc = 0;',
      '    this._acc = [];',
      '    this._sum = 0;',
      '    this._n = 0;',
      '    this._bands = [0,0,0,0,0,0,0,0];',
      '    this._tick = 0;',
      '  }',
      '  process(inputs) {',
      '    var ch = inputs[0] && inputs[0][0];',
      '    if (!ch || !ch.length) return true;',
      '    var a = Math.exp(-2 * Math.PI * 7000 / sampleRate);',
      '    for (var i = 0; i < ch.length; i++) {',
      '      var x = ch[i] || 0;',
      '      this._dc += (x - this._dc) * 0.002;',
      '      x -= this._dc;',
      '      this._lp = (1 - a) * x + a * this._lp;',
      '      this._sum += this._lp * this._lp;',
      '      this._n++;',
      '      var band = Math.min(7, (i * 8 / ch.length) | 0);',
      '      this._bands[band] += this._lp * this._lp;',
      '      this._frac += 1;',
      '      if (this._frac >= this._ratio) {',
      '        this._frac -= this._ratio;',
      '        var s = Math.max(-1, Math.min(1, this._lp));',
      '        this._acc.push(s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff));',
      '      }',
      '    }',
      '    this._tick++;',
      '    if (this._acc.length >= 320) {',
      '      var pcm = new Int16Array(this._acc);',
      '      this._acc = [];',
      '      var rms = this._n ? Math.sqrt(this._sum / this._n) : 0;',
      '      var bands = [];',
      '      for (var b = 0; b < 8; b++) bands.push(Math.sqrt(this._bands[b] / Math.max(1, this._n / 8)));',
      '      this._sum = 0; this._n = 0; this._bands = [0,0,0,0,0,0,0,0];',
      '      this.port.postMessage({ pcm: pcm.buffer, rms: rms, bands: bands }, [pcm.buffer]);',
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
    if (window.__HP_AUDIO_CTX && window.__HP_AUDIO_CTX.state !== 'closed') L.ctx = window.__HP_AUDIO_CTX;
    if (L.ctx && L.ctx.state === 'closed') {
      logEvent('ctx-closed', 'keep-singleton');
      return L.ctx;
    }
    if (!L.ctx) {
      try { L.ctx = new AC(); } catch (e) { L.ctx = null; }
      if (L.ctx) window.__HP_AUDIO_CTX = L.ctx;
      logEvent('ctx-create', L.ctx ? ('rate ' + (L.ctx.sampleRate || '')) : 'fail');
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
    try { L.playGain.connect(ctx.destination); } catch (e2) {}
    logEvent('play-route', 'audiocontext');
  }

  function preloadWorklet(ctx) {
    if (!ctx || !ctx.audioWorklet || typeof ctx.audioWorklet.addModule !== 'function') return Promise.resolve(false);
    if (L.workletReady) return Promise.resolve(true);
    if (L.workletLoading) return L.workletLoading;
    var src = workletSource();
    var url = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src);
    L.workletLoading = ctx.audioWorklet.addModule(url).then(function () {
      L.workletReady = true;
      logEvent('worklet-ready', 'data-url');
      return true;
    }).catch(function (err) {
      L.workletLoading = null;
      logEvent('worklet-fail', String(err && (err.name || err.message) ? (err.name || err.message) : err));
      return false;
    });
    return L.workletLoading;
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
    if (L.turnGate) return true;
    if (L.replyHold) return true;
    if (L.playing > 0) return true;
    if (Date.now() < L.playTailUntil) return true;
    return false;
  }

  function maybeLocalBarge(rms) {
    if (!halfDuplex() || !micBlocked()) {
      L.bargeLoudSince = 0;
      return;
    }
    var floor = Math.max(0.02, L.echoFloor || 0.02);
    var need = Math.max(0.09, floor * 3.8);
    if ((rms || 0) >= need) {
      if (!L.bargeLoudSince) L.bargeLoudSince = Date.now();
      if (Date.now() - L.bargeLoudSince >= 300) {
        L.localBargeUntil = Date.now() + 800;
        L.bargeUntil = Date.now() + 1200;
        L.bargeLoudSince = 0;
        logEvent('interrupted', { reason: 'local-barge', source: 'mic', rms: Math.round(rms * 1000) / 1000, floor: Math.round(floor * 1000) / 1000 });
        flushPlayback();
        L.turnGate = false;
        L.turnDone = true;
        L.replyHold = false;
        setPhase(L.micOff ? 'idle' : 'listening');
      }
    } else {
      L.bargeLoudSince = 0;
    }
  }

  function armTurnGate() {
    L.turnGate = true;
    L.turnDone = false;
    L.replyHold = true;
    L.replyHoldAt = Date.now();
    if (L.gateTimer) { clearTimeout(L.gateTimer); L.gateTimer = 0; }
  }

  function releaseTurnGate(reason) {
    if (L.gateTimer) { clearTimeout(L.gateTimer); L.gateTimer = 0; }
    L.gateTimer = setTimeout(function () {
      L.gateTimer = 0;
      if (L.playing > 0 || !L.turnDone) return;
      L.turnGate = false;
      L.replyHold = false;
      L.playTailUntil = Date.now() + PLAY_TAIL_MS;
      logEvent('half-duplex', 'gate-release ' + (reason || ''));
      if (L.active && !L.muted) setPhase(L.micOff ? 'idle' : 'listening');
    }, PLAY_TAIL_MS);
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
        new Promise(function (r) { setTimeout(r, 1200); })
      ]);
    } catch (e) {
      logEvent('ctx-resume-fail', String(e && (e.name || e.message) ? (e.name || e.message) : e));
    }
    logEvent('ctx-state', ctx.state || '');
    return ctx.state === 'running';
  }

  function streamLive(stream) {
    try {
      var tracks = stream && (stream.getAudioTracks ? stream.getAudioTracks() : stream.getTracks());
      if (!tracks || !tracks.length) return false;
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i] && tracks[i].readyState !== 'ended') return true;
      }
    } catch (e) {}
    return false;
  }

  var Mic = {
    stream: null,
    pending: null,
    endedOnce: false,
    endedTimer: 0,
    analyser: null,
    source: null,
    floor: 0,
    floorN: 0,
    floorAt: 0,
    level: 0
  };

  function micTrackLive(stream) {
    return streamLive(stream);
  }

  function gumAudio() {
    if (micTrackLive(Mic.stream)) return Promise.resolve(Mic.stream);
    if (Mic.pending) return Mic.pending;
    var gum = null;
    try { if (typeof window.__HP_TEST_GUM === 'function') gum = window.__HP_TEST_GUM; } catch (e) {}
    if (!gum && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    }
    if (!gum) return Promise.reject(new Error('no-getUserMedia'));
    logEvent('mic-prime', 'request');
    Mic.pending = gum({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    }).then(function (stream) {
      Mic.pending = null;
      Mic.stream = stream;
      Mic.endedOnce = false;
      bindMicTracks(stream);
      try { window.__HP_CAPTURE_LIVE = true; } catch (eC) {}
      logEvent('mic-prime', 'capture-live');
      return stream;
    }).catch(function (err) {
      Mic.pending = null;
      throw err;
    });
    return Mic.pending;
  }

  function bindMicTracks(stream) {
    try {
      var tracks = stream.getAudioTracks ? stream.getAudioTracks() : stream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        (function (tr) {
          tr.onmute = function () { logEvent('mic-track', 'mute'); };
          tr.onunmute = function () { logEvent('mic-track', 'unmute'); };
          tr.onended = function () {
            logEvent('mic-track', 'ended');
            if (Mic.stream === stream) Mic.stream = null;
            if (Mic.endedOnce) return;
            Mic.endedOnce = true;
            if (Mic.endedTimer) clearTimeout(Mic.endedTimer);
            Mic.endedTimer = setTimeout(function () {
              Mic.endedTimer = 0;
              if (!micTrackLive(Mic.stream)) gumAudio().catch(function () {});
            }, 400);
          };
        })(tracks[i]);
      }
    } catch (e) {}
  }

  function releaseMicTracks() {
    var stream = Mic.stream;
    Mic.stream = null;
    Mic.pending = null;
    if (!stream) return;
    try {
      var tr = stream.getTracks();
      for (var i = 0; i < tr.length; i++) try { tr[i].stop(); } catch (e) {}
    } catch (e2) {}
    try { window.__HP_CAPTURE_LIVE = false; } catch (e3) {}
  }

  function primeMic() {
    if (micTrackLive(Mic.stream)) {
      L.captureStream = Mic.stream;
      return Promise.resolve(Mic.stream);
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      try { if (typeof window.__HP_TEST_GUM !== 'function') return null; } catch (e) { return null; }
    }
    L.micPrime = gumAudio().then(function (stream) {
      L.captureStream = stream;
      L.micStream = stream;
      L.micDenied = false;
      return stream;
    }).catch(function (err) {
      L.micPrime = null;
      L.micDenied = true;
      logEvent('mic-prime-fail', String(err && err.name ? err.name : err));
      throw err;
    });
    return L.micPrime;
  }

  async function captureThenUnlock() {
    setMicSession();
    var stream = null;
    var denied = false;
    try {
      var pending = primeMic();
      if (pending) {
        stream = await Promise.race([
          pending,
          new Promise(function (_, rej) { setTimeout(function () { rej(new Error('mic-timeout')); }, 8000); })
        ]);
      } else {
        denied = true;
      }
    } catch (e) {
      denied = true;
      L.micDenied = true;
      logEvent('mic-denied', String(e && e.name ? e.name : '') + ' ' + String(e && e.message ? e.message : e));
    }
    var live = streamLive(stream) || streamLive(L.captureStream);
    if (live) {
      try { window.__HP_CAPTURE_LIVE = true; } catch (eL) {}
    }
    var ctx = ensureCtx();
    var running = await resumeCtx();
    if (ctx) preloadWorklet(ctx);
    var unlockKey = (ctx ? ctx.state : 'none') + ':' + (live ? '1' : '0');
    if (L.unlockLogKey !== unlockKey) {
      L.unlockLogKey = unlockKey;
      logEvent('ctx-unlock', ctx ? ctx.state : 'none');
      logEvent('autoplay-unlock', { capture: !!live, ctx: ctx ? ctx.state : 'none', denied: !!denied });
    }
    if (live) {
      try { requestWake(); } catch (eW) {}
    }
    return { capture: !!live, running: !!running, denied: !!denied && !live, state: ctx ? ctx.state : 'none' };
  }

  function unlockAudio() {
    captureThenUnlock();
    return true;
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
    var peak = 0;
    for (var pi = 0; pi < n; pi += 8) peak += ch[pi] * ch[pi];
    L.outRms = Math.sqrt(peak / Math.max(1, Math.ceil(n / 8)));
    window.__HP_LIVE_PLAYED = (window.__HP_LIVE_PLAYED || 0) + 1;
    setPhase('speaking');
    src.onended = function () {
      L.playing = Math.max(0, L.playing - 1);
      var ix = L.sources.indexOf(src);
      if (ix >= 0) L.sources.splice(ix, 1);
      if (!L.playing) {
        L.playTailUntil = Date.now() + PLAY_TAIL_MS;
        if (L.turnDone) releaseTurnGate('drained');
      }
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
    if (rms > L.micPeak) L.micPeak = rms;
    if (rms > 0.01) L.lastVoiceAt = Date.now();
    if (!silent && rms >= SPEECH_RMS) noteSpeech();
    L.micFramesWindow++;
    if (!L.micStatAt) L.micStatAt = Date.now();
    if (Date.now() - L.micStatAt >= 5000) {
      var winRms = Math.round((L.micRmsWindow || 0) * 1000) / 1000;
      var anRms = Math.round((L.analyserRms || 0) * 1000) / 1000;
      logEvent('mic-5s', { frames: L.micFramesWindow, rms: winRms, analyser: anRms, worklet: Math.round((L.workletRms || 0) * 1000) / 1000, uplink: L.uplinkBytes || 0, silent: !!silent, hold: !!L.replyHold, playing: L.playing });
      L.uplinkBytes = 0;
      L.micRmsWindow = 0;
      L.micFramesWindow = 0;
      L.micStatAt = Date.now();
    }
    maybeLocalBarge(rms);
    } catch (eN) {}
  }

  function sendPcm(buf) {
    if (!L.active || L.micOff || !L.ready || L.bgPaused || document.hidden) return;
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
      L.uplinkBytes = (L.uplinkBytes || 0) + silent.length;
      return;
    }
    L.micFrames++;
    window.__HP_LIVE_MIC = L.micFrames;
    L.uplinkBytes = (L.uplinkBytes || 0) + bytes.length;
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
    var reuse = (streamLive(Mic.stream) && L.micStream === Mic.stream) ? Mic.stream : (streamLive(L.captureStream) && L.micStream === L.captureStream ? L.captureStream : null);
    if (!reuse) {
      L.micPrime = null;
      if (!streamLive(L.captureStream)) L.captureStream = null;
    }
    if (!reuse && (L.micStream || L.worklet || L.proc)) stopMic();
    else if (reuse && (L.worklet || L.proc) && L.micSrc && L.graphStream === reuse) {
      L.micStream = reuse;
      return true;
    }
    var gen = ++L.micGen;
    logEvent('mic-start', L.mode);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      L.lastError = 'no-getUserMedia';
      return false;
    }
    setMicSession();
    var stream = reuse;
    try {
      if (!stream || !streamLive(stream)) {
        L.micPrime = null;
        stream = await Promise.race([
          primeMic() || gumAudio(),
          new Promise(function (_, rej) { setTimeout(function () { rej(new Error('mic-timeout')); }, 8000); })
        ]);
      }
    } catch (e) {
      L.lastError = 'mic-denied';
      logEvent('mic-denied', String(e && e.name ? e.name : '') + ' ' + String(e && e.message ? e.message : e));
      hook('onMicDenied');
      return false;
    }
    if (gen !== L.micGen || !L.active || stale(session)) {
      if (!reuse && !micTrackLive(Mic.stream)) {
        try { stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (eStop) {}
      }
      logEvent('mic-stale', session);
      return false;
    }
    L.micStream = stream;
    L.captureStream = stream;
    L.graphStream = stream;
    logMicTracks(stream);
    var ctx = ensureCtx();
    if (!ctx) return false;
    await resumeCtx();
    if (ctx.state !== 'running') {
      logEvent('ctx-state', ctx.state || '');
      return false;
    }
    try { L.micSrc = ctx.createMediaStreamSource(stream); } catch (e2) { logEvent('mic-source-fail', String(e2 && e2.message ? e2.message : e2)); return false; }
    startAnalyser(ctx);
    var usedWorklet = false;
    if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function') {
      try {
        var loaded = await preloadWorklet(ctx);
        if (!loaded) throw new Error('worklet-load');
        if (stale(session) || gen !== L.micGen) {
          logEvent('mic-stale', 'worklet');
          return false;
        }
        var node = new AudioWorkletNode(ctx, 'hp-live-cap');
        node.port.onmessage = function (ev) {
          if (gen !== L.micGen) return;
          var d = ev.data;
          if (d && d.pcm) {
            L.workletRms = d.rms || 0;
            L.workletBands = d.bands || null;
            sendPcm(d.pcm);
          } else sendPcm(d);
        };
        L.micSrc.connect(node);
        try {
          L.micSink = ctx.createGain();
          L.micSink.gain.value = 0;
          node.connect(L.micSink);
          L.micSink.connect(ctx.destination);
        } catch (e3) {}
        L.worklet = node;
        usedWorklet = true;
        logEvent('mic-graph', 'worklet');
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
        logEvent('mic-graph', 'script');
      } catch (e5) {}
    }
    L.micStartedAt = Date.now();
    L.micPeak = 0;
    return !!(L.worklet || L.proc);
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
      try {
        L.anSink = ctx.createGain();
        L.anSink.gain.value = 0;
        L.analyser.connect(L.anSink);
        L.anSink.connect(ctx.destination);
      } catch (eAn) {}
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
          var raw = Math.sqrt(sum / buf.length);
          if (!Mic.floorAt) Mic.floorAt = Date.now();
          if (Date.now() - Mic.floorAt < 1000) {
            Mic.floorN++;
            Mic.floor += (raw - Mic.floor) / Mic.floorN;
          }
          var voiced = Math.max(0, raw - (Mic.floor || 0) * 1.15);
          if ((L.workletRms || 0) > 0.0008) voiced = Math.max(voiced, L.workletRms);
          Mic.level = voiced;
          L.analyserRms = (L.analyserRms || 0) * 0.45 + voiced * 0.55;
          if (L.analyserRms > L.micPeak) L.micPeak = L.analyserRms;
          if (micBlocked()) {
            L.echoFloor = (L.echoFloor || 0.01) * 0.92 + L.analyserRms * 0.08;
          }
          maybeLocalBarge(L.analyserRms);
          if (!micBlocked() && L.analyserRms >= SPEECH_RMS) noteSpeech();
        } catch (e) {}
      }, 16);
    } catch (e2) {
      logEvent('analyser-fail', String(e2 && e2.message ? e2.message : e2));
    }
  }

  function noteSpeech() {
    L.speechHeard = true;
    L.speechAt = Date.now();
    L.replyDeadline = 0;
  }

  function noteReply() {
    L.speechHeard = false;
    L.replyDeadline = 0;
  }

  function stopHealth() {
    if (L.healthTimer) {
      clearInterval(L.healthTimer);
      L.healthTimer = 0;
    }
  }

  function holdingMic() {
    return !!(L.replyHold || L.playing || Date.now() < L.playTailUntil || L.switching || L.reconnecting);
  }

  function healthTick() {
    if (!L.active || L.gaveUp || L.bgPaused || document.hidden) return;
    var now = Date.now();
    if (L.ctx && L.ctx.state !== 'running' && L.ctx.state !== 'closed') {
      if (!L.ctxDeadAt) L.ctxDeadAt = now;
      try { L.ctx.resume(); } catch (eR) {}
      if (now - L.ctxDeadAt > 1600) {
        dropToFallback('audiocontext-' + (L.ctx.state || 'dead'));
        return;
      }
    } else {
      L.ctxDeadAt = 0;
    }
    if (!L.micOff && L.micStartedAt && !holdingMic()) {
      var peak = Math.max(L.micRms || 0, L.analyserRms || 0);
      if (peak < 0.0008) {
        if (!L.zeroSince) L.zeroSince = now;
        if (now - L.zeroSince >= MIC_ZERO_MS) {
          dropToFallback('mic-rms-0');
          return;
        }
      } else {
        L.zeroSince = 0;
      }
    } else {
      L.zeroSince = 0;
    }
    if (L.speechHeard && L.speechAt && !holdingMic()) {
      var quietFor = now - L.speechAt;
      var stillLoud = (L.analyserRms || 0) >= SPEECH_RMS || (L.micRms || 0) >= SPEECH_RMS;
      if (!stillLoud && quietFor >= SILENCE_MS && !L.replyDeadline) {
        L.replyDeadline = L.speechAt + SILENCE_MS + REPLY_WAIT_MS;
      }
    }
    if (L.replyDeadline && now >= L.replyDeadline && !holdingMic() && !L.playing) {
      dropToFallback('no-reply');
    }
  }

  function startHealth() {
    stopHealth();
    L.healthTimer = setInterval(healthTick, HEALTH_MS);
  }

  function releaseCtx() {
    stopKeepAlive();
    try { if (L.ctx && L.ctx.state === 'running') L.ctx.suspend(); } catch (eS) {}
  }

  function stopKeepAlive() {
    try { if (L.keepOsc) L.keepOsc.stop(); } catch (e) {}
    try { if (L.keepOsc) L.keepOsc.disconnect(); } catch (e2) {}
    try { if (L.keepGain) L.keepGain.disconnect(); } catch (e3) {}
    L.keepOsc = null;
    L.keepGain = null;
  }

  function startKeepAlive() {
    var ctx = L.ctx;
    if (!ctx || L.keepOsc) return;
    try {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      g.gain.value = 0;
      osc.frequency.value = 20;
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      L.keepOsc = osc;
      L.keepGain = g;
      logEvent('wake', 'audiocontext-keepalive');
      window.__HP_NOSLEEP = true;
      window.__HP_AWAKE = true;
    } catch (e) {}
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
    L.micStream = micTrackLive(Mic.stream) ? Mic.stream : null;
    L.captureStream = L.micStream;
    if (!streamLive(L.captureStream)) {
      L.captureStream = null;
      L.micPrime = null;
      try { window.__HP_CAPTURE_LIVE = false; } catch (eC) {}
    }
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

  function noteAwakeActivity() {
    L.lastActiveAt = Date.now();
    armIdleRelease();
  }

  function armIdleRelease() {
    if (L.idleTimer) clearTimeout(L.idleTimer);
    L.idleTimer = setTimeout(function () {
      L.idleTimer = 0;
      if (!L.active && !(L.wakeHold > 0)) return;
      if (Date.now() - (L.lastActiveAt || 0) < 120000) {
        armIdleRelease();
        return;
      }
      logEvent('wake-idle', '2min');
      releaseWake();
    }, 120000);
  }

  function conversationAwake() {
    return !!(L.active || L.wakeHold > 0 || L.bgPaused);
  }

  async function requestWake() {
    noteAwakeActivity();
    var locked = false;
    try {
      if (L.wake && L.wake.released === false) {
        locked = true;
      } else if (navigator.wakeLock && navigator.wakeLock.request) {
        L.wake = await navigator.wakeLock.request('screen');
        window.__HP_WAKELOCK = true;
        window.__HP_AWAKE = true;
        logEvent('wakelock ok', '');
        locked = true;
        try {
          if (!L.wake._hpBound) {
            L.wake._hpBound = true;
            L.wake.addEventListener('release', function () {
              window.__HP_WAKELOCK = false;
              logEvent('wakelock fail', 'released');
              L.wake = null;
              if (conversationAwake() && !document.hidden) requestWake();
            });
          }
        } catch (e) {}
        emit({ state: 'wakelock', on: true });
      } else {
        logEvent('wakelock fail', 'unsupported');
      }
    } catch (e2) {
      logEvent('wakelock fail', String(e2 && e2.name ? e2.name : e2));
    }
    startNoSleep();
    if (!locked && L.ctx) startKeepAlive();
    return !!(locked || L.noSleep || L.keepOsc);
  }

  function holdAwake() {
    L.wakeHold = (L.wakeHold || 0) + 1;
    bindVisibility();
    return requestWake();
  }
  function releaseAwake(force) {
    if (force) L.wakeHold = 0;
    else L.wakeHold = Math.max(0, (L.wakeHold || 0) - 1);
    if (!force && (L.wakeHold > 0 || L.active)) return;
    if (L.active && !force) return;
    releaseWake();
  }

  function startNoSleep() {
    try {
      if (L.noSleep) {
        if (L.noSleep.paused) {
          var again = L.noSleep.play();
          if (again && again.then) again.then(function () { logEvent('nosleep-video ok', 'restart'); }).catch(function (err) { logEvent('nosleep-video fail', String(err && err.name ? err.name : err)); });
        }
        return;
      }
      var v = document.createElement('video');
      v.id = 'hp-nosleep-video';
      v.setAttribute('playsinline', 'true');
      v.setAttribute('webkit-playsinline', 'true');
      v.muted = true;
      v.defaultMuted = true;
      v.volume = 0;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.setAttribute('aria-hidden', 'true');
      v.src = 'assets/nosleep.mp4';
      v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0.01;pointer-events:none;left:0;bottom:0';
      v.addEventListener('pause', function () {
        if (!conversationAwake() || document.hidden) return;
        try {
          var p2 = v.play();
          if (p2 && p2.catch) p2.catch(function () {});
        } catch (eP) {}
      });
      document.body.appendChild(v);
      L.noSleep = v;
      var p = v.play();
      if (p && p.then) {
        p.then(function () {
          window.__HP_NOSLEEP = true;
          window.__HP_AWAKE = true;
          logEvent('nosleep-video ok', '');
        }).catch(function (err) {
          logEvent('nosleep-video fail', String(err && err.name ? err.name : err));
        });
      } else {
        window.__HP_NOSLEEP = true;
        logEvent('nosleep-video ok', 'sync');
      }
    } catch (e2) {
      logEvent('nosleep-video fail', String(e2 && e2.message ? e2.message : e2));
    }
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
    stopKeepAlive();
    window.__HP_NOSLEEP = false;
    if (L.idleTimer) { clearTimeout(L.idleTimer); L.idleTimer = 0; }
    emit({ state: 'wakelock', on: false });
  }

  function pauseForBackground() {
    if (!L.active && !(L.wakeHold > 0)) return;
    L.bgPaused = true;
    flushPlayback();
    logEvent('bg-pause', L.mode);
  }

  function bindVisibility() {
    if (L.visBound) return;
    L.visBound = true;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        pauseForBackground();
        return;
      }
      if (conversationAwake()) requestWake();
      resumeFromBackground();
    });
    window.addEventListener('pagehide', function () {
      pauseForBackground();
    });
  }

  function sendResumeLine() {
    if (!L.ready) return;
    if (L.resumeLineAt && Date.now() - L.resumeLineAt < 4000) return;
    L.resumeLineAt = Date.now();
    var hist = historySummary();
    var line = 'Em đây, mình nói tiếp nhé';
    L.greetSent = true;
    L.awaitReply = true;
    L.replyHold = true;
    L.replyHoldAt = Date.now();
    cap(line);
    sendJson({
      clientContent: {
        turns: [{ role: 'user', parts: [{ text: 'Hãy nói đúng một câu, không chào lại từ đầu: ' + line + (hist ? (' Tiếp tục chủ đề đang dở. Hội thoại vừa rồi:\n' + hist) : '') }] }],
        turnComplete: true
      }
    });
    hook('onCaption', line);
    logEvent('resume-line', line);
  }

  async function resumeFromBackground() {
    if (L.resumePromise) return L.resumePromise;
    L.resumePromise = resumeFromBackgroundInner().finally(function () { L.resumePromise = null; });
    return L.resumePromise;
  }

  async function resumeFromBackgroundInner() {
    if (!L.active && !(L.wakeHold > 0)) {
      try { await captureThenUnlock(); } catch (eC) {}
      return;
    }
    var t0 = Date.now();
    requestWake();
    var cap = await captureThenUnlock();
    var ok = !!(cap && cap.running) || await resumeCtx();
    if (!L.active) {
      L.bgPaused = false;
      return;
    }
    if (!ok) {
      L.bgPaused = false;
      dropToFallback('audiocontext-resume');
      return;
    }
    if (!L.micOff) {
      try { await startMic(); } catch (eM) {}
    }
    var liveOk = !!(L.ws && L.ws.readyState === 1 && L.ready);
    if (!liveOk || L.wsLost) {
      L.wsLost = false;
      try {
        L.greetSent = true;
        closeWs();
        await openSession({ resume: true });
        liveOk = !!(L.ready);
      } catch (eR) {
        liveOk = false;
        L.lastError = String(eR && eR.message ? eR.message : eR);
      }
      if (!liveOk) {
        try {
          L.handle = '';
          L.greetSent = true;
          await openSession({ resume: false });
          liveOk = !!(L.ready);
        } catch (eF) {
          liveOk = false;
        }
      }
    }
    L.bgPaused = false;
    if (!liveOk) {
      dropToFallback(L.lastError || 'resume-failed');
      return;
    }
    hook('onResume');
    sendResumeLine();
    setPhase(L.playing ? 'speaking' : 'listening');
    logEvent('bg-resume', Date.now() - t0);
  }

  async function fetchToken() {
    var last = null;
    for (var attempt = 0; attempt < 2; attempt++) {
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
        last = eTok;
        logEvent('token-fail', String(eTok && eTok.name ? eTok.name : '') + ' ' + String(eTok && eTok.message ? eTok.message : eTok));
        if (attempt === 0) await new Promise(function (res) { setTimeout(res, 180); });
      } finally {
        clearTimeout(timer);
      }
    }
    throw last || new Error('token empty');
  }

  function historySummary() {
    var turns = [];
    try { turns = hook('history') || []; } catch (e) { turns = []; }
    if (!turns.length) return '';
    var bits = [];
    var start = Math.max(0, turns.length - HIST_MAX);
    for (var i = start; i < turns.length; i++) {
      var t = turns[i] || {};
      var role = (t.role === 'assistant' || t.who === 'kv') ? 'Em' : 'Người dùng';
      bits.push(role + ': ' + String(t.content || t.t || '').slice(0, 180));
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
    var ownerTalk = xung === 'anh';
    var bits = [
      'Em là PI, người bạn đồng hành bằng giọng nói trong app QLDA Hợp Phát.',
      'Em xưng em, nói ngôi thứ nhất. Em không tự gọi mình là PI, không kể việc em đang làm, không nói để em kiểm tra.',
      ownerTalk ? 'Người đang nói là anh, kiến trúc sư và chủ công ty. Em gọi anh là anh.' : ('Em gọi người đang nói là "' + xung + '" hoặc "' + goi + '".'),
      who.name ? ('Tên người đang nói: ' + who.name + '.') : '',
      'Bây giờ là ' + nowHCM() + '.',
      app ? ('Bối cảnh app hôm nay: ' + app) : '',
      'Em nói tiếng Việt ấm, tự nhiên, như người thật đang ngồi cạnh.',
      'Em lắng nghe chủ động: đáp ngắn bằng dạ hoặc vâng, nhắc lại ý chính, nhận ra cảm xúc, rồi hỏi đúng một câu tiếp theo.',
      'Mặc định em nói ngắn, một đến ba câu. Khi anh bảo giải thích thêm, em nói kỹ hơn và nói hết ý, không tự cắt giữa chừng.',
      'Nếu câu trả lời cần tra cứu hoặc sẽ mất hơn một giây, em đáp ngay một tiếng ngắn như Dạ hoặc Vâng anh, rồi mới trả lời. Không nói câu chờ khi trả lời được ngay.',
      'Em trả lời gọn, rõ, rồi gợi ý một việc hữu ích. Hóm hỉnh vừa phải, tôn trọng, không độc thoại dài nếu không được hỏi.',
      'Khi cảm xúc đổi, em gọi công cụ bieu_cam với một mã: vui_ve, cuoi_lon, yeu_thuong, hung_phan, buon, khoc, tuc_gian, phan_no, ngac_nhien, thac_mac, suy_nghi, tinh_nghich, dong_y, cam_on, buon_ngu, chao_ban, e_then, xau_ho, lo_lang, so_hai, chong_mat, hon, le_luoi, ngau, tu_hao, met_moi, khoc_vui, ngac_nhien_vui. Bị trêu thì tuc_gian. Bị chọc nhiều thì phan_no. Được khen thì cuoi_lon hoặc hung_phan hoặc tu_hao. Nghe yêu thì yeu_thuong. Cảm ơn thì cam_on. Đồng ý thì dong_y. Bất ngờ thì ngac_nhien. Hỏi lại thì thac_mac. Đang nghĩ thì suy_nghi. Buồn thì buon. Khóc thì khoc. Khóc vì vui thì khoc_vui. Buồn ngủ thì buon_ngu. Mệt thì met_moi. Ngại hoặc thẹn thì e_then. Xấu hổ thì xau_ho. Lo thì lo_lang. Sợ thì so_hai. Chóng mặt thì chong_mat. Hôn hoặc thơm thì hon. Lè lưỡi thì le_luoi. Ngầu thì ngau. Tự hào thì tu_hao. Ngạc nhiên vui thì ngac_nhien_vui. Chào thì chao_ban. Bình thường thì vui_ve.',
      'Em không dừng giữa câu như hết chuyện. Nếu chưa đủ dữ liệu, em nói ngắn là chưa có rồi hỏi một ý.',
      L.mode === 'app' ? 'Khi hỏi tiến độ, việc trễ hay một dự án, em dùng công cụ rồi trả lời bằng số liệu thật.' : '',
      'Hài hước nhẹ, đúng lúc. Không markdown, không gạch đầu dòng.',
      'Nếu muốn vào app, em nhắc nói OK. Nếu muốn đổi giọng, em làm theo lệnh đổi giọng.',
      st.hint,
      L.soft ? 'Em nói nhỏ nhẹ.' : '',
      L.slow ? 'Em nói chậm, rõ từng chữ.' : ''
    ];
    var mem = loadMem();
    if (mem) bits.push('Trí nhớ dài hạn: ' + mem);
    var sum = loadSummary();
    if (sum) bits.push('Tóm tắt hội thoại trước: ' + sum);
    var hist = historySummary();
    if (hist) bits.push('Hội thoại gần đây để nói tiếp:\n' + hist);
    return bits.filter(Boolean).join(' ');
  }

  function summaryKey() { return 'hp-pi-sum-' + uid(); }
  function loadSummary() { return lsGet(summaryKey(), ''); }
  function saveSummary(extra) {
    var prev = loadSummary();
    var next = (prev ? prev + ' ' : '') + String(extra || '');
    if (next.length > 1800) next = next.slice(next.length - 1800);
    lsSet(summaryKey(), next);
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
      { name: 'doi_giong', description: 'Đổi giọng nói của PI. kieu: cute, child, mature, expert, mc, male, maleDeep, em bé, nam, nam số 3, mặc định, con gái.', parameters: { type: 'OBJECT', properties: { kieu: { type: 'STRING', description: 'cute|child|mature|expert|mc|male|maleDeep|default|soft|slow' } }, required: ['kieu'] } },
      { name: 'bieu_cam', description: 'Đổi biểu cảm quả cầu khi cảm xúc của PI đổi.', parameters: { type: 'OBJECT', properties: { cam_xuc: { type: 'STRING', description: 'vui_ve|cuoi_lon|yeu_thuong|hung_phan|buon|khoc|tuc_gian|phan_no|ngac_nhien|thac_mac|suy_nghi|tinh_nghich|dong_y|cam_on|buon_ngu|chao_ban|e_then|xau_ho|lo_lang|so_hai|chong_mat|hon|le_luoi|ngau|tu_hao|met_moi|khoc_vui|ngac_nhien_vui', enum: ['vui_ve', 'cuoi_lon', 'yeu_thuong', 'hung_phan', 'buon', 'khoc', 'tuc_gian', 'phan_no', 'ngac_nhien', 'thac_mac', 'suy_nghi', 'tinh_nghich', 'dong_y', 'cam_on', 'buon_ngu', 'chao_ban', 'e_then', 'xau_ho', 'lo_lang', 'so_hai', 'chong_mat', 'hon', 'le_luoi', 'ngau', 'tu_hao', 'met_moi', 'khoc_vui', 'ngac_nhien_vui'] } }, required: ['cam_xuc'] } }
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
    if (L.thinkOk !== false) gen.thinkingConfig = { thinkingBudget: 0 };
    var setup = {
      model: model || L.model,
      generationConfig: gen,
      systemInstruction: { parts: [{ text: systemText() }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: false,
          startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
          endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
          silenceDurationMs: SILENCE_MS,
          prefixPaddingMs: L.vadPadOk === false ? undefined : PREFIX_MS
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
    if (L.mode === 'app') return 'Alo, em đây! ' + X + ' nói đi, em đang nghe nè.';
    return 'Alooo! PI đây! ' + X + ' vừa mở cửa là em có mặt liền rồi. Hôm nay mình trò chuyện gì nào? Hihi!';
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
    L.toolAt = Date.now();
    var name = fc && fc.name;
    var args = (fc && fc.args) || {};
    var result = { ok: true };
    if (name === 'bieu_cam') {
      try {
        var cam = String(args.cam_xuc || args.emotion || 'neutral');
        if (window.KV_VOICE_SESSION && KV_VOICE_SESSION.setEmotion) KV_VOICE_SESSION.setEmotion(cam, 'tool');
        L.emoToolAt = Date.now();
      } catch (eE) {}
      result = { ok: true };
    } else if (name === 'vao_app') {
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
            result = await Promise.race([
              Promise.resolve(tools[ti].execute(args || {})),
              new Promise(function (resolve) {
                setTimeout(function () { resolve({ ok: false, error: 'timeout', text: 'Chưa lấy kịp dữ liệu.' }); }, 3000);
              })
            ]);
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
          } else if (window.__HP && typeof window.__HP.kvVoiceLookup === 'function') {
            result = window.__HP.kvVoiceLookup(q || name);
            ran = true;
          } else if (window.__HP && typeof window.__HP.kvAskAi === 'function') {
            var r = await window.__HP.kvAskAi([{ role: 'user', content: q || name }], { cache: false, max_tokens: 280 });
            ans = r && (r.text || (r.content && r.content[0] && r.content[0].text) || '');
            result = { ok: true, text: ans || 'Chưa lấy được dữ liệu.' };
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

  function noteEmotion(state, source) {
    logEvent('emotion', String(state || 'neutral') + ' ' + String(source || ''));
  }

  function noteEmotionText(text, source) {
    try {
      if (L.emoToolAt && Date.now() - L.emoToolAt < 4000) return;
      var t = nrm(text);
      if (!t) return;
      var emo = '';
      if (/cam on|thank/.test(t)) emo = 'cam_on';
      else if (/(^| )(ok|oke|dong y|duoc)( |$)/.test(t)) emo = 'dong_y';
      else if (/(^| )(hon|thom)( |$)/.test(t)) emo = 'hon';
      else if (/(^| )(yeu|thuong)( |$)/.test(t)) emo = 'yeu_thuong';
      else if (/tu hao/.test(t)) emo = 'tu_hao';
      else if (/(^| )(ngau)( |$)/.test(t)) emo = 'ngau';
      else if (/chong mat/.test(t)) emo = 'chong_mat';
      else if (/(^| )(met|met moi)( |$)/.test(t)) emo = 'met_moi';
      else if (/(^| )(ngai|then|e then)( |$)/.test(t)) emo = 'e_then';
      else if (/xau ho/.test(t)) emo = 'xau_ho';
      else if (/(^| )(so|so hai)( |$)/.test(t)) emo = 'so_hai';
      else if (/(^| )(lo|lo lang)( |$)/.test(t)) emo = 'lo_lang';
      else if (/le luoi/.test(t)) emo = 'le_luoi';
      else if (/khoc vui|vui qua khoc/.test(t)) emo = 'khoc_vui';
      else if (/ngac nhien vui|wow/.test(t)) emo = 'ngac_nhien_vui';
      else if (/tuyet voi|hung phan/.test(t)) emo = 'hung_phan';
      else if (/(^| )(khoc)( |$)/.test(t)) emo = 'khoc';
      else if (/(^| )(ngu|buon ngu)( |$)/.test(t)) emo = 'buon_ngu';
      else if (/(^| )(chao|hello)( |$)/.test(t)) emo = 'chao_ban';
      else if (/tai sao|sao vay|thac mac/.test(t)) emo = 'thac_mac';
      else if (/(^| )(gian|gheo|choc|hu|tuc)( |$)/.test(t) || /lam em dau/.test(t)) emo = 'tuc_gian';
      else if (/(^| )(hihi|haha|vui|khen)( |$)/.test(t)) emo = 'cuoi_lon';
      else if (/troi oi|bat ngo/.test(t)) emo = 'ngac_nhien';
      else if (/(^| )(buon|tiec)( |$)/.test(t)) emo = 'buon';
      if (emo && window.KV_VOICE_SESSION && KV_VOICE_SESSION.setEmotion) KV_VOICE_SESSION.setEmotion(emo, source || 'text');
    } catch (eK) {}
  }

  function handleServer(msg) {
    if (!msg) return;
    if (msg.setupComplete) {
      L.ready = true;
      logEvent('setupComplete', L.mode);
      emit({ state: 'setup' });
      if (L.bgPaused) L.greetSent = true;
      else if (!L.switching) sendGreeting();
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
      var onlyEmo = fcs.length > 0;
      for (var ei = 0; ei < fcs.length; ei++) if (!fcs[ei] || fcs[ei].name !== 'bieu_cam') onlyEmo = false;
      if (!onlyEmo) setPhase('thinking');
      for (var i = 0; i < fcs.length; i++) applyTool(fcs[i]);
    }
    if (msg.goAway) {
      var left = msg.goAway.timeLeft || msg.goAway.time_left || '';
      logEvent('goAway', { handle: !!L.handle, timeLeft: left });
      reconnect('goAway');
    }
    var sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      var localBarge = Date.now() < (L.localBargeUntil || 0);
      if (halfDuplex() && micBlocked() && !localBarge) {
        logEvent('interrupted', { reason: 'ignored-echo', source: 'server', mode: L.mode });
      } else {
        logEvent('interrupted', { reason: localBarge ? 'local-barge' : 'server', source: localBarge ? 'mic' : 'server', mode: L.mode });
        L.flashUntil = Date.now() + 280;
        flushPlayback();
        L.turnGate = false;
        L.turnDone = true;
        L.replyHold = false;
        setPhase(L.micOff ? 'idle' : 'listening');
        emit({ state: 'interrupted' });
      }
    }
    if (sc.generationComplete) {
      logEvent('generation-complete', L.mode);
    }
    if (sc.voiceActivity || sc.voiceActivityDetectionSignal) {
      logEvent('vad', sc.voiceActivity || sc.voiceActivityDetectionSignal);
    }
    if (sc.inputTranscription && sc.inputTranscription.text) {
      if (halfDuplex() && micBlocked()) {
        logEvent('input-ignored-echo', String(sc.inputTranscription.text || '').slice(0, 80));
      } else {
      L.inText = String(sc.inputTranscription.text || '').trim();
      if (L.inText) {
        logEvent('heard', L.inText.slice(0, 80));
        cap(L.inText);
        hook('onHeard', L.inText, false);
        noteEmotionText(L.inText, 'heard');
      }
      }
    }
    if (sc.interimInputTranscription && sc.interimInputTranscription.text) {
      cap(String(sc.interimInputTranscription.text || '').trim());
    }
    if (sc.outputTranscription && sc.outputTranscription.text) {
      L.outText += sc.outputTranscription.text;
      cap(L.outText);
      noteEmotionText(sc.outputTranscription.text, 'said');
    }
    var parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p] || {};
      if (part.thought === true || part.thought === 'true') {
        logEvent('thought-skip', String(part.text || '').slice(0, 80));
        continue;
      }
      var data = part.inlineData || part.inline_data;
      if (data && data.data) {
        armTurnGate();
        noteReply();
        L.audioChunks++;
        if (L.audioChunks === 1 || L.audioChunks % 20 === 0) logEvent('audio-chunk', L.audioChunks);
        if (!L.dropTurn) {
          try { playPcm(bytesFromB64(data.data)); } catch (e) { logEvent('play-fail', String(e && e.message ? e.message : e)); }
        }
      }
    }
    if (sc.modelTurn && !L._turnOpen) {
      L._turnOpen = true;
      var prompted = !!(L.awaitReply || L.turnGate || (L.lastVoiceAt && Date.now() - L.lastVoiceAt < 20000) || (L.toolAt && Date.now() - L.toolAt < 20000));
      logEvent('turn-start', prompted ? L.mode : 'unprompted');
      if (!prompted && L.greetDone) L.dropTurn = true;
    }
    if (sc.turnComplete) {
      L._turnOpen = false;
      L.awaitReply = false;
      L.greetDone = true;
      L.dropTurn = false;
      noteReply();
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
        saveSummary('Em: ' + L.outText.trim().slice(0, 180));
        L.outText = '';
      }
      L.turnDone = true;
      if (!L.playing) releaseTurnGate('turn-complete');
      else L.replyHold = true;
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
        var code = (ev && ev.code) || 0;
        if (code === 1008 || code === 1003 || code === 1007) {
          dropToFallback('ws-close-' + code);
          return;
        }
        if (L.bgPaused || document.hidden) {
          L.wsLost = true;
          L.ready = false;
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
        if (L.vadPadOk !== false) {
          L.vadPadOk = false;
          try {
            token = await fetchToken();
            await connectWs(token, models[i], L.voice, L.langOk);
            return true;
          } catch (eVad) {
            lastErr = eVad;
            closeWs();
          }
        }
        if (L.thinkOk !== false) {
          L.thinkOk = false;
          try {
            token = await fetchToken();
            await connectWs(token, models[i], L.voice, L.langOk);
            return true;
          } catch (eThink) {
            lastErr = eThink;
            closeWs();
          }
        }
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
    if (L.gaveUp && !L.active) return;
    L.fallbackReason = reason || 'live-lost';
    L.gaveUp = true;
    L.active = false;
    L.reconnecting = false;
    L.switching = false;
    L.sessionGen++;
    stopHealth();
    closeWs();
    stopMic();
    flushPlayback();
    releaseCtx();
    logEvent('fallback', L.fallbackReason);
    try { console.warn('PI Live fallback', L.fallbackReason); } catch (eF) {}
    hook('onLiveLost', L.fallbackReason);
  }

  async function reconnect(reason) {
    if (!L.active || L.switching) return;
    if (L.reconnecting) {
      L.reconnectAgain = reason || 'again';
      return;
    }
    L.reconnecting = true;
    L.reconnectTries++;
    logEvent('reconnect', { reason: reason, try: L.reconnectTries });
    if (L.reconnectTries >= RECONNECT_MAX) {
      dropToFallback('reconnect-exhausted');
      return;
    }
    var wait = reason === 'goAway' ? 0 : Math.min(400, 120 * L.reconnectTries);
    if (wait) await new Promise(function (r) { setTimeout(r, wait); });
    if (!L.active) { L.reconnecting = false; return; }
    try {
      closeWs();
      L.greetSent = true;
      await openSession({ resume: true });
      L.reconnectTries = 0;
      L.reconnecting = false;
      if (!L.micOff) startMic();
      if (L.reconnectAgain) {
        var again = L.reconnectAgain;
        L.reconnectAgain = '';
        reconnect(again);
      }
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
    if (L.gaveUp) {
      L.fallbackReason = L.fallbackReason || 'session-fallback';
      logEvent('start-skip', L.fallbackReason);
      return false;
    }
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
    if (L.active || L.ws) {
      logEvent('start-replace', L.mode);
      stop({ keepMic: streamLive(L.captureStream) || streamLive(L.micStream) });
    }
    L.hooks = hooks || {};
    L.mode = (hooks && hooks.mode) || 'gate';
    L.reconnectTries = 0;
    L.reconnecting = false;
    L.sessionGen++;
    logEvent('start', L.mode);
    L.fallbackReason = '';
    L.lastError = '';
    L.speechHeard = false;
    L.replyDeadline = 0;
    L.micPeak = 0;
    L.micStartedAt = 0;
    loadPrefs();
    L.muted = !!(hook('muted'));
    L.micOff = !!(hook('micOff'));
    bindVisibility();
    startLogUpload();
    setMicSession();
    try { hook('unlock'); } catch (e) {}
    var gen = L.sessionGen;
    var cap = await captureThenUnlock();
    if (stale(gen)) { logEvent('start-stale', 'ctx'); return false; }
    var ctxOk = !!(cap && cap.running);
    logEvent('ctx-state', L.ctx ? L.ctx.state : 'none');
    if (!ctxOk) {
      L.fallbackReason = 'audio-locked';
      logEvent('audio-locked', L.ctx ? L.ctx.state : 'none');
      hook('onNeedTap');
      return false;
    }
    L.active = true;
    L.greetSent = false;
    L.handle = '';
    L.outText = '';
    L.inText = '';
    applyGain();
    await holdAwake();
    if (stale(gen)) return false;
    if (!L.micOff) {
      var micOk = await startMic();
      if (stale(gen)) return false;
      if (!micOk) {
        dropToFallback(L.lastError || 'mic-start-failed');
        return false;
      }
    }
    try {
      await openSession();
      if (stale(gen)) { logEvent('start-stale', 'session'); return false; }
    } catch (e) {
      if (stale(gen)) return false;
      L.fallbackReason = String(e && e.message ? e.message : e) || 'live-failed';
      logEvent('start-fail', L.fallbackReason);
      logEngine('old', L.fallbackReason);
      dropToFallback(L.fallbackReason);
      return false;
    }
    if (stale(gen)) return false;
    startHealth();
    setPhase('listening');
    emit({ state: 'start', voice: L.voice });
    return true;
  }

  function stop(opt) {
    opt = opt || {};
    try { saveMem(); } catch (eM) {}
    L.active = false;
    L.bgPaused = false;
    L.wsLost = false;
    L.switching = false;
    L.reconnecting = false;
    L.greetSent = false;
    L.sessionGen++;
    stopHealth();
    flushPlayback();
    closeWs();
    if (opt.keepMic) {
      L.micGen++;
      try { if (L.worklet) { L.worklet.port.onmessage = null; L.worklet.disconnect(); } } catch (eW) {}
      L.worklet = null;
      try { if (L.proc) { L.proc.onaudioprocess = null; L.proc.disconnect(); } } catch (eP) {}
      L.proc = null;
      try { if (L.micSrc) L.micSrc.disconnect(); } catch (eS) {}
      L.micSrc = null;
      L.micStream = L.captureStream;
    } else {
      stopMic();
      L.captureStream = null;
      L.micPrime = null;
    }
    try { if (L.ctx && L.ctx.state === 'running') L.ctx.suspend(); } catch (eC) {}
    stopKeepAlive();
    releaseAwake(true);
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
    logEvent('interrupted', { reason: 'tap', source: 'orb', mode: L.mode });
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
    pauseForBackground: pauseForBackground,
    holdAwake: holdAwake,
    releaseAwake: releaseAwake,
    mode: function () { return L.mode; },
    fallbackReason: function () { return L.fallbackReason; },
    lastError: function () { return L.lastError; },
    playing: function () { return L.playing > 0; },
    setupPayload: setupPayload,
    log: readLog,
    noteEmotion: noteEmotion,
    uploadLogs: uploadPiLogs,
    enabled: liveEnabled,
    reason: liveReason,
    unlockAudio: unlockAudio,
    primeMic: primeMic,
    releaseMic: releaseMicTracks,
    captureThenUnlock: captureThenUnlock,
    captureLive: function () { return streamLive(L.captureStream) || streamLive(L.micStream); },
    audioContext: function () { return L.ctx; },
    logEngine: logEngine,
    gaveUp: function () { return !!L.gaveUp; },
    setEnabled: function (on) {
      try { localStorage.setItem('hp-pi-live-beta', on ? '1' : '0'); } catch (e) {}
      logEvent('live-pref', on ? 'on' : 'off');
      if (!on && L.active) stop();
      if (on) L.gaveUp = false;
    },
    halfDuplex: halfDuplex,
    micBlocked: micBlocked,
    levels: function () {
      var mic = Math.max(L.workletRms || 0, L.analyserRms || 0, Mic.level || 0, L.micRms || 0);
      try { if (window.__HP_TEST_MIC_LEVEL != null) mic = +window.__HP_TEST_MIC_LEVEL || 0; } catch (eT) {}
      var out = 0;
      if (L.playing > 0) out = L.muted ? 0 : Math.max(0.12, Math.min(1, (L.outRms || 0.2) * 2.4));
      return { mic: mic, out: out, bands: L.workletBands || null, blocked: micBlocked(), interrupted: Date.now() < (L.flashUntil || 0) };
    }
  };
})();
