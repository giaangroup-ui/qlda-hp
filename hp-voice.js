/* QLDA Hợp Phát – giọng MC tiếng Việt
   Ưu tiên: MP3 neural đã thu sẵn (HoaiMy / NamMinh) cho câu cố định,
   rồi giọng neural/nâng cao có trên máy, cuối cùng speechSynthesis đã chuẩn hóa.
   Không gọi API có khóa, không gửi dữ liệu việc làm ra máy chủ ngoài. */
(function () {
  'use strict';

  var PERSONA_KEY = 'hp-mcgioi';
  var RATE_KEY = 'hp-vrate';
  var MUTE_KEY = 'hp-vmute';
  var listeners = [];
  var speaking = false;
  var stopFlag = 0;
  var audio = null;
  var keepTimer = 0;
  var unlocked = false;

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
  function muted() { return lsGet(MUTE_KEY, '0') === '1'; }
  function setMuted(on) { lsSet(MUTE_KEY, on ? '1' : '0'); if (on) stop(); emit({ state: 'mute', muted: !!on }); }

  function emit(ev) {
    ev.persona = ev.persona || persona();
    ev.speaking = speaking;
    for (var i = 0; i < listeners.length; i++) try { listeners[i](ev); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('hp-voice', { detail: ev })); } catch (e) {}
    var root = document.documentElement;
    if (root) root.classList.toggle('hp-speaking', speaking);
  }
  function on(cb) { if (typeof cb === 'function') listeners.push(cb); }

  function clean(t) {
    t = String(t || '')
      .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\w+/g, '')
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
      if (p.length <= 150) { out.push(p); continue; }
      var bits = p.split(/(?<=,)\s+/);
      var buf = '';
      for (var j = 0; j < bits.length; j++) {
        var n = buf ? buf + ' ' + bits[j] : bits[j];
        if (n.length > 140 && buf) { out.push(buf); buf = bits[j]; }
        else buf = n;
      }
      if (buf) out.push(buf);
    }
    return out;
  }

  function pauseFor(piece) {
    if (/[\.\!\?]$/.test(piece)) return 280;
    if (/[,;:]$/.test(piece)) return 160;
    return 120;
  }

  function voices() {
    try { return (speechSynthesis.getVoices() || []).filter(function (v) { return /^vi/i.test(v.lang || ''); }); }
    catch (e) { return []; }
  }

  function isMaleName(n) { return /namminh|nam minh|\bnam\b|male|minh(?! thu)|duc|khang|quang|tuan/i.test(n || ''); }
  function isFemaleName(n) { return /hoaimy|hoai my|linh|ban mai|female|\bnu\b|nữ|mai|phuong|huyen|thu/i.test(n || ''); }

  function scoreVoice(v, wantMale) {
    var n = String(v.name || ''), lang = String(v.lang || ''), s = 0;
    if (/^vi-vn/i.test(lang)) s += 40; else if (/^vi/i.test(lang)) s += 28;
    if (/Natural|Neural|Online|Premium|Enhanced|Nâng cao|nang cao/i.test(n)) s += 36;
    if (/HoaiMy|NamMinh/i.test(n)) s += 40;
    if (/Linh/i.test(n)) s += 18;
    if (/Google/i.test(n)) s += 16;
    if (/compact|eloquence|robot/i.test(n)) s -= 30;
    if (v.localService === false) s += 8;
    if (wantMale) { if (isMaleName(n)) s += 34; if (isFemaleName(n) && !isMaleName(n)) s -= 18; }
    else { if (isFemaleName(n) || !isMaleName(n)) s += 22; if (isMaleName(n)) s -= 16; }
    return s;
  }

  function pickVoice(wantMale) {
    var V = voices();
    if (!V.length) return null;
    var named = lsGet('hp-kvvn', '');
    if (named) {
      var hit = V.find(function (v) { return v.name === named; });
      if (hit) return hit;
    }
    return V.slice().sort(function (a, b) { return scoreVoice(b, wantMale) - scoreVoice(a, wantMale); })[0];
  }

  function prosody(voice) {
    var male = persona() === 'nam';
    var vMale = voice ? isMaleName(voice.name) : false;
    var neural = voice && /Natural|Neural|Online|HoaiMy|NamMinh|Premium|Enhanced|Nâng cao/i.test(voice.name || '');
    var r = rate() * (male ? 0.92 : 0.95);
    var p = 1;
    if (male) p = vMale ? (neural ? 0.96 : 0.9) : 0.78;
    else p = vMale ? 1.08 : (neural ? 1.02 : 1.04);
    return { rate: Math.min(1.2, Math.max(0.7, r)), pitch: Math.min(1.2, Math.max(0.7, p)) };
  }

  function waitVoices() {
    return new Promise(function (resolve) {
      var V = voices();
      if (V.length) return resolve(V);
      var done = false;
      var finish = function () { if (!done) { done = true; resolve(voices()); } };
      try { speechSynthesis.addEventListener('voiceschanged', finish, { once: true }); } catch (e) {}
      setTimeout(finish, 700);
    });
  }

  var actx = null;
  var sources = [];
  var bufCache = {};

  function audioCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!actx || actx.state === 'closed') actx = new AC();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function unlock() {
    if (unlocked) { try { audioCtx(); } catch (e) {} return; }
    unlocked = true;
    try { audioCtx(); } catch (e) {}
    try {
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        var u = new SpeechSynthesisUtterance(' ');
        u.volume = 0; speechSynthesis.speak(u);
      }
    } catch (e) {}
  }

  function startKeep() {
    stopKeep();
    keepTimer = setInterval(function () {
      try {
        if (speechSynthesis.speaking && !speechSynthesis.paused) {
          speechSynthesis.pause();
          speechSynthesis.resume();
        }
      } catch (e) {}
    }, 9000);
  }
  function stopKeep() { if (keepTimer) { clearInterval(keepTimer); keepTimer = 0; } }

  function playHtml(src) {
    return new Promise(function (resolve) {
      try {
        audio = audio || new Audio();
        audio.pause();
        audio.src = src;
        audio.playbackRate = rate();
        audio.onended = function () { resolve(true); };
        audio.onerror = function () { resolve(false); };
        var p = audio.play();
        if (p && p.catch) p.catch(function () { resolve(false); });
      } catch (e) { resolve(false); }
    });
  }

  function loadBuf(src) {
    if (bufCache[src]) return bufCache[src];
    bufCache[src] = fetch(src).then(function (r) {
      if (!r.ok) throw new Error('missing ' + src);
      return r.arrayBuffer();
    }).then(function (ab) {
      var c = audioCtx();
      if (!c) throw new Error('no audio context');
      return c.decodeAudioData(ab.slice(0));
    }).catch(function (err) {
      delete bufCache[src];
      throw err;
    });
    return bufCache[src];
  }

  function playBuffer(buf, token, gapAfter) {
    return new Promise(function (resolve) {
      var c = audioCtx();
      if (!c || token !== stopFlag) return resolve(false);
      var src = c.createBufferSource();
      var gain = c.createGain();
      var speed = rate();
      src.buffer = buf;
      src.playbackRate.value = speed;
      src.connect(gain);
      gain.connect(c.destination);
      var now = c.currentTime;
      var dur = buf.duration / speed;
      var fade = Math.min(0.02, dur / 5);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(1, now + fade);
      if (dur > fade * 2) {
        gain.gain.setValueAtTime(1, now + dur - fade);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      }
      sources.push(src);
      var finished = false;
      var end = function (ok) { if (!finished) { finished = true; resolve(ok); } };
      src.onended = function () { end(token === stopFlag); };
      try { src.start(now); } catch (e) { end(false); }
      setTimeout(function () { end(token === stopFlag); }, Math.ceil(dur * 1000) + 500);
    }).then(function (ok) {
      if (!ok || !gapAfter) return ok;
      return delay(gapAfter, token);
    });
  }

  function playUrl(src) {
    return playSeq([src], ++stopFlagWait());
  }
  function stopFlagWait() { return stopFlag; }

  async function playSeq(urls, token) {
    if (!urls || !urls.length) return false;
    try {
      unlock();
      var bufs = [];
      for (var i = 0; i < urls.length; i++) bufs.push(await loadBuf(urls[i]));
      for (var j = 0; j < bufs.length && token === stopFlag; j++) {
        var ok = await playBuffer(bufs[j], token, j < bufs.length - 1 ? 80 : 0);
        if (!ok) return false;
      }
      return token === stopFlag;
    } catch (e) {
      if (urls.length === 1) return playHtml(urls[0]);
      for (var k = 0; k < urls.length && token === stopFlag; k++) {
        var played = await playHtml(urls[k]);
        if (!played) return false;
        if (k < urls.length - 1) await delay(80, token);
      }
      return token === stopFlag;
    }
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

  function speakSynth(text, token) {
    return waitVoices().then(function () {
      return new Promise(function (resolve) {
        if (token !== stopFlag) return resolve();
        var sy = window.speechSynthesis;
        if (!sy || !window.SpeechSynthesisUtterance) return resolve();
        var male = persona() === 'nam';
        var v = pickVoice(male);
        var pr = prosody(v);
        var u = new SpeechSynthesisUtterance(text);
        if (v) u.voice = v;
        u.lang = (v && v.lang) || 'vi-VN';
        u.rate = pr.rate;
        u.pitch = pr.pitch;
        var done = false;
        var end = function () { if (!done) { done = true; resolve(); } };
        u.onend = u.onerror = end;
        setTimeout(end, Math.max(4500, text.length * 140 / pr.rate));
        try { sy.speak(u); } catch (e) { end(); }
      });
    });
  }

  function delay(ms, token) {
    return new Promise(function (r) { setTimeout(function () { r(token === stopFlag); }, ms); });
  }

  async function speak(text, opt) {
    opt = opt || {};
    if (muted() && !opt.force) return;
    var token = ++stopFlag;
    speaking = true;
    emit({ state: 'start', text: String(text || '') });
    startKeep();
    try {
      var clip = opt.clip || knownClip(text);
      if (clip) {
        emit({ state: 'chunk', text: String(text || ''), clip: clip });
        var ok = await playSeq([clip], token);
        if (!ok && text) {
          var parts0 = chunk(text);
          for (var i0 = 0; i0 < parts0.length && token === stopFlag; i0++) await speakSynth(parts0[i0], token);
        }
      } else {
        var parts = chunk(text);
        for (var i = 0; i < parts.length && token === stopFlag; i++) {
          emit({ state: 'chunk', text: parts[i], index: i, total: parts.length });
          await speakSynth(parts[i], token);
          if (token !== stopFlag) break;
          if (i < parts.length - 1) await delay(pauseFor(parts[i]), token);
        }
      }
    } finally {
      if (token === stopFlag) {
        speaking = false;
        stopKeep();
        emit({ state: 'end' });
      }
    }
  }

  async function speakLines(lines, onIdx, alive) {
    var token = ++stopFlag;
    speaking = true;
    emit({ state: 'start' });
    startKeep();
    try {
      for (var i = 0; i < lines.length && token === stopFlag && (!alive || alive()); i++) {
        if (onIdx) try { onIdx(i); } catch (e) {}
        var item = lines[i];
        var text = typeof item === 'string' ? item : (item && (item.t || item.text)) || '';
        var clip = item && item.clip;
        var clips = item && item.clips;
        emit({ state: 'chunk', text: text, index: i, total: lines.length });
        if (muted()) { await delay(Math.min(2200, 700 + text.length * 18), token); continue; }
        if (item && item.parts && item.parts.length) {
          for (var pi = 0; pi < item.parts.length && token === stopFlag && (!alive || alive()); pi++) {
            var part = item.parts[pi] || {};
            if (part.clip) {
              var partOk = await playSeq([part.clip], token);
              if (!partOk && part.text) await speakSynth(clean(part.text), token);
            } else if (part.text) {
              var partBits = chunk(part.text);
              for (var pb = 0; pb < partBits.length && token === stopFlag; pb++) {
                await speakSynth(partBits[pb], token);
                if (pb < partBits.length - 1) await delay(pauseFor(partBits[pb]), token);
              }
            }
            if (pi < item.parts.length - 1) await delay(70, token);
          }
        } else if ((clips && clips.length) || clip) {
          var played = await playSeq(clips && clips.length ? clips : [clip], token);
          if (!played) {
            var partsF = chunk(text);
            for (var kf = 0; kf < partsF.length && token === stopFlag && (!alive || alive()); kf++) {
              await speakSynth(partsF[kf], token);
              if (kf < partsF.length - 1) await delay(pauseFor(partsF[kf]), token);
            }
          } else {
            if (item.tail) {
              var tails = chunk(item.tail);
              for (var ti = 0; ti < tails.length && token === stopFlag && (!alive || alive()); ti++) {
                await speakSynth(tails[ti], token);
                if (ti < tails.length - 1) await delay(pauseFor(tails[ti]), token);
              }
            }
            if (item.clipsAfter && item.clipsAfter.length) await playSeq(item.clipsAfter, token);
          }
        } else {
          var known = knownClip(text);
          if (known && await playSeq([known], token)) { /* neural greeting */ }
          else {
            var parts = chunk(text);
            for (var k = 0; k < parts.length && token === stopFlag && (!alive || alive()); k++) {
              await speakSynth(parts[k], token);
              if (k < parts.length - 1) await delay(pauseFor(parts[k]), token);
            }
          }
        }
        if (i < lines.length - 1) await delay(320, token);
      }
    } finally {
      if (token === stopFlag) {
        speaking = false;
        stopKeep();
        emit({ state: 'end' });
      }
    }
  }

  function stop() {
    stopFlag++;
    speaking = false;
    stopKeep();
    try { speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
    try { if (audio) { audio.pause(); audio.removeAttribute('src'); } } catch (e) {}
    try { for (var si = 0; si < sources.length; si++) sources[si].stop(); } catch (e) {}
    sources = [];
    emit({ state: 'stop' });
  }

  function clipIf(name) { return 'voice/' + name; }

  document.addEventListener('pointerdown', function once() {
    document.removeEventListener('pointerdown', once, true);
    unlock();
  }, true);

  try {
    if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', function () {});
  } catch (e) {}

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
    on: on,
    label: function () { return persona() === 'nam' ? 'Nam — trầm ấm, nam tính' : 'Nữ — mềm mại, điệu'; }
  };
})();
