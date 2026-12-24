/* QLDA Hợp Phát – giọng MC tiếng Việt
   Câu cố định: MP3 neural đã thu sẵn (Hoài My / Nam Minh).
   Mọi câu động: Edge Function qlda-tts (cùng hai giọng neural).
   Không dùng speechSynthesis. Mất mạng hoặc TTS lỗi thì im lặng, không đọc giọng máy. */
(function () {
  'use strict';

  var PERSONA_KEY = 'hp-mcgioi';
  var RATE_KEY = 'hp-vrate';
  var MUTE_KEY = 'hp-vmute';
  var TTS_URL = 'https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts';
  var CACHE_NAME = 'qlda-tts-cache-v1';
  var CACHE_MAX = 150;
  var listeners = [];
  var speaking = false;
  var speechRunId = 0;
  var halted = false;
  var audio = null;
  var unlocked = false;
  var playEnds = [];
  var playTimers = [];
  var inflight = [];
  var prefetching = {};
  var blobUrls = [];
  var SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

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
    [new RegExp(NUMW + '\\s?(VNĐ|VND|đồng|đ)(?![\\p{L}])', 'gu'), '$1 đồng'],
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

  function persona() {
    var g = lsGet(PERSONA_KEY, '');
    if (g === 'nam' || g === 'nu') return g;
    var old = lsGet('hp-kvgiong', 'auto');
    if (old === 'nam') return 'nam';
    return 'nu';
  }
  function setPersona(g) {
    g = g === 'nam' ? 'nam' : 'nu';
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
    var r = rate();
    if (r <= 0.9) return 'cham';
    if (r >= 1.05) return 'nhanh';
    return 'vua';
  }
  function muted() { return lsGet(MUTE_KEY, '0') === '1'; }
  function setMuted(on) {
    lsSet(MUTE_KEY, on ? '1' : '0');
    if (on) stop();
    emit({ state: 'mute', muted: !!on });
  }

  function emit(ev) {
    ev.persona = ev.persona || persona();
    ev.speaking = speaking;
    ev.runId = speechRunId;
    for (var i = 0; i < listeners.length; i++) try { listeners[i](ev); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('hp-voice', { detail: ev })); } catch (e) {}
    var root = document.documentElement;
    if (root) root.classList.toggle('hp-speaking', speaking);
  }
  function on(cb) { if (typeof cb === 'function') listeners.push(cb); }

  function clean(t) {
    t = String(t || '')
      .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\w+/g, '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
      .replace(/^\s*[-*•]\s+/gm, '')
      .replace(/[#*_~|<>\[\]{}\\^`]+/g, ' ')
      .replace(/["“”«»]/g, '')
      .replace(/\s*[–—]\s*/g, ', ')
      .replace(/\.{2,}|…/g, '. ')
      .replace(/\s+·\s+/g, ', ');
    for (var i = 0; i < VIR.length; i++) t = t.replace(VIR[i][0], VIR[i][1]);
    return t.replace(/(\d)\.(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim();
  }

  function chunk(text) {
    var t = clean(text);
    if (!t) return [];
    var parts = t.split(/(?<=[\.\!\?;:])\s+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if (p.length <= 180) { out.push(p); continue; }
      var bits = p.split(/(?<=,)\s+/);
      var buf = '';
      for (var j = 0; j < bits.length; j++) {
        var n = buf ? buf + ' ' + bits[j] : bits[j];
        if (n.length > 180 && buf) { out.push(buf); buf = bits[j]; }
        else buf = n;
      }
      if (buf) {
        while (buf.length > 180) {
          out.push(buf.slice(0, 180));
          buf = buf.slice(180).trim();
        }
        if (buf) out.push(buf);
      }
    }
    return out;
  }

  function pauseFor(piece) {
    if (/[\.\!\?]$/.test(piece)) return 220;
    if (/[,;:]$/.test(piece)) return 140;
    return 90;
  }

  function voices() { return []; }
  function pickVoice() {
    return { name: persona() === 'nam' ? 'NamMinh' : 'HoaiMy', lang: 'vi-VN' };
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
    return audio;
  }

  function unlock() {
    unlocked = true;
    try {
      var a = ensureAudioEl();
      if (!a._hpUnlocked) {
        a.src = SILENT_WAV;
        var p = a.play();
        if (p && p.then) p.then(function () { try { a.pause(); a.currentTime = 0; } catch (e) {} a._hpUnlocked = true; }, function () {});
        else a._hpUnlocked = true;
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
  }

  function revokeBlobs() {
    for (var i = 0; i < blobUrls.length; i++) try { URL.revokeObjectURL(blobUrls[i]); } catch (e) {}
    blobUrls = [];
  }

  function killSynth() {
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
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
    var norm = clean(text).slice(0, 600);
    if (!norm) return Promise.resolve(null);
    return cacheGet(norm).then(function (hit) {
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
        return null;
      }).then(function (blob) {
        var ix = inflight.indexOf(ac);
        if (ix >= 0) inflight.splice(ix, 1);
        return blob;
      });
    });
  }

  function prefetch(text, token) {
    var norm = clean(text);
    if (!norm || muted()) return;
    var key = cacheKey(norm);
    if (prefetching[key]) return;
    prefetching[key] = fetchTts(norm, token).then(function () { delete prefetching[key]; }, function () { delete prefetching[key]; });
  }

  function playHtml(src, token) {
    return new Promise(function (resolve) {
      if (!aliveToken(token)) return resolve('stop');
      var a = ensureAudioEl();
      var done = false;
      var finish = function (st) {
        if (done) return;
        done = true;
        try { a.onended = null; a.onerror = null; } catch (e) {}
        resolve(st);
      };
      playEnds.push(finish);
      try {
        try { a.pause(); } catch (e) {}
        a.src = /^blob:|^data:/.test(src) ? src : absUrl(src);
        try { a.load(); } catch (e) {}
        a.playbackRate = 1;
        a.onended = function () { finish(aliveToken(token) ? 'ok' : 'stop'); };
        a.onerror = function () { finish(aliveToken(token) ? 'fail' : 'stop'); };
        var p = a.play();
        if (p && p.then) p.then(function () { a._hpUnlocked = true; }, function () { finish(aliveToken(token) ? 'fail' : 'stop'); });
      } catch (e) { finish('fail'); }
    });
  }

  async function playBlob(blob, token) {
    if (!blob || !aliveToken(token)) return aliveToken(token) ? 'fail' : 'stop';
    var url = URL.createObjectURL(blob);
    blobUrls.push(url);
    return playHtml(url, token);
  }

  async function playSeq(urls, token) {
    if (!urls || !urls.length) return 'fail';
    if (!aliveToken(token)) return 'stop';
    unlock();
    for (var k = 0; k < urls.length; k++) {
      if (!aliveToken(token)) return 'stop';
      var played = await playHtml(urls[k], token);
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
    var g = persona();
    var who = 'ban';
    try {
      var x = localStorage.getItem('hp-kvxung') || '';
      if (x === 'anh' || x === 'chị' || x === 'chi') who = x === 'anh' ? 'anh' : 'chi';
      else if (x === 'bạn' || x === 'ban') who = 'ban';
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

  async function speakNeural(text, token, alive, upcoming) {
    var parts = chunk(text);
    if (!parts.length) return stillGoing(token, alive) ? 'ok' : 'stop';
    for (var i = 0; i < parts.length && stillGoing(token, alive); i++) {
      if (muted()) return 'stop';
      emit({ state: 'chunk', text: parts[i], index: i, total: parts.length });
      prefetch(parts[i + 1], token);
      prefetch(parts[i + 2], token);
      if (upcoming && upcoming.length) {
        prefetch(upcoming[0], token);
        if (upcoming[1]) prefetch(upcoming[1], token);
      }
      var blob = await fetchTts(parts[i], token);
      if (!stillGoing(token, alive) || muted()) return 'stop';
      if (!blob) {
        emit({ state: 'fail', text: parts[i] });
        continue;
      }
      var st = await playBlob(blob, token);
      if (st === 'stop' || !stillGoing(token, alive)) return 'stop';
      if (i < parts.length - 1) await delay(pauseFor(parts[i]), token);
    }
    return stillGoing(token, alive) ? 'ok' : 'stop';
  }

  async function speakClipOrText(clip, text, token, alive, upcoming) {
    if (!stillGoing(token, alive)) return 'stop';
    if (clip) {
      if (text) {
        var bits = chunk(text);
        prefetch(bits[0], token);
        prefetch(bits[1], token);
      }
      if (upcoming && upcoming[0]) prefetch(upcoming[0], token);
      var st = await playSeq([clip], token);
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
    stop();
    halted = false;
    var token = ++speechRunId;
    speaking = true;
    emit({ state: 'start', text: String(text || '') });
    try {
      var clip = opt.clip || knownClip(text);
      if (clip) {
        emit({ state: 'chunk', text: String(text || ''), clip: clip });
        await speakClipOrText(clip, text, token);
      } else {
        await speakNeural(text, token);
      }
    } finally {
      if (token === speechRunId) {
        speaking = false;
        emit({ state: 'end' });
      }
    }
  }

  async function speakLines(lines, onIdx, alive) {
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
          if (item.tail) prefetch(item.tail, token);
          if (next[0]) prefetch(next[0], token);
          var played = await playSeq(clips && clips.length ? clips : [clip], token);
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
        emit({ state: 'end' });
      }
    }
  }

  function stop() {
    halted = true;
    speechRunId++;
    speaking = false;
    abortFetches();
    clearPlayTimers();
    killSynth();
    try {
      if (audio) {
        audio.pause();
        try { audio.currentTime = 0; } catch (e) {}
        try { audio.onended = null; audio.onerror = null; } catch (e) {}
        try { audio.removeAttribute('src'); audio.load(); } catch (e) {}
      }
    } catch (e) {}
    var ends = playEnds.splice(0, playEnds.length);
    for (var ei = 0; ei < ends.length; ei++) try { ends[ei]('stop'); } catch (e) {}
    revokeBlobs();
    emit({ state: 'stop' });
  }

  function clipIf(name) { return 'voice/' + name; }

  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () { unlock(); }, true);
  });

  window.HPVoice = {
    persona: persona,
    setPersona: setPersona,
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
    stop: stop,
    unlock: unlock,
    clipIf: clipIf,
    speaking: function () { return speaking; },
    halted: function () { return halted; },
    runId: function () { return speechRunId; },
    audio: function () { return audio; },
    ttsUrl: TTS_URL,
    on: on,
    label: function () { return persona() === 'nam' ? 'Nam — trầm ấm, nam tính' : 'Nữ — mềm mại, điệu'; }
  };
})();
