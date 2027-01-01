/* QLDA Hợp Phát – giọng MC tiếng Việt
   Câu cố định: MP3 neural đã thu sẵn (Hoài My / Nam Minh).
   Mọi câu động: Edge Function qlda-tts (6 giọng nhân vật).
   Không dùng speechSynthesis. Mất mạng hoặc TTS lỗi thì im lặng, không đọc giọng máy. */
(function () {
  'use strict';

  var PERSONA_KEY = 'hp-mcgioi';
  var RATE_KEY = 'hp-vrate';
  var MUTE_KEY = 'hp-vmute';
  var PI_STYLE_KEY = 'hp-pi-style';
  var PI_SOFT_KEY = 'hp-pi-soft';
  var PI_SLOW_KEY = 'hp-pi-slow';
  var PI_MALE_KEY = 'hp-pi-male';
  var VOICE_IDS = ['nu', 'nam', 'trecon', 'onggia', 'longtieng', 'kechuyen'];
  var VOICES = [
    { id: 'nu', label: 'Hoài My', shortLabel: 'Hoài My', desc: 'Nữ duyên dáng, mặc định', icon: '👩' },
    { id: 'nam', label: 'Nam Minh', shortLabel: 'Nam Minh', desc: 'Nam trầm ấm', icon: '👨' },
    { id: 'trecon', label: 'Trẻ con', shortLabel: 'Trẻ con', desc: 'Bé Kiến dễ thương, cao & vui tươi', icon: '🧒' },
    { id: 'onggia', label: 'Ông già', shortLabel: 'Ông già', desc: 'Lão Kiến hiền hậu, trầm chậm', icon: '👴' },
    { id: 'longtieng', label: 'Nam lồng tiếng', shortLabel: 'Lồng tiếng', desc: 'Giọng phim/kịch tính', icon: '🎬' },
    { id: 'kechuyen', label: 'Nữ kể chuyện', shortLabel: 'Kể chuyện', desc: 'Ngọt ngào, truyền cảm', icon: '📖' }
  ];
  var VOICE_MAP = {};
  for (var vi = 0; vi < VOICES.length; vi++) VOICE_MAP[VOICES[vi].id] = VOICES[vi];
  var TTS_URL = 'https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts';
  var CACHE_NAME = 'qlda-tts-cache-v1';
  var CACHE_MAX = 150;
  var LRU_MAX = 40;
  var SEG_MIN = 260;
  var SEG_MAX = 400;
  var TTS_MAX = 450;
  var BREATH_MS = 140;
  var listeners = [];
  var speaking = false;
  var speechRunId = 0;
  var halted = false;
  var audio = null;
  var unlocked = false;
  var audioCtx = null;
  var ctxPrimed = false;
  var bufSrc = null;
  var playEnds = [];
  var playTimers = [];
  var inflight = [];
  var prefetching = {};
  var preparing = {};
  var blobUrls = [];
  var lru = [];
  var SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  var speakStartedAt = 0;
  var lastChunkText = '';
  var speakOv = null;
  var playGain = null;
  var isIOS = /iP(hone|ad|od)/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);

  var NUMW = '(\\d+(?:[.,]\\d+)*)';
  var VIR = [
    [/\bTP\.?\s?HCM\b|\bTPHCM\b/g, 'Thành phố Hồ Chí Minh'],
    [/\bHN\b/g, 'Hà Nội'],
    [/\bTP\.\s?/g, 'thành phố '],
    [/\bUBND\b/g, 'Ủy ban nhân dân'],
    [/\bBĐS\b/g, 'bất động sản'],
    [/\bQCVN\b/g, 'quy chuẩn Việt Nam'],
    [/\bTCVN\b/g, 'tiêu chuẩn Việt Nam'],
    [/\bPCCC\b/g, 'phòng cháy chữa cháy'],
    [/\bGPXD\b/g, 'giấy phép xây dựng'],
    [/\bTKCS\b/g, 'thiết kế cơ sở'],
    [/\bTKKT\b/g, 'thiết kế kỹ thuật'],
    [/\bTKTC\b/g, 'thiết kế thi công'],
    [/\bBVTC\b/g, 'bản vẽ thi công'],
    [/\bĐTM\b/g, 'đánh giá tác động môi trường'],
    [/\bCĐT\b/g, 'chủ đầu tư'],
    [/\bKSĐH\b/g, 'khảo sát địa hình'],
    [/\bKSĐC\b/g, 'khảo sát địa chất'],
    [/\bKTS\b/g, 'kiến trúc sư'],
    [/\bNĐ-CP\b/g, 'Nghị định Chính phủ'],
    [/\bTT-BXD\b/g, 'Thông tư Bộ Xây dựng'],
    [/\bQH\d*\b/g, 'Quốc hội'],
    [/\bQLDA\b/g, 'Quản lý dự án'],
    [/\bHP\b/g, 'Hợp Phát'],
    [/\bQ([1-4])\/(\d{4})/g, 'quý $1 năm $2'],
    [/(^|[^y\d])(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, '$1ngày $2 tháng $3 năm $4'],
    [/\b(\d{1,2})\/(\d{4})\b/g, 'tháng $1 năm $2'],
    [/(^|[^y\d])(\d{1,2})\/(\d{1,2})\b(?!\/)/g, '$1ngày $2 tháng $3'],
    [/\b(\d{1,2})[:h](\d{2})\b/g, '$1 giờ $2'],
    [/\b(\d{1,2})h\b/g, '$1 giờ'],
    [new RegExp(NUMW + '\\s?(VNĐ|VND|đồng|đ)(?![A-Za-zÀ-ỹ])', 'g'), '$1 đồng'],
    [/\bVNĐ\b|\bVND\b/g, 'đồng'],
    [new RegExp(NUMW + '\\s?%', 'g'), '$1 phần trăm'],
    [/%/g, ' phần trăm'],
    [new RegExp(NUMW + '\\s?(m2|m²)', 'g'), '$1 mét vuông'],
    [new RegExp(NUMW + '\\s?ha\\b', 'g'), '$1 héc ta'],
    [new RegExp(NUMW + '\\s?km\\b', 'g'), '$1 ki lô mét'],
    [/\bAI\b/g, 'Ây Ai'],
    [/\bCEO\b/g, 'giám đốc điều hành'],
    [/&/g, ' và '],
    [/\+/g, ' cộng '],
    [/\s\/\s/g, ', ']
  ];

  function lsGet(k, d) {
    try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function isVoice(g) { return VOICE_IDS.indexOf(g) >= 0; }
  function voiceInfo(id) { return VOICE_MAP[id] || VOICE_MAP.nu; }
  function clipPersona() {
    var g = persona();
    return (g === 'nu' || g === 'nam') ? g : '';
  }
  function storedPersona() {
    var g = lsGet(PERSONA_KEY, '');
    if (isVoice(g)) return g;
    var old = lsGet('hp-kvgiong', 'auto');
    if (isVoice(old)) return old;
    return 'nu';
  }
  function persona() {
    if (speakOv && isVoice(speakOv.voice)) return speakOv.voice;
    return storedPersona();
  }
  function setPersona(g) {
    g = isVoice(g) ? g : 'nu';
    stop();
    lsSet(PERSONA_KEY, g);
    lsSet('hp-kvgiong', g);
    emit({ state: 'persona', persona: g });
    return g;
  }
  function rate() {
    var r = parseFloat(lsGet(RATE_KEY, '1'));
    return isFinite(r) ? Math.min(1.15, Math.max(0.82, r)) : 1;
  }
  function setRate(r) { lsSet(RATE_KEY, String(r)); return rate(); }
  function ttsRate() {
    if (speakOv && speakOv.rate) return speakOv.rate;
    var r = rate();
    if (r <= 0.9) return 'cham';
    if (r >= 1.05) return 'nhanh';
    return 'vua';
  }
  function piStyle() {
    var s = lsGet(PI_STYLE_KEY, 'cute');
    if (s === 'child' || s === 'mature' || s === 'expert' || s === 'mc' || s === 'cute') return s;
    return 'cute';
  }
  function piSoft() { return lsGet(PI_SOFT_KEY, '0') === '1'; }
  function piSlow() { return lsGet(PI_SLOW_KEY, '0') === '1'; }
  function piMale() { return lsGet(PI_MALE_KEY, '0') === '1'; }
  function piParams() {
    var style = piStyle();
    var voice = 'kechuyen';
    var rateName = 'nhanh';
    if (style === 'child') { voice = 'trecon'; rateName = 'vua'; }
    else if (style === 'mature') { voice = 'nu'; rateName = 'vua'; }
    else if (style === 'expert') { voice = piMale() ? 'nam' : 'nu'; rateName = 'cham'; }
    else if (style === 'mc') { voice = 'nu'; rateName = 'nhanh'; }
    if (piSlow()) rateName = 'cham';
    return { style: style, voice: voice, rate: rateName, volume: piSoft() ? 0.52 : 1, soft: piSoft(), slow: piSlow(), male: piMale() };
  }
  function setPiStyle(style, opt) {
    opt = opt || {};
    style = (style === 'child' || style === 'mature' || style === 'expert' || style === 'mc') ? style : 'cute';
    lsSet(PI_STYLE_KEY, style);
    if (style === 'expert') lsSet(PI_MALE_KEY, opt.male ? '1' : '0');
    emit({ state: 'pi-voice', pi: piParams() });
    return piParams();
  }
  function setPiSoft(on) { lsSet(PI_SOFT_KEY, on ? '1' : '0'); applyVolume(); return piSoft(); }
  function setPiSlow(on) { lsSet(PI_SLOW_KEY, on ? '1' : '0'); return piSlow(); }
  function volume() {
    if (speakOv && speakOv.volume != null) return speakOv.volume;
    return 1;
  }
  function applyVolume() {
    var v = volume();
    try { if (audio) audio.volume = v; } catch (e) {}
    try { if (playGain) playGain.gain.value = v; } catch (e2) {}
  }
  function beginPiSpeak() {
    speakOv = piParams();
    applyVolume();
    return speakOv;
  }
  function endPiSpeak() {
    speakOv = null;
    applyVolume();
  }
  function ensureGain(ctx) {
    if (!ctx) return null;
    if (!playGain || playGain.context !== ctx) {
      try {
        playGain = ctx.createGain();
        playGain.connect(ctx.destination);
      } catch (e) { playGain = null; }
    }
    applyVolume();
    return playGain;
  }
  function muted() { return lsGet(MUTE_KEY, '0') === '1'; }
  function setMuted(on) {
    lsSet(MUTE_KEY, on ? '1' : '0');
    if (on) stop();
    emit({ state: 'mute', muted: !!on });
  }

  function energy() {
    if (!speaking) return 0;
    var t = (Date.now() - (speakStartedAt || Date.now())) / 1000;
    var syl = 0.4 + 0.3 * Math.pow(Math.abs(Math.sin(t * 9.4)), 1.35);
    var wobble = 0.16 * Math.abs(Math.sin(t * 17.3 + 1.1));
    var breath = 0.08 * Math.abs(Math.sin(t * 2.2));
    var len = lastChunkText ? Math.min(0.22, lastChunkText.length / 360) : 0.08;
    return Math.max(0.14, Math.min(1, syl + wobble + breath + len));
  }

  function emit(ev) {
    ev.persona = ev.persona || storedPersona();
    ev.speaking = speaking;
    ev.runId = speechRunId;
    if (ev.state === 'start') {
      speakStartedAt = Date.now();
      lastChunkText = String(ev.text || '');
    } else if (ev.state === 'chunk') {
      lastChunkText = String(ev.text || lastChunkText || '');
    } else if (ev.state === 'end' || ev.state === 'stop') {
      lastChunkText = '';
    }
    for (var i = 0; i < listeners.length; i++) try { listeners[i](ev); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('hp-voice', { detail: ev })); } catch (e) {}
    var root = document.documentElement;
    if (root) root.classList.toggle('hp-speaking', speaking);
  }
  function on(cb) { if (typeof cb === 'function') listeners.push(cb); }

  function stripMarks(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var d = s.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) {
          var cp = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00);
          if (cp >= 0x1F300 && cp <= 0x1FAFF) { out += ' '; i++; continue; }
          out += s.charAt(i) + s.charAt(i + 1);
          i++;
          continue;
        }
      }
      if ((c >= 0x2600 && c <= 0x27BF) || c === 0xFE0F || c === 0x200D) { out += ' '; continue; }
      out += s.charAt(i);
    }
    return out;
  }

  function clean(t) {
    t = stripMarks(String(t || '')
      .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\w+/g, '')
      .replace(/^\s*[-*•]\s+/gm, '')
      .replace(/[#*_~|<>\[\]{}\\^`]+/g, ' ')
      .replace(/["“”«»]/g, '')
      .replace(/\s*[–—]\s*/g, ', ')
      .replace(/\.{2,}|…/g, '. ')
      .replace(/\s+·\s+/g, ', '));
    for (var i = 0; i < VIR.length; i++) t = t.replace(VIR[i][0], VIR[i][1]);
    return t.replace(/(\d)\.(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim();
  }

  function isSpace(ch) {
    return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';
  }

  function splitAfter(text, seps) {
    var out = [];
    var buf = '';
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      buf += ch;
      if (seps.indexOf(ch) >= 0) {
        while (i + 1 < s.length && isSpace(s.charAt(i + 1))) {
          i++;
          buf += s.charAt(i);
        }
        var piece = buf.replace(/^\s+|\s+$/g, '');
        if (piece) out.push(piece);
        buf = '';
      }
    }
    var tail = buf.replace(/^\s+|\s+$/g, '');
    if (tail) out.push(tail);
    return out;
  }

  function wrapLong(piece, max) {
    var out = [];
    var p = String(piece || '').trim();
    if (!p) return out;
    if (p.length <= max) { out.push(p); return out; }
    var bits = splitAfter(p, ',');
    if (!bits.length) bits = [p];
    var buf = '';
    for (var j = 0; j < bits.length; j++) {
      var n = buf ? buf + ' ' + bits[j] : bits[j];
      if (n.length > max && buf) { out.push(buf); buf = bits[j]; }
      else buf = n;
    }
    if (buf) {
      while (buf.length > max) {
        var cut = max;
        var slice = buf.slice(0, max);
        var sp = slice.lastIndexOf(' ');
        if (sp >= Math.floor(max * 0.55)) cut = sp;
        out.push(buf.slice(0, cut).trim());
        buf = buf.slice(cut).trim();
      }
      if (buf) out.push(buf);
    }
    return out;
  }

  function chunk(text) {
    var t = clean(text);
    if (!t) return [];
    var parts = splitAfter(t, '.!?;');
    if (!parts.length) parts = [t];
    var out = [];
    var buf = '';
    function flush() {
      if (!buf) return;
      var packed = wrapLong(buf, SEG_MAX);
      for (var k = 0; k < packed.length; k++) out.push(packed[k]);
      buf = '';
    }
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if (p.length > SEG_MAX) {
        flush();
        var longBits = wrapLong(p, SEG_MAX);
        for (var n = 0; n < longBits.length; n++) out.push(longBits[n]);
        continue;
      }
      var joined = buf ? buf + ' ' + p : p;
      if (!buf) { buf = p; continue; }
      if (joined.length <= SEG_MAX) buf = joined;
      else { flush(); buf = p; }
    }
    flush();
    return out;
  }

  function pauseFor() {
    return BREATH_MS;
  }

  function voices() { return []; }
  function pickVoice() {
    var info = voiceInfo(persona());
    return { name: info.label, lang: 'vi-VN', id: info.id };
  }

  function absUrl(src) {
    try { return new URL(String(src || ''), document.baseURI || location.href).href; } catch (e) { return src; }
  }
  function aliveToken(token) { return !halted && token === speechRunId; }

  function ensureAudioEl() {
    if (audio) return audio;
    audio = new Audio();
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    audio.playsInline = true;
    audio.preload = 'auto';
    try { audio.preservesPitch = true; } catch (e) {}
    try { audio.disableRemotePlayback = true; } catch (e2) {}
    try { audio.setAttribute('disableRemotePlayback', ''); } catch (e3) {}
    return audio;
  }

  function clearMediaSession() {
    try {
      if (!navigator.mediaSession) return;
      try { navigator.mediaSession.metadata = null; } catch (e) {}
      try { navigator.mediaSession.playbackState = 'none'; } catch (e2) {}
      var acts = ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack', 'seekto'];
      for (var i = 0; i < acts.length; i++) {
        try { navigator.mediaSession.setActionHandler(acts[i], null); } catch (e3) {}
      }
    } catch (e4) {}
  }

  function clearAudioEl() {
    try {
      var a = audio;
      if (!a) return;
      try { a.pause(); } catch (e) {}
      try { a.currentTime = 0; } catch (e2) {}
      try { a.onended = null; a.onerror = null; a.onplaying = null; } catch (e3) {}
      try { a.removeAttribute('src'); a.load(); } catch (e4) {}
      a._hpPriming = false;
    } catch (e5) {}
    clearMediaSession();
  }

  function jarvisHoldsMic() {
    try {
      if (window.HPGate && typeof HPGate.holdsMic === 'function' && HPGate.holdsMic()) return true;
    } catch (eG) {}
    try {
      var J = window.KV_VOICE_SESSION;
      if (!J) return false;
      if (typeof J.active === 'function' && J.active()) return true;
      if (typeof J.holdsMic === 'function') return !!J.holdsMic();
      return !!(J.active && J.active());
    } catch (e) { return false; }
  }

  function setMicSession() {
    try {
      if (!navigator.audioSession) return;
      try { navigator.audioSession.type = 'play-and-record'; } catch (e2) {
        try { navigator.audioSession.type = 'auto'; } catch (e3) {}
      }
    } catch (e) {}
  }

  function setPlaybackSession() {
    try {
      if (!navigator.audioSession) return;
      // iPhone: playback-only session làm SpeechRecognition câm dù mic cam vẫn sáng.
      // Khi quả cầu / gọi Pi đang giữ mic, giữ play-and-record cả lúc phát TTS.
      if (jarvisHoldsMic()) {
        setMicSession();
        return;
      }
      if (navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
    } catch (e) {}
  }

  function silentSrc(a) {
    var s = '';
    try { s = String((a && (a.getAttribute('src') || a.src)) || ''); } catch (e) {}
    return s === SILENT_WAV || s.indexOf(SILENT_WAV) >= 0;
  }

  function finishSilentPrime(a) {
    try {
      if (!a) {
        clearMediaSession();
        return;
      }
      if (speaking && !silentSrc(a)) {
        clearMediaSession();
        return;
      }
      try { a.pause(); } catch (e) {}
      try { a.currentTime = 0; } catch (e2) {}
      try { a.onended = null; a.onerror = null; a.onplaying = null; } catch (e3) {}
      try { a.removeAttribute('src'); a.load(); } catch (e4) {}
      a._hpPriming = false;
    } catch (e5) {}
    clearMediaSession();
  }

  function releaseListenAudio() {
    try {
      var a = audio;
      if (!a) {
        clearMediaSession();
        return;
      }
      // Đừng cắt play() im lặng đang chạy trong cử chỉ: iPhone cần promise đó để mở khóa phát sau này.
      if (a._hpPriming) {
        clearMediaSession();
        return;
      }
      if (silentSrc(a) || !speaking) clearAudioEl();
      a._hpUnlocked = true;
    } catch (e) {}
  }

  function liveOwnsAudio() {
    try {
      if (window.HPLive && HPLive.active && HPLive.active()) return true;
      if (window.HPLive && HPLive.enabled && HPLive.enabled() && !(HPLive.gaveUp && HPLive.gaveUp())) return true;
    } catch (e) {}
    return false;
  }

  function listenMic() {
    unlocked = true;
    setMicSession();
    try {
      if (!liveOwnsAudio()) {
        var ctx = ensureCtx(true);
        if (ctx && ctx.state !== 'running') {
          try { ctx.resume(); } catch (e2) {}
        }
      }
    } catch (e) {}
    releaseListenAudio();
    try {
      var a = ensureAudioEl();
      a._hpUnlocked = true;
    } catch (e) {}
    setMicSession();
  }

  function ensureCtx(skipPlaybackSession) {
    if (!skipPlaybackSession) setPlaybackSession();
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
    }
    return audioCtx;
  }

  function unlock() {
    unlocked = true;
    if (liveOwnsAudio()) {
      setMicSession();
      try { window.HPLive && HPLive.unlockAudio && HPLive.unlockAudio(); } catch (eL) {}
      return;
    }
    setPlaybackSession();
    try {
      var ctx = ensureCtx();
      if (ctx) {
        if (ctx.state !== 'running') {
          try { ctx.resume(); } catch (e) {}
        }
        try {
          var silent = ctx.createBuffer(1, 1, 22050);
          var prime = ctx.createBufferSource();
          prime.buffer = silent;
          prime.connect(ctx.destination);
          prime.start(0);
          ctxPrimed = true;
        } catch (e) {}
      }
    } catch (e) {}
    try {
      var a = ensureAudioEl();
      if (speaking) {
        a._hpUnlocked = true;
        clearMediaSession();
        return;
      }
      var gesture = true;
      try {
        if (navigator.userActivation) gesture = !!navigator.userActivation.isActive;
      } catch (eG) {}
      // Chỉ play() trong cử chỉ. Lần unlock sau khi đã tải TTS không được gọi play() lại ngoài cử chỉ.
      if (!gesture || a._hpPriming) {
        clearMediaSession();
        return;
      }
      // iPhone: play() im lặng ngay trong cử chỉ để lần phát TTS sau (sau khi tải qlda-tts) không bị NotAllowedError.
      a._hpPriming = true;
      a.src = SILENT_WAV;
      var p = a.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          a._hpUnlocked = true;
          if (!speaking) finishSilentPrime(a);
          else {
            a._hpPriming = false;
            clearMediaSession();
          }
        }, function () {
          a._hpPriming = false;
          if (!speaking) finishSilentPrime(a);
        });
      } else {
        a._hpUnlocked = true;
        finishSilentPrime(a);
      }
    } catch (e) {}
  }

  function clearPlayTimers() {
    for (var i = 0; i < playTimers.length; i++) try { clearTimeout(playTimers[i]); } catch (e) {}
    playTimers = [];
  }
  function later(fn, ms) {
    var id = setTimeout(fn, ms);
    playTimers.push(id);
    return id;
  }

  function abortFetches() {
    for (var i = 0; i < inflight.length; i++) try { inflight[i].abort(); } catch (e) {}
    inflight = [];
    prefetching = {};
    preparing = {};
  }

  function revokeBlobs() {
    for (var i = 0; i < blobUrls.length; i++) try { URL.revokeObjectURL(blobUrls[i]); } catch (e) {}
    blobUrls = [];
  }

  function killSynth() {
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
  }

  function stopBuffer() {
    if (!bufSrc) return;
    var src = bufSrc;
    bufSrc = null;
    try { src.onended = null; } catch (e) {}
    try { src.stop(); } catch (e) {}
    try { src.disconnect(); } catch (e) {}
  }

  function lruGet(key) {
    for (var i = 0; i < lru.length; i++) {
      if (lru[i].key === key) {
        var hit = lru.splice(i, 1)[0];
        lru.push(hit);
        return hit;
      }
    }
    return null;
  }
  function lruPut(rec) {
    if (!rec || !rec.key) return rec;
    for (var i = 0; i < lru.length; i++) if (lru[i].key === rec.key) { lru.splice(i, 1); break; }
    lru.push(rec);
    while (lru.length > LRU_MAX) lru.shift();
    return rec;
  }

  function cacheKey(text) {
    return persona() + '|' + ttsRate() + '|' + clean(text);
  }
  function cacheReq(text) {
    return new Request('https://qlda-hp.local/tts-cache/' + encodeURIComponent(cacheKey(text)));
  }

  async function cacheGet(text) {
    if (!window.caches) return null;
    try {
      var c = await caches.open(CACHE_NAME);
      var hit = await c.match(cacheReq(text));
      if (!hit) return null;
      var blob = await hit.blob();
      return blob && blob.size ? blob : null;
    } catch (e) { return null; }
  }

  async function cachePut(text, blob) {
    if (!window.caches || !blob) return;
    try {
      var c = await caches.open(CACHE_NAME);
      await c.put(cacheReq(text), new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } }));
      var keys = await c.keys();
      if (keys.length > CACHE_MAX) {
        for (var i = 0; i < keys.length - CACHE_MAX; i++) await c.delete(keys[i]);
      }
    } catch (e) {}
  }

  function fetchTts(text, token) {
    var norm = clean(text).slice(0, TTS_MAX);
    if (!norm) return Promise.resolve(null);
    var key = cacheKey(norm);
    if (prefetching[key]) return prefetching[key];
    var job = cacheGet(norm).then(function (hit) {
      if (hit) return hit;
      if (token && !aliveToken(token)) return null;
      var ac = new AbortController();
      inflight.push(ac);
      function once() {
        return fetch(TTS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: norm, voice: persona(), rate: ttsRate() }),
          signal: ac.signal
        }).then(function (r) {
          if (!r.ok) throw new Error('tts ' + r.status);
          var ct = String(r.headers.get('content-type') || '');
          if (ct && ct.indexOf('audio') < 0 && ct.indexOf('mpeg') < 0 && ct.indexOf('octet-stream') < 0) throw new Error('tts type');
          return r.blob();
        });
      }
      return once().catch(function (err) {
        if (err && (err.name === 'AbortError' || err.code === 20)) throw err;
        if (token && !aliveToken(token)) throw err;
        return once();
      }).then(function (blob) {
        if (!blob || !blob.size) throw new Error('tts empty');
        cachePut(norm, blob);
        return blob;
      }).catch(function (err) {
        if (err && (err.name === 'AbortError' || err.code === 20)) return null;
        try { console.warn('qlda-tts', err && err.message ? err.message : err); } catch (e) {}
        return null;
      }).then(function (blob) {
        var ix = inflight.indexOf(ac);
        if (ix >= 0) inflight.splice(ix, 1);
        return blob;
      });
    });
    prefetching[key] = job.then(function (blob) {
      if (prefetching[key] === job || prefetching[key]) delete prefetching[key];
      return blob;
    }, function () {
      delete prefetching[key];
      return null;
    });
    return prefetching[key];
  }

  async function decodeBlob(blob) {
    if (!blob) return null;
    var ctx = ensureCtx();
    if (!ctx) return null;
    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch (e) {}
    }
    if (ctx.state !== 'running') return null;
    try {
      var ab = await blob.arrayBuffer();
      return await decodeMp3(ctx, ab);
    } catch (e) { return null; }
  }

  function prepareSeg(text, token) {
    var norm = clean(text).slice(0, TTS_MAX);
    if (!norm) return Promise.resolve(null);
    var key = cacheKey(norm);
    var hit = lruGet(key);
    if (hit && (hit.buf || hit.blob)) return Promise.resolve(hit);
    if (preparing[key]) return preparing[key];
    var job = fetchTts(norm, token).then(function (blob) {
      if (!blob) return null;
      if (token && !aliveToken(token)) return { key: key, blob: blob, buf: null };
      return decodeBlob(blob).then(function (buf) {
        return lruPut({ key: key, blob: blob, buf: buf || null });
      });
    }).then(function (rec) {
      delete preparing[key];
      return rec;
    }, function () {
      delete preparing[key];
      return null;
    });
    preparing[key] = job;
    return job;
  }

  function prefetch(text, token) {
    var norm = clean(text);
    if (!norm || muted()) return;
    prepareSeg(norm, token);
  }

  function playHtml(src, token, onStart) {
    return new Promise(function (resolve) {
      if (!aliveToken(token)) return resolve('stop');
      setPlaybackSession();
      var a = ensureAudioEl();
      var done = false;
      var finish = function (st) {
        if (done) return;
        done = true;
        try { a.onended = null; a.onerror = null; a.onplaying = null; } catch (e) {}
        resolve(st);
      };
      playEnds.push(finish);
      try {
        try { a.pause(); } catch (e) {}
        a.src = /^blob:|^data:/.test(src) ? src : absUrl(src);
        try { a.load(); } catch (e) {}
        a.playbackRate = 1;
        a.muted = false;
        a.volume = volume();
        a.onended = function () {
          clearAudioEl();
          finish(aliveToken(token) ? 'ok' : 'stop');
        };
        a.onerror = function () {
          clearAudioEl();
          finish(aliveToken(token) ? 'fail' : 'stop');
        };
        a.onplaying = function () {
          clearMediaSession();
          if (onStart) try { onStart(); } catch (e) {}
        };
        var p = a.play();
        if (p && p.then) p.then(function () {
          a._hpUnlocked = true;
          if (onStart) try { onStart(); } catch (e) {}
        }, function () { finish(aliveToken(token) ? 'fail' : 'stop'); });
        else if (onStart) try { onStart(); } catch (e) {}
      } catch (e) { finish('fail'); }
    });
  }

  function decodeMp3(ctx, ab) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function ok(buf) { if (!settled) { settled = true; resolve(buf); } }
      function bad(err) { if (!settled) { settled = true; reject(err || new Error('decode')); } }
      try {
        var copy = ab.slice(0);
        var ret = ctx.decodeAudioData(copy, ok, bad);
        if (ret && typeof ret.then === 'function') ret.then(ok, bad);
      } catch (e) { bad(e); }
    });
  }

  function playDecoded(buffer, token, onStart) {
    return new Promise(function (resolve) {
      if (!aliveToken(token)) return resolve('stop');
      var ctx = audioCtx;
      if (!ctx) return resolve('fail');
      var done = false;
      var finish = function (st) {
        if (done) return;
        done = true;
        resolve(st);
      };
      playEnds.push(finish);
      try {
        stopBuffer();
        var src = ctx.createBufferSource();
        src.buffer = buffer;
        var gain = ensureGain(ctx);
        src.connect(gain || ctx.destination);
        bufSrc = src;
        src.onended = function () {
          if (bufSrc === src) bufSrc = null;
          finish(aliveToken(token) ? 'ok' : 'stop');
        };
        src.start(0);
        if (onStart) try { onStart(); } catch (e) {}
      } catch (e) { finish('fail'); }
    });
  }

  async function playWebAudio(ab, token, onStart) {
    var ctx = ensureCtx();
    if (ctx && ctx.state !== 'running') {
      try { await ctx.resume(); } catch (e) {}
    }
    if (ctx && ctx.state === 'running') {
      try {
        var decoded = await decodeMp3(ctx, ab);
        if (!aliveToken(token)) return 'stop';
        return await playDecoded(decoded, token, onStart);
      } catch (e) {}
    }
    return aliveToken(token) ? 'fail' : 'stop';
  }

  async function playArrayBuffer(ab, token, onStart) {
    if (!ab || !aliveToken(token)) return aliveToken(token) ? 'fail' : 'stop';
    var web = await playWebAudio(ab, token, onStart);
    if (web === 'ok' || web === 'stop') return web;
    if (!aliveToken(token)) return 'stop';
    var blob = new Blob([ab], { type: 'audio/mpeg' });
    var url = URL.createObjectURL(blob);
    blobUrls.push(url);
    var html = await playHtml(url, token, onStart);
    clearAudioEl();
    return html;
  }

  async function playBlob(blob, token, onStart) {
    if (!blob || !aliveToken(token)) return aliveToken(token) ? 'fail' : 'stop';
    try {
      var ab = await blob.arrayBuffer();
      return playArrayBuffer(ab, token, onStart);
    } catch (e) {
      var url = URL.createObjectURL(blob);
      blobUrls.push(url);
      var html = await playHtml(url, token, onStart);
      clearAudioEl();
      return html;
    }
  }

  async function playPrepared(rec, token, onStart) {
    if (!rec || !aliveToken(token)) return aliveToken(token) ? 'fail' : 'stop';
    unlock();
    if (rec.buf) {
      var ctx2 = ensureCtx();
      if (ctx2 && ctx2.state !== 'running') {
        try { await ctx2.resume(); } catch (e) {}
      }
      if (ctx2 && ctx2.state === 'running') {
        var web2 = await playDecoded(rec.buf, token, onStart);
        if (web2 === 'ok' || web2 === 'stop') return web2;
      }
    }
    if (rec.blob) return playBlob(rec.blob, token, onStart);
    return aliveToken(token) ? 'fail' : 'stop';
  }

  async function playUrl(src, token, onStart) {
    if (!src || !aliveToken(token)) return aliveToken(token) ? 'fail' : 'stop';
    try {
      var ac = new AbortController();
      inflight.push(ac);
      var r = await fetch(absUrl(src), { signal: ac.signal });
      var ix = inflight.indexOf(ac);
      if (ix >= 0) inflight.splice(ix, 1);
      if (r && r.ok) {
        var ab = await r.arrayBuffer();
        if (ab && ab.byteLength) return playArrayBuffer(ab, token, onStart);
      }
    } catch (e) {
      if (e && (e.name === 'AbortError' || e.code === 20)) return aliveToken(token) ? 'fail' : 'stop';
    }
    var html = await playHtml(src, token, onStart);
    clearAudioEl();
    return html;
  }

  async function playSeq(urls, token, onStart) {
    if (!urls || !urls.length) return 'fail';
    if (!aliveToken(token)) return 'stop';
    unlock();
    for (var k = 0; k < urls.length; k++) {
      if (!aliveToken(token)) return 'stop';
      var played = await playUrl(urls[k], token, k === 0 ? onStart : null);
      if (played !== 'ok') return played;
      if (k < urls.length - 1) {
        var d = await delay(80, token);
        if (!d) return 'stop';
      }
    }
    return aliveToken(token) ? 'ok' : 'stop';
  }

  function knownClip(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var g = clipPersona();
    if (!g) return '';
    var who = 'ban';
    try {
      var x = '';
      try {
        var H = window.__HP;
        if (H && typeof H.myAddr === 'function') x = (H.myAddr() || {}).xung || '';
        else if (H && typeof H.getMemberAddressing === 'function') x = (H.getMemberAddressing(H.myPid && H.myPid()) || {}).xung || '';
      } catch (e2) {}
      if (!x) {
        try {
          var uid = (window.__HP && window.__HP.S && window.__HP.S.me) || '';
          if (uid) x = localStorage.getItem('hp-kvxung-' + uid) || '';
        } catch (e3) {}
      }
      if (x === 'anh' || x === 'chị' || x === 'chi') who = x === 'anh' ? 'anh' : 'chi';
      else if (x === 'bạn' || x === 'ban' || x === 'em') who = 'ban';
    } catch (e) {}
    var greets = {
      anh: [
        'Anh ơi, anh có việc gì cần em hông nè?',
        'Em đây nè anh! Hôm nay anh muốn em làm gì nào?',
        'Hihi, anh gọi em hả? Em sẵn sàng rồi đó!',
        'Chào anh nha! Em nhớ anh ghê, có chuyện gì kể em nghe với.'
      ],
      chi: [
        'Chị ơi, chị có việc gì cần em hông nè?',
        'Em đây nè chị! Hôm nay chị muốn em làm gì nào?',
        'Hihi, chị gọi em hả? Em sẵn sàng rồi đó!',
        'Chào chị nha! Em nhớ chị ghê, có chuyện gì kể em nghe với.'
      ],
      ban: [
        'Bạn ơi, bạn có việc gì cần em hông nè?',
        'Em đây nè bạn! Hôm nay bạn muốn em làm gì nào?',
        'Hihi, bạn gọi em hả? Em sẵn sàng rồi đó!',
        'Chào bạn nha! Em nhớ bạn ghê, có chuyện gì kể em nghe với.'
      ]
    };
    var list = greets[who] || greets.ban;
    for (var i = 0; i < list.length; i++) if (t === list[i]) return 'voice/' + g + '-kv-' + who + '-' + i + '.mp3';
    if (t === 'Anh muốn cả vườn bàn chuyện gì ạ? Chọn một chủ đề hoặc nói chủ đề của anh.') return 'voice/' + g + '-vuon-hoi.mp3';
    return '';
  }

  function delay(ms, token) {
    return new Promise(function (r) { later(function () { r(aliveToken(token)); }, ms); });
  }

  function stillGoing(token, alive) {
    return aliveToken(token) && (!alive || alive());
  }

  function nextPrefetchText(parts, i, upcoming) {
    if (parts && parts[i + 1]) return parts[i + 1];
    if (upcoming && upcoming[0]) return upcoming[0];
    return '';
  }

  async function speakNeural(text, token, alive, upcoming) {
    var parts = chunk(text);
    if (!parts.length) return stillGoing(token, alive) ? 'ok' : 'stop';
    unlock();
    var ready = prepareSeg(parts[0], token);
    for (var i = 0; i < parts.length && stillGoing(token, alive); i++) {
      if (muted()) return 'stop';
      emit({ state: 'chunk', text: parts[i], index: i, total: parts.length });
      var rec = await ready;
      if (!stillGoing(token, alive) || muted()) return 'stop';
      var nxt = nextPrefetchText(parts, i, upcoming);
      ready = nxt ? prepareSeg(nxt, token) : Promise.resolve(null);
      if (!rec || !rec.blob) {
        try { console.warn('qlda-tts chunk failed', parts[i]); } catch (e) {}
        emit({ state: 'fail', text: parts[i] });
        continue;
      }
      var st = await playPrepared(rec, token);
      if (st === 'stop' || !stillGoing(token, alive)) return 'stop';
      if (st === 'fail') {
        try { console.warn('neural playback failed', parts[i]); } catch (e) {}
        emit({ state: 'fail', text: parts[i] });
      }
      if (i < parts.length - 1) await delay(pauseFor(parts[i]), token);
    }
    return stillGoing(token, alive) ? 'ok' : 'stop';
  }

  async function speakClipOrText(clip, text, token, alive, upcoming) {
    if (!stillGoing(token, alive)) return 'stop';
    if (clip) {
      var started = false;
      var st = await playSeq([clip], token, function () {
        if (started) return;
        started = true;
        var bits = text ? chunk(text) : [];
        var nxt = (bits && bits[0]) || (upcoming && upcoming[0]) || '';
        if (nxt) prefetch(nxt, token);
      });
      if (st === 'stop' || !stillGoing(token, alive)) return 'stop';
      if (st === 'ok') return 'ok';
    }
    if (!text) return 'fail';
    return speakNeural(text, token, alive, upcoming);
  }

  function lineText(item) {
    return typeof item === 'string' ? item : (item && (item.t || item.text)) || '';
  }

  function upcomingTexts(lines, from) {
    var out = [];
    for (var i = from; i < lines.length && out.length < 2; i++) {
      var item = lines[i];
      var t = lineText(item);
      if (item && item.tail) t = (t ? t + ' ' : '') + item.tail;
      if (item && item.parts) {
        for (var p = 0; p < item.parts.length && out.length < 2; p++) {
          if (item.parts[p] && item.parts[p].text) out.push(item.parts[p].text);
        }
      } else if (t) out.push(t);
    }
    return out;
  }

  async function speak(text, opt) {
    opt = opt || {};
    if (muted() && !opt.force) return;
    unlock();
    stop();
    halted = false;
    var token = ++speechRunId;
    speaking = true;
    emit({ state: 'start', text: String(text || '') });
    try {
      var gateOn = false;
      try { gateOn = !!(window.HPGate && HPGate.visible && HPGate.visible()); } catch (eG) {}
      if (gateOn) beginPiSpeak();
      var clip = opt.clip || knownClip(text);
      if (gateOn) clip = '';
      if (clip) {
        emit({ state: 'chunk', text: String(text || ''), clip: clip });
        await speakClipOrText(clip, text, token);
      } else {
        await speakNeural(text, token);
      }
    } finally {
      if (token === speechRunId) {
        speaking = false;
        if (jarvisHoldsMic()) setMicSession();
        else setPlaybackSession();
        emit({ state: 'end' });
      }
    }
  }

  async function speakLines(lines, onIdx, alive) {
    unlock();
    stop();
    halted = false;
    var token = ++speechRunId;
    speaking = true;
    emit({ state: 'start' });
    try {
      for (var i = 0; i < lines.length && stillGoing(token, alive); i++) {
        if (onIdx) try { onIdx(i); } catch (e) {}
        var item = lines[i];
        var text = lineText(item);
        var clip = item && item.clip;
        var clips = item && item.clips;
        var next = upcomingTexts(lines, i + 1);
        emit({ state: 'chunk', text: text, index: i, total: lines.length });
        if (muted()) { await delay(Math.min(2200, 700 + text.length * 18), token); continue; }
        if (item && item.parts && item.parts.length) {
          for (var pi = 0; pi < item.parts.length && stillGoing(token, alive); pi++) {
            var part = item.parts[pi] || {};
            var more = [];
            for (var pj = pi + 1; pj < item.parts.length && more.length < 2; pj++) {
              if (item.parts[pj] && item.parts[pj].text) more.push(item.parts[pj].text);
            }
            if (!more.length) more = next;
            if (part.clip) {
              var partSt = await speakClipOrText(part.clip, part.text, token, alive, more);
              if (partSt === 'stop') return;
            } else if (part.text) {
              var nst = await speakNeural(part.text, token, alive, more);
              if (nst === 'stop') return;
            }
            if (pi < item.parts.length - 1) await delay(70, token);
          }
        } else if ((clips && clips.length) || clip) {
          var clipStarted = false;
          var played = await playSeq(clips && clips.length ? clips : [clip], token, function () {
            if (clipStarted) return;
            clipStarted = true;
            var nxt = item.tail || next[0] || '';
            if (nxt) prefetch(nxt, token);
          });
          if (played === 'stop' || !stillGoing(token, alive)) return;
          if (played !== 'ok') {
            var fst = await speakNeural(text, token, alive, next);
            if (fst === 'stop') return;
          } else {
            if (item.tail) {
              var tst = await speakNeural(item.tail, token, alive, next);
              if (tst === 'stop') return;
            }
            if (item.clipsAfter && item.clipsAfter.length) {
              var after = await playSeq(item.clipsAfter, token);
              if (after === 'stop' || !stillGoing(token, alive)) return;
            }
          }
        } else {
          var known = knownClip(text);
          if (known) {
            var kst = await speakClipOrText(known, text, token, alive, next);
            if (kst === 'stop') return;
          } else {
            var pst = await speakNeural(text, token, alive, next);
            if (pst === 'stop') return;
          }
        }
        if (i < lines.length - 1) await delay(280, token);
      }
    } finally {
      if (token === speechRunId) {
        speaking = false;
        if (jarvisHoldsMic()) setMicSession();
        else setPlaybackSession();
        emit({ state: 'end' });
      }
    }
  }

  var qItems = [];
  var qOpen = false;
  var qPumping = false;
  var qWait = null;

  function queued() {
    return !!(qOpen || qPumping || qItems.length);
  }

  function notifyQueue() {
    if (!qWait) return;
    var fn = qWait;
    qWait = null;
    try { fn(); } catch (e) {}
  }

  function waitQueue(token) {
    return new Promise(function (resolve) {
      if (!aliveToken(token) || qItems.length || !qOpen) return resolve();
      qWait = resolve;
    });
  }

  async function pumpQueue(token) {
    if (qPumping) return;
    qPumping = true;
    try {
      while (aliveToken(token) && !muted()) {
        if (!qItems.length) {
          if (!qOpen) break;
          await waitQueue(token);
          continue;
        }
        var text = qItems.shift();
        if (!text) continue;
        var nxt = qItems[0] || '';
        emit({ state: 'chunk', text: text });
        if (nxt) prefetch(nxt, token);
        var st = await speakNeural(text, token, null, nxt ? [nxt] : []);
        if (st === 'stop' || !aliveToken(token) || muted()) return;
        if (qItems.length || qOpen) await delay(BREATH_MS, token);
      }
    } finally {
      qPumping = false;
      if (token === speechRunId) {
        if ((qOpen || qItems.length) && !muted() && !halted) {
          pumpQueue(token);
        } else if (!qOpen && !qItems.length) {
          speaking = false;
          if (jarvisHoldsMic()) setMicSession();
          else setPlaybackSession();
          emit({ state: 'end' });
        }
      }
    }
  }

  function speakQueueBegin() {
    if (muted()) return 0;
    unlock();
    stop();
    halted = false;
    qItems = [];
    qOpen = true;
    qPumping = false;
    var token = ++speechRunId;
    speaking = true;
    emit({ state: 'start' });
    pumpQueue(token);
    return token;
  }

  function speakQueuePush(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t || muted() || halted) return;
    if (!qOpen) speakQueueBegin();
    if (!qOpen || muted() || halted) return;
    qItems.push(t);
    prefetch(t, speechRunId);
    notifyQueue();
    if (!qPumping) pumpQueue(speechRunId);
  }

  function speakQueueEnd() {
    qOpen = false;
    notifyQueue();
    if (!qPumping && !qItems.length && speaking) {
      speaking = false;
      if (jarvisHoldsMic()) setMicSession();
      else setPlaybackSession();
      emit({ state: 'end' });
    } else if (!qPumping) {
      pumpQueue(speechRunId);
    }
  }

  function stop() {
    halted = true;
    speechRunId++;
    speaking = false;
    qOpen = false;
    qItems = [];
    notifyQueue();
    abortFetches();
    clearPlayTimers();
    killSynth();
    stopBuffer();
    clearAudioEl();
    var ends = playEnds.splice(0, playEnds.length);
    for (var ei = 0; ei < ends.length; ei++) try { ends[ei]('stop'); } catch (e) {}
    revokeBlobs();
    if (jarvisHoldsMic()) {
      releaseListenAudio();
      setMicSession();
    }
    clearMediaSession();
    emit({ state: 'stop' });
  }

  function haltForBackground() {
    var liveOn = false;
    try { liveOn = !!(window.HPLive && HPLive.active && HPLive.active()); } catch (eL) {}
    if (liveOn) {
      try { HPLive.flushPlayback && HPLive.flushPlayback(); } catch (eF) {}
      return;
    }
    try { stop(); } catch (e) {}
    clearAudioEl();
    clearMediaSession();
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e2) {}
    try {
      if (window.KV_VOICE_SESSION && typeof window.KV_VOICE_SESSION.pauseForBackground === 'function') {
        window.KV_VOICE_SESSION.pauseForBackground();
      }
    } catch (e3) {}
  }

  function clipIf(name) { return 'voice/' + name; }

  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () { unlock(); }, true);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      try { if (window.HPLive && HPLive.pauseForBackground) HPLive.pauseForBackground(); } catch (eP) {}
      haltForBackground();
    } else {
      clearMediaSession();
      try { if (window.HPLive && HPLive.active && HPLive.active()) HPLive.resumeFromBackground(); } catch (eR) {}
    }
  });
  window.addEventListener('pagehide', haltForBackground);
  clearMediaSession();

  window.HPVoice = {
    VOICES: VOICES,
    VOICE_IDS: VOICE_IDS,
    persona: persona,
    setPersona: setPersona,
    piStyle: piStyle,
    setPiStyle: setPiStyle,
    piSoft: piSoft,
    setPiSoft: setPiSoft,
    piSlow: piSlow,
    setPiSlow: setPiSlow,
    piParams: piParams,
    beginPiSpeak: beginPiSpeak,
    endPiSpeak: endPiSpeak,
    volume: volume,
    clipPersona: clipPersona,
    voiceInfo: voiceInfo,
    rate: rate,
    setRate: setRate,
    muted: muted,
    setMuted: setMuted,
    clean: clean,
    chunk: chunk,
    voices: voices,
    pickVoice: pickVoice,
    speak: speak,
    speakLines: speakLines,
    speakQueueBegin: speakQueueBegin,
    speakQueuePush: speakQueuePush,
    speakQueueEnd: speakQueueEnd,
    queued: queued,
    stop: stop,
    unlock: unlock,
    listenMic: listenMic,
    clearMediaSession: clearMediaSession,
    clipIf: clipIf,
    speaking: function () { return speaking; },
    isSpeaking: function () { return speaking; },
    energy: energy,
    halted: function () { return halted; },
    runId: function () { return speechRunId; },
    audio: function () { return audio; },
    audioCtx: function () { return audioCtx; },
    cacheSize: function () { return lru.length; },
    ttsUrl: TTS_URL,
    isIOS: function () { return isIOS; },
    on: on,
    label: function () { var v = voiceInfo(persona()); return v.icon + ' ' + v.label; }
  };
})();
