/* QLDA Hợp Phát – cổng chào: PI, trợ lý AI giọng nói tự nhiên. */
(function () {
  'use strict';

  var HIST_MAX = 20;
  var HIST_FRESH_MS = 12 * 3600 * 1000;
  var BARGE_MS = 250;
  var isIOS = /iP(hone|ad|od)/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);

  var G = {
    phase: 'idle',
    greeted: false,
    entered: false,
    started: false,
    ended: false,
    needGesture: false,
    lastTap: 0,
    taps: [],
    tapTimer: 0,
    rec: null,
    recGen: 0,
    raf: 0,
    silence: 0,
    heard: '',
    lastSay: '',
    micDenied: false,
    srMissing: false,
    micOff: false,
    holdTimer: 0,
    held: false,
    chat: [],
    chatAt: 0,
    greetWait: null,
    engine: 'legacy',
    liveWait: null,
    gestureSeen: false,
    upgradeWatch: 0,
    bargeRaf: 0,
    bargeStream: null,
    bargeCtx: null,
    bargeAn: null,
    bargeTime: null,
    bargeHotAt: 0,
    bargeOn: false,
    speakGen: 0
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

  function uidKey() {
    var uid = '';
    try { uid = (window.__HP && window.__HP.S && window.__HP.S.me) || ''; } catch (e) {}
    return 'hp-pi-chat-' + (uid || 'anon');
  }

  function loadChat() {
    try {
      var raw = localStorage.getItem(uidKey());
      if (!raw) return { t: 0, turns: [] };
      var o = JSON.parse(raw);
      var turns = Array.isArray(o && o.turns) ? o.turns : [];
      return { t: +(o && o.t) || 0, turns: turns.slice(-HIST_MAX) };
    } catch (e) {
      return { t: 0, turns: [] };
    }
  }

  function saveChat() {
    try {
      localStorage.setItem(uidKey(), JSON.stringify({ t: Date.now(), turns: G.chat.slice(-HIST_MAX) }));
    } catch (e) {}
  }

  function pushTurn(role, content) {
    var t = String(content || '').trim();
    if (!t) return;
    G.chat.push({ role: role === 'assistant' ? 'assistant' : 'user', content: t });
    if (G.chat.length > HIST_MAX) G.chat = G.chat.slice(-HIST_MAX);
    G.chatAt = Date.now();
    saveChat();
  }

  function recentHistory() {
    var pack = loadChat();
    if (!pack.turns.length) return false;
    if (!pack.t || Date.now() - pack.t > HIST_FRESH_MS) return false;
    return true;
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
    if (on && text) G.lastSay = String(text);
  }

  function hint(on, text) {
    var el = $('gate-hint');
    if (!el) return;
    // The gate stays caption-free. Only the mic-denied escape hint may appear.
    if (!text || /trò chuyện với PI/.test(text)) {
      el.hidden = true;
      el.classList.remove('gate-talk');
      return;
    }
    el.textContent = text;
    el.hidden = !on;
    el.classList.remove('gate-talk');
  }

  function showTalkButton() {
    G.needGesture = true;
    hint(false);
    setPhase('idle');
  }

  function needHint() {
    return !!(G.micDenied || G.srMissing || G.needGesture);
  }

  function setPhase(p) {
    G.phase = p;
    var g = gateEl();
    if (g) g.classList.toggle('talk', p === 'speaking' || p === 'listening');
    paintControls();
    try { window.HPTetMusic && HPTetMusic.sync && HPTetMusic.sync(); } catch (e) {}
  }

  function gateLevels() {
    var mic = 0;
    var out = 0;
    try {
      if (liveOn() && window.HPLive && HPLive.levels) {
        var lv = HPLive.levels() || {};
        mic = +lv.mic || 0;
        out = +lv.out || 0;
        return { mic: mic, out: out, bands: lv.bands || null, interrupted: !!lv.interrupted };
      }
    } catch (e) {}
    try {
      if (!liveOn() && window.HPVoice && HPVoice.energy) out = Math.max(out, HPVoice.energy() || 0);
    } catch (e2) {}
    return { mic: mic, out: out };
  }

  function paint() {
    var cv = $('gate-orb');
    if (!cv || !visible()) return;
    try {
      if (window.KV_VOICE_SESSION && KV_VOICE_SESSION.paintOrb) KV_VOICE_SESSION.paintOrb(cv, G.phase === 'idle' ? 'idle' : G.phase, gateLevels());
    } catch (e) {}
  }

  function loop() {
    G.raf = 0;
    if (!visible() || document.hidden) return;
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

  function greetLine() {
    var A = addr();
    var X = A.Xung || 'Bạn';
    var line = 'Alooo! PI đây! ' + X + ' vừa mở cửa là em có mặt liền rồi. Hôm nay mình trò chuyện gì nào? Hihi!';
    var mem = '';
    try { mem = (window.HPLive && HPLive.memory && HPLive.memory()) || ''; } catch (eM) {}
    if (recentHistory() || mem) line += ' Mình nói tiếp chuyện lúc nãy nha?';
    return line;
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

  function voiceCommand(text) {
    var t = nrm(text);
    if (!t) return null;
    try {
      if (window.HPLive && typeof HPLive.parseVoiceCmd === 'function') {
        var liveCmd = HPLive.parseVoiceCmd(text);
        if (liveCmd) {
          if (liveCmd.style === 'child') liveCmd.say = 'Hihi, PI đổi giọng cô bé rồi nè!';
          else if (liveCmd.style === 'mature') liveCmd.say = 'PI nói giọng trưởng thành rồi nha.';
          else if (liveCmd.style === 'expert') liveCmd.say = 'PI nói giọng chuyên gia, chậm và rõ hơn rồi ạ.';
          else if (liveCmd.style === 'mc') liveCmd.say = 'PI lên giọng MC rồi đây!';
          else if (liveCmd.style === 'male') liveCmd.say = 'PI nói giọng nam rồi nha.';
          else if (liveCmd.style === 'maleDeep') liveCmd.say = 'PI nói giọng nam trầm rồi nha.';
          else if (liveCmd.style === 'cute') liveCmd.say = 'PI về giọng mặc định rồi nè!';
          else if (liveCmd.soft) liveCmd.say = 'PI nói nhỏ nhẹ hơn rồi nè.';
          else if (liveCmd.slow) liveCmd.say = 'PI nói chậm lại rồi nha.';
          return liveCmd;
        }
      }
    } catch (eL) {}
    if (/(giong mac dinh|giong cu|giong con gai)/.test(t)) {
      return { style: 'cute', say: 'PI về giọng mặc định rồi nè!' };
    }
    if (/\b(giong nam tram|nam tram|nam truong thanh|giong nam so 3|nam so 3|nam am|giong anh)\b/.test(t)) {
      return { style: 'maleDeep', male: true, say: 'PI nói giọng nam trầm rồi nha.' };
    }
    if (/(doi giong co be|giong co be|giong em be|giong tre con|em be)/.test(t) || t === 'pi doi giong co be') {
      return { style: 'child', say: 'Hihi, PI đổi giọng cô bé rồi nè!' };
    }
    if (/\b(pi\s+)?(noi giong truong thanh|giong truong thanh)\b/.test(t)) {
      return { style: 'mature', say: 'PI nói giọng trưởng thành rồi nha.' };
    }
    if (/\b(pi\s+)?(noi giong chuyen gia|giong chuyen gia)\b/.test(t)) {
      return { style: 'expert', say: 'PI nói giọng chuyên gia, chậm và rõ hơn rồi ạ.' };
    }
    if (/\b(pi\s+)?(noi giong mc|giong mc)\b/.test(t)) {
      return { style: 'mc', say: 'PI lên giọng MC rồi đây!' };
    }
    if (/\b(pi\s+)?(noi giong nam|giong nam|giong con trai)\b/.test(t)) {
      return { style: 'male', male: true, say: 'PI nói giọng nam rồi nha.' };
    }
    if (/\b(pi\s+)?(noi nho nhe hon|nho nhe hon|noi nho hon)\b/.test(t)) {
      return { soft: true, say: 'PI nói nhỏ nhẹ hơn rồi nè.' };
    }
    if (/\b(pi\s+)?(noi cham lai|cham lai|noi cham hon)\b/.test(t)) {
      return { slow: true, say: 'PI nói chậm lại rồi nha.' };
    }
    return null;
  }

  function applyVoiceCommand(cmd) {
    try {
      if (!window.HPVoice) return;
      if (cmd.style === 'child' || cmd.style === 'mature' || cmd.style === 'expert' || cmd.style === 'mc') {
        HPVoice.setPiStyle(cmd.style, { male: false });
      } else if (cmd.style === 'male' || cmd.style === 'maleDeep') {
        HPVoice.setPiStyle('expert', { male: true });
      } else if (cmd.style === 'cute') {
        HPVoice.setPiStyle('cute', { male: false });
      }
      if (cmd.soft) HPVoice.setPiSoft(true);
      if (cmd.slow) HPVoice.setPiSlow(true);
    } catch (e) {}
  }

  function liveOn() {
    try { return G.engine === 'live' && window.HPLive && HPLive.active && HPLive.active(); } catch (e) { return false; }
  }

  function liveHooks() {
    return {
      addr: addr,
      history: function () { return G.chat.slice(); },
      who: function () {
        var A = addr();
        var name = A.goi || A.xung || '';
        var role = '';
        try {
          if (window.__HP && window.__HP.S && window.__HP.S.owner) role = 'chủ app / kiến trúc sư điều hành QLDA Hợp Phát';
          else if (window.__HP && window.__HP.myPid && window.__HP.pname) role = 'thành viên đội';
        } catch (e) {}
        return { name: name, role: role };
      },
      appCtx: function () {
        try {
          var H = window.__HP;
          if (!H || typeof H.tasks !== 'function') return '';
          var S = H.S || {};
          var pid = H.myPid && H.myPid();
          var all = H.tasks() || [];
          var mine = all.filter(function (t) { return t && !t.xong && (S.owner || t.nguoi === pid); });
          var late = mine.filter(function (t) { return t.han && H.today && t.han < H.today(); });
          var pj = (H.projects && H.projects()) || [];
          return mine.length + ' việc chưa xong' + (late.length ? ', ' + late.length + ' việc trễ' : '') + ', ' + pj.length + ' dự án';
        } catch (e) { return ''; }
      },
      greetLine: greetLine,
      muted: muted,
      micOff: function () { return !!G.micOff; },
      needGesture: function () { return !G.gestureSeen; },
      unlock: unlock,
      onPhase: function (p) { if (visible() && !G.entered) setPhase(p || 'idle'); },
      onCaption: function (text) { if (text) { G.lastSay = text; cap(text, true); } },
      onGreeting: function (line) {
        G.greeted = true;
        G.started = true;
        G.lastSay = line;
        pushTurn('assistant', line);
      },
      pushTurn: pushTurn,
      onHeard: function (text) { if (text) cap(text, true); },
      onEnter: function () { enter(); },
      onEnterSpoken: function () { enterSpoken(); },
      onMicDenied: function () {
        G.micDenied = true;
        hint(true, 'Chạm 3 lần để vào app');
      },
      onNeedTap: function () {
        showTalkButton();
      },
      onResume: function () {
        G.needGesture = false;
        hint(false);
      },
      onVoice: function () {},
      onLiveLost: function () {
        if (!visible() || G.entered || G.ended) return;
        G.engine = 'legacy';
        G.liveGaveUp = true;
        stopListen();
        if (!G.greeted) {
          greet();
          return;
        }
        G.started = true;
        if (!G.micOff && !muted()) startListen();
      }
    };
  }

  async function tryLive() {
    if (!window.HPLive || typeof HPLive.start !== 'function') return false;
    try {
      if (window.__HP_TEST_FORCE_LEGACY || G.liveGaveUp) return false;
      if (HPLive.gaveUp && HPLive.gaveUp()) return false;
      if (HPLive.enabled && !HPLive.enabled()) return false;
    } catch (e) {}
    var ok = false;
    try { ok = await HPLive.start(liveHooks()); } catch (e2) { ok = false; }
    if (ok) {
      G.engine = 'live';
      G.greeted = true;
      G.started = true;
      G.ended = false;
      G.srMissing = false;
      hint(false);
      return true;
    }
    try {
      var why = HPLive.fallbackReason && HPLive.fallbackReason();
      if (why) console.warn('PI Live fallback', why);
    } catch (e3) {}
    G.engine = 'legacy';
    return false;
  }

  function HPLiveFallbackNeedsTap() {
    try { return !!(window.HPLive && HPLive.fallbackReason && HPLive.fallbackReason() === 'audio-locked'); } catch (e) { return false; }
  }

  function watchIdentityUpgrade() {
    if (G.upgradeWatch) return;
    var n = 0;
    G.upgradeWatch = setInterval(function () {
      n++;
      if (!visible() || G.entered || G.engine === 'live' || G.liveGaveUp || n > 24) {
        clearInterval(G.upgradeWatch);
        G.upgradeWatch = 0;
        return;
      }
      var on = false;
      try { on = !!(window.HPLive && HPLive.enabled && HPLive.enabled() && !(HPLive.gaveUp && HPLive.gaveUp())); } catch (e) {}
      if (!on || !G.gestureSeen) return;
      clearInterval(G.upgradeWatch);
      G.upgradeWatch = 0;
      stopListen();
      G.greeted = false;
      G.started = false;
      startConversation(true);
    }, 250);
  }

  function stopLive(keepMic) {
    try { if (window.HPLive && HPLive.stop) HPLive.stop(keepMic ? { keepMic: true } : undefined); } catch (e) {}
    if (G.engine === 'live') G.engine = 'legacy';
  }

  function piSystem() {
    var A = addr();
    var goi = A.goi || A.xung || 'bạn';
    var xung = A.xung || 'bạn';
    var bits = [
      'Bạn tên là PI, trợ lý AI giọng nói ở cổng app QLDA Hợp Phát.',
      'Xưng em, ngôi thứ nhất. Không gọi mình là PI khi đang nói. Không kể việc mình đang làm.',
      'Gọi người đang nói là "' + xung + '" hoặc "' + goi + '". Không gọi họ bằng xưng hô khác.',
      'Tính cách: bạn đồng hành thông minh, vui vẻ, hài hước, đáng yêu, có kiến thức chuyên gia. Giữ trong sáng, lịch sự, thân thiết.',
      'Trả lời 1 đến 3 câu tiếng Việt tự nhiên để đọc thành tiếng. Có thể cười hihi, ui, ôi. Không markdown, không gạch đầu dòng.',
      'Chủ động hỏi lại một câu ngắn theo ngữ cảnh. Không hỏi lại thông tin vừa trao đổi. Nhớ ngữ cảnh các lượt trước.',
      'Không bắt người dùng nhập văn bản. Nếu họ muốn vào app, nhắc nói OK hoặc chạm 3 lần.',
      'App đã có giọng neural tiếng Việt. Đừng nói là chưa có giọng đọc.',
      'Người đã đăng nhập: vẫn tra cứu luật, xem việc, giao việc nếu họ có quyền, dùng công cụ khi cần. Không bịa số liệu.'
    ];
    try {
      if (window.__HP && typeof window.__HP.kvAdvisorCtx === 'function' && identityReady()) {
        bits.push('Khi câu hỏi liên quan việc trên app, bám dữ liệu thật.');
      }
    } catch (e) {}
    return bits.join(' ');
  }

  function chatTools(text) {
    try {
      if (window.__HP && typeof window.__HP.kvChatTools === 'function') return window.__HP.kvChatTools(text) || [];
    } catch (e) {}
    return [];
  }

  function applyPiVoice() {
    try { window.HPVoice && HPVoice.beginPiSpeak && HPVoice.beginPiSpeak(); } catch (e) {}
  }

  function clearPiVoice() {
    try { window.HPVoice && HPVoice.endPiSpeak && HPVoice.endPiSpeak(); } catch (e) {}
  }

  async function speak(text) {
    var line = String(text || '').trim();
    G.lastSay = line;
    cap(line, true);
    setPhase('speaking');
    var gen = ++G.speakGen;
    startBargeWatch();
    if (muted() || !window.HPVoice || typeof HPVoice.speak !== 'function') {
      await new Promise(function (r) { setTimeout(r, Math.min(2200, 700 + line.length * 18)); });
      stopBargeWatch();
      return;
    }
    try {
      HPVoice.unlock && HPVoice.unlock();
      applyPiVoice();
      await HPVoice.speak(line);
    } catch (e) {}
    if (gen === G.speakGen) {
      clearPiVoice();
      stopBargeWatch();
    }
  }

  async function askAi(text) {
    var A = addr();
    var msgs = G.chat.slice();
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user' || msgs[msgs.length - 1].content !== text) {
      msgs.push({ role: 'user', content: text });
    }
    if (msgs.length && msgs[0].role !== 'user') msgs.unshift({ role: 'user', content: 'Tiếp tục hội thoại với PI.' });
    try {
      if (window.__HP && typeof window.__HP.kvAskAi === 'function') {
        var r = await window.__HP.kvAskAi(msgs, {
          cache: false,
          max_tokens: 280,
          system: piSystem(),
          tools: chatTools(text)
        });
        var out = r && (r.text || (r.content && r.content[0] && r.content[0].text) || '');
        if (out) return String(out).trim();
      }
    } catch (e) {}
    try {
      if (window.__HP && window.__HP.S && typeof window.__HP.S.ai === 'function') {
        var r2 = await window.__HP.S.ai(msgs, { cache: false, system: piSystem(), max_tokens: 280 });
        if (r2 && r2.text) return String(r2.text).trim();
      }
    } catch (e2) {}
    return 'PI nghe rồi nè. ' + (A.Xung || 'Bạn') + ' nói OK là PI mở cửa vào app nha.';
  }

  function stopBargeWatch() {
    G.bargeOn = false;
    G.bargeHotAt = 0;
    if (G.bargeRaf) {
      try { cancelAnimationFrame(G.bargeRaf); } catch (e) {}
      G.bargeRaf = 0;
    }
    G.bargeStream = null;
    G.bargeAn = null;
    G.bargeTime = null;
    try { if (G.bargeCtx && G.bargeCtx.state !== 'closed') G.bargeCtx.close(); } catch (e4) {}
    G.bargeCtx = null;
  }

  function bargeAllowed() {
    if (isIOS) return false;
    var ua = navigator.userAgent || '';
    if (/Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/i.test(ua)) return false;
    try {
      if (window.__HP_TEST_FORCE_BARGE) return true;
    } catch (e) {}
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function bargeRms() {
    if (!G.bargeAn || !G.bargeTime) return 0;
    try {
      G.bargeAn.getByteTimeDomainData(G.bargeTime);
      var acc = 0;
      for (var i = 0; i < G.bargeTime.length; i++) {
        var v = (G.bargeTime[i] - 128) / 128;
        acc += v * v;
      }
      return Math.sqrt(acc / G.bargeTime.length);
    } catch (e) { return 0; }
  }

  function bargeTick() {
    G.bargeRaf = 0;
    if (!G.bargeOn || G.phase !== 'speaking' || !visible() || G.entered) return;
    var rms = bargeRms();
    var tts = 0.18;
    try { if (window.HPVoice && HPVoice.energy) tts = HPVoice.energy() || 0.18; } catch (e) {}
    var thresh = Math.max(0.05, 0.032 + tts * 0.14);
    try {
      if (window.__HP_TEST_BARGE_RMS != null) rms = +window.__HP_TEST_BARGE_RMS;
    } catch (e2) {}
    if (rms >= thresh) {
      if (!G.bargeHotAt) G.bargeHotAt = Date.now();
      if (Date.now() - G.bargeHotAt >= BARGE_MS) {
        interrupt('barge');
        return;
      }
    } else {
      G.bargeHotAt = 0;
    }
    G.bargeRaf = requestAnimationFrame(bargeTick);
  }

  function startBargeWatch() {
    stopBargeWatch();
    if (!bargeAllowed() || muted() || G.micOff) return;
    G.bargeOn = true;
    var pending = (window.HPLive && HPLive.primeMic) ? HPLive.primeMic() : null;
    if (!pending) return;
    pending.then(function (stream) {
      if (!G.bargeOn || G.phase !== 'speaking') return;
      try {
        var ctx = (window.HPLive && HPLive.audioContext && HPLive.audioContext()) || null;
        if (!ctx) return;
        var src = ctx.createMediaStreamSource(stream);
        var an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        G.bargeStream = stream;
        G.bargeCtx = ctx;
        G.bargeAn = an;
        G.bargeTime = new Uint8Array(an.fftSize);
        G.bargeRaf = requestAnimationFrame(bargeTick);
      } catch (e2) {}
    }).catch(function () {});
  }

  function interrupt() {
    if (!visible() || G.entered) return;
    G.speakGen++;
    stopBargeWatch();
    try { window.HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e) {}
    clearPiVoice();
    if (liveOn()) {
      try { HPLive.interrupt(); } catch (eL) {}
      if (G.ended || G.micOff || muted()) setPhase('idle');
      else setPhase('listening');
      return;
    }
    if (G.ended || G.micOff || muted()) {
      setPhase('idle');
      return;
    }
    startListen();
  }

  function enter() {
    if (G.entered) return;
    G.entered = true;
    stopListen();
    stopBargeWatch();
    stopLive(true);
    try { if (window.HPLive && HPLive.releaseAwake) HPLive.releaseAwake(true); } catch (eW) {}
    stopPaint();
    try { window.HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e) {}
    clearPiVoice();
    markSeen();
    var g = gateEl();
    if (g) g.hidden = true;
    document.documentElement.classList.remove('gate-open');
    cap('', false);
    hint(false);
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

  function canListen() {
    return visible() && !G.entered && !G.ended && !G.micOff && G.started;
  }

  async function afterHeard(text) {
    if (!visible() || G.entered) return;
    var said = String(text || '').trim();
    if (!said) {
      if (canListen()) startListen();
      return;
    }
    cap(said, true);
    if (liveOn()) {
      await HPLive.handleHeard(said);
      return;
    }
    if (isEnter(said)) {
      await enterSpoken();
      return;
    }
    var cmd = voiceCommand(said);
    if (cmd) {
      applyVoiceCommand(cmd);
      pushTurn('user', said);
      pushTurn('assistant', cmd.say);
      await speak(cmd.say);
      if (canListen() && !muted()) startListen();
      else setPhase('idle');
      return;
    }
    pushTurn('user', said);
    setPhase('thinking');
    cap('PI đang nghĩ…', true);
    var reply = await askAi(said);
    if (!visible() || G.entered) return;
    pushTurn('assistant', reply);
    await speak(reply);
    if (!visible() || G.entered) return;
    if (canListen() && !muted()) startListen();
    else {
      setPhase('idle');
      cap(reply, true);
    }
  }

  function startListen() {
    if (!canListen()) return;
    if (liveOn()) {
      setPhase(G.micOff ? 'idle' : 'listening');
      return;
    }
    try { if (window.HPLive && HPLive.active && HPLive.active()) return; } catch (eLive) {}
    stopListen();
    stopBargeWatch();
    var Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      G.srMissing = true;
      setPhase('idle');
      hint(true, 'Chạm 3 lần để vào app');
      cap(G.lastSay || 'Chạm 3 lần để vào app', true);
      return;
    }
    armMic();
    var gen = ++G.recGen;
    var rec;
    try { rec = new Ctor(); } catch (e) {
      G.srMissing = true;
      hint(true, 'Chạm 3 lần để vào app');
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
      cap(G.lastSay || 'PI đang nghe…', true);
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
        hint(true, 'Chạm 3 lần để vào app');
        cap(G.lastSay || 'Chạm 3 lần để vào app', true);
      }
    };
    rec.onend = function () {
      if (gen !== G.recGen) return;
      if (G.heard) {
        var t = G.heard;
        G.heard = '';
        afterHeard(t);
      } else if (canListen() && G.phase === 'listening') {
        setTimeout(function () { if (canListen() && !G.rec) startListen(); }, 240);
      }
    };
    try { rec.start(); } catch (e) {
      G.srMissing = true;
      hint(true, 'Chạm 3 lần để vào app');
    }
  }

  async function greet() {
    if (!visible() || G.entered) return;
    if (G.greetWait) return G.greetWait;
    G.greetWait = (async function () {
      await waitIdentity(2500);
      if (!identityReady()) await waitIdentity(1500);
      if (!visible() || G.entered) return;
      var pack = loadChat();
      G.chat = pack.turns.slice(-HIST_MAX);
      G.chatAt = pack.t || 0;
      G.greeted = true;
      G.started = true;
      G.ended = false;
      G.needGesture = false;
      hint(false);
      try {
        if (window.KV_VOICE_SESSION && KV_VOICE_SESSION.setEmotion) {
          KV_VOICE_SESSION.setEmotion('chao_ban', 'greet');
          setTimeout(function () {
            try {
              if (KV_VOICE_SESSION.emotion && KV_VOICE_SESSION.emotion() === 'chao_ban') KV_VOICE_SESSION.setEmotion('vui_ve', 'greet');
            } catch (eG2) {}
          }, 2600);
        }
      } catch (eG) {}
      var line = greetLine();
      pushTurn('assistant', line);
      await speak(line);
      if (!visible() || G.entered) return;
      if (muted() || G.micOff || G.ended) {
        setPhase('idle');
        cap(line, true);
        return;
      }
      startListen();
      if (needHint()) hint(true, G.micDenied || G.srMissing ? 'Chạm 3 lần để vào app' : 'Chạm để trò chuyện với PI');
    })();
    try { await G.greetWait; } finally { G.greetWait = null; }
  }

  function livePreferred() {
    try { return !!(window.HPLive && HPLive.enabled && HPLive.enabled() && !(HPLive.gaveUp && HPLive.gaveUp())); } catch (e) { return false; }
  }

  function unlock() {
    try {
      if (window.HPLive && HPLive.captureThenUnlock) HPLive.captureThenUnlock();
      else if (window.HPLive && HPLive.unlockAudio) HPLive.unlockAudio();
    } catch (eL) {}
    try {
      if (livePreferred()) {
        window.HPVoice && HPVoice.listenMic && HPVoice.listenMic();
      } else {
        window.HPVoice && HPVoice.unlock && HPVoice.unlock();
      }
    } catch (e) {}
    markUnlocked();
  }

  async function unlockCaptureFirst() {
    var cap = { capture: false, running: false, denied: false, state: 'none' };
    try {
      if (window.HPLive && typeof HPLive.captureThenUnlock === 'function') {
        cap = await HPLive.captureThenUnlock();
      } else {
        unlock();
        cap.running = true;
      }
    } catch (e) {}
    try {
      if (livePreferred()) window.HPVoice && HPVoice.listenMic && HPVoice.listenMic();
      else if (cap.running) window.HPVoice && HPVoice.unlock && HPVoice.unlock();
    } catch (e2) {}
    if (cap.capture || cap.running) markUnlocked();
    return cap;
  }

  function showGestureHint() {
    showTalkButton();
  }

  async function startConversation(fromGesture) {
    if (!visible() || G.entered) return;
    if (G.convPromise) {
      if (fromGesture) unlock();
      return G.convPromise;
    }
    G.convPromise = startConversationInner(fromGesture).finally(function () { G.convPromise = null; });
    return G.convPromise;
  }

  async function startConversationInner(fromGesture) {
    if (!visible() || G.entered) return;
    if (fromGesture) unlock();
    try { if (window.HPLive && HPLive.holdAwake) HPLive.holdAwake(); } catch (eW) {}
    G.needGesture = false;
    if (muted()) {
      if (!G.greeted) {
        await waitIdentity(2500);
        if (!identityReady()) await waitIdentity(1500);
        if (!visible() || G.entered) return;
        G.greeted = true;
        G.started = true;
        cap(greetLine(), true);
      }
      setPhase('idle');
      return;
    }
    if (!G.greeted) {
      if (fromGesture) G.gestureSeen = true;
      await waitIdentity(4000);
      if (!visible() || G.entered) return;
      var pack = loadChat();
      G.chat = pack.turns.slice(-HIST_MAX);
      G.chatAt = pack.t || 0;
      var liveOk = await tryLive();
      if (liveOk) return;
      try {
        var why = (window.HPLive && HPLive.reason && HPLive.reason()) || 'old';
        if (window.HPLive && HPLive.logEngine) HPLive.logEngine('old', why);
      } catch (eLog) {}
      if (HPLiveFallbackNeedsTap()) {
        showTalkButton();
        return;
      }
      await greet();
      watchIdentityUpgrade();
      return;
    }
    G.started = true;
    G.ended = false;
    if (liveOn()) {
      try { HPLive.setMicOff(!!G.micOff); } catch (eL) {}
      setPhase(G.micOff ? 'idle' : 'listening');
      return;
    }
    if (!G.micOff) startListen();
  }

  function micPermission() {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        return navigator.permissions.query({ name: 'microphone' }).then(function (r) {
          return r && r.state;
        }).catch(function () { return 'unknown'; });
      }
    } catch (e) {}
    return Promise.resolve('unknown');
  }

  async function tryAutoStart() {
    if (!visible() || G.entered || G.greeted) return;
    var cap = await unlockCaptureFirst();
    if (!visible() || G.entered || G.greeted) return;
    if (cap.capture || cap.running) {
      G.gestureSeen = true;
      G.needGesture = false;
      hint(false);
      try {
        await startConversation(true);
      } catch (e3) {}
      return;
    }
    if (cap.denied && !cap.running) {
      G.micDenied = true;
      showTalkButton();
      return;
    }
    if (!cap.running) showTalkButton();
  }

  function setMicOff(on) {
    G.micOff = !!on;
    try { localStorage.setItem('hp-pi-micoff', G.micOff ? '1' : '0'); } catch (e) {}
    if (G.micOff) {
      stopListen();
      stopBargeWatch();
      try { if (liveOn()) HPLive.setMicOff(true); } catch (eL) {}
      if (G.phase === 'listening') setPhase('idle');
    } else if (canListen() && G.phase !== 'speaking' && G.phase !== 'thinking') {
      try { if (liveOn()) HPLive.setMicOff(false); } catch (eL2) {}
      startListen();
    }
    paintControls();
  }

  function setMute(on) {
    try {
      if (window.HPVoice) {
        HPVoice.setMuted(!!on);
        if (on) HPVoice.stop();
      }
    } catch (e) {}
    if (on) {
      G.speakGen++;
      stopBargeWatch();
      try { if (liveOn()) HPLive.setMuted(true); } catch (eL) {}
      setPhase(G.phase === 'listening' ? 'listening' : 'idle');
    } else {
      try { if (liveOn()) HPLive.setMuted(false); } catch (eL2) {}
    }
    paintControls();
  }

  function endTalk() {
    G.ended = true;
    G.speakGen++;
    stopListen();
    stopBargeWatch();
    stopLive();
    try { if (window.HPLive && HPLive.releaseAwake) HPLive.releaseAwake(true); } catch (eW) {}
    try { window.HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e) {}
    clearPiVoice();
    setPhase('idle');
    cap('PI nghỉ một chút. Chạm quả cầu để nói tiếp nha.', true);
    paintControls();
  }

  function paintControls() {
    var mic = $('gate-mic');
    var mu = $('gate-mute');
    var end = $('gate-end');
    if (mic) {
      mic.setAttribute('aria-pressed', G.micOff ? 'false' : 'true');
      mic.classList.toggle('off', G.micOff);
      mic.classList.toggle('on', !G.micOff && (G.phase === 'listening' || G.phase === 'speaking'));
    }
    if (mu) {
      var m = muted();
      mu.setAttribute('aria-pressed', m ? 'true' : 'false');
      mu.classList.toggle('off', m);
      mu.classList.toggle('on', !m && G.phase === 'speaking');
    }
    if (end) {
      end.classList.toggle('off', G.ended);
      end.classList.toggle('on', !G.ended && G.started);
    }
  }

  function bindControls() {
    var mic = $('gate-mic');
    var mu = $('gate-mute');
    var end = $('gate-end');
    function stop(e) {
      if (!e) return;
      e.preventDefault();
      e.stopPropagation();
    }
    if (mic && !mic.dataset.bound) {
      mic.dataset.bound = '1';
      mic.addEventListener('click', function (e) {
        stop(e);
        unlock();
        setMicOff(!G.micOff);
      });
    }
    if (mu && !mu.dataset.bound) {
      mu.dataset.bound = '1';
      mu.addEventListener('click', function (e) {
        stop(e);
        unlock();
        setMute(!muted());
      });
    }
    if (end && !end.dataset.bound) {
      end.dataset.bound = '1';
      end.addEventListener('click', function (e) {
        stop(e);
        endTalk();
      });
    }
    paintControls();
  }

  async function afterTapWindow() {
    if (!visible() || G.entered) return;
    if (G.needGesture || !G.started) {
      await startConversation(true);
      return;
    }
    if (G.ended) {
      G.ended = false;
      await startConversation(true);
      return;
    }
    if (muted()) {
      if (needHint()) hint(true, G.micDenied || G.srMissing ? 'Chạm 3 lần để vào app' : 'Chạm để trò chuyện với PI');
      return;
    }
    if (G.phase === 'speaking') {
      interrupt();
      return;
    }
    if (!G.greeted) {
      await greet();
      return;
    }
    if (needHint() && (G.micDenied || G.srMissing)) {
      hint(true, 'Chạm 3 lần để vào app');
      return;
    }
    if (!G.micOff) startListen();
  }

  function onTap() {
    if (!visible() || G.entered || G.held) return;
    squish();
    unlock();
    try { window.HPTetMusic && HPTetMusic.unlock && HPTetMusic.unlock(); } catch (e) {}
    if (G.needGesture) {
      G.taps = [];
      clearTimeout(G.tapTimer);
      G.tapTimer = 0;
      startConversation(true);
      return;
    }
    try { if (window.KV_VOICE_SESSION && KV_VOICE_SESSION.pokeOrb) KV_VOICE_SESSION.pokeOrb(); } catch (ePoke) {}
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

  function onGatePointer(e) {
    if (!visible() || G.entered) return;
    var t = e && e.target;
    if (t && t.closest && t.closest('#gate-ctl')) return;
    if (t && t.id === 'gate-hint') {
      unlock();
      startConversation(true);
      return;
    }
    unlock();
    try { window.HPTetMusic && HPTetMusic.unlock && HPTetMusic.unlock(); } catch (e2) {}
    if (G.needGesture || !G.started) startConversation(true);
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

  function bindGate() {
    var g = gateEl();
    if (!g || g.dataset.piBound) return;
    g.dataset.piBound = '1';
    g.addEventListener('pointerup', onGatePointer);
  }

  function show() {
    var g = gateEl();
    if (!g) return;
    if (!prefGateOn()) return;
    if (seen()) return;
    G.entered = false;
    G.greeted = false;
    G.started = false;
    G.ended = false;
    G.engine = 'legacy';
    G.needGesture = false;
    G.taps = [];
    G.lastSay = '';
    clearTimeout(G.tapTimer);
    G.tapTimer = 0;
    G.micDenied = false;
    G.srMissing = !(window.SpeechRecognition || window.webkitSpeechRecognition);
    try { G.micOff = localStorage.getItem('hp-pi-micoff') === '1'; } catch (eM) { G.micOff = false; }
    var pack = loadChat();
    G.chat = pack.turns.slice(-HIST_MAX);
    G.chatAt = pack.t || 0;
    hint(false);
    g.hidden = false;
    document.documentElement.classList.add('gate-open');
    bindOrb();
    bindGate();
    bindControls();
    cap('', false);
    setPhase('idle');
    startPaint();
    try { var cv = $('gate-orb'); if (cv) cv.setAttribute('tabindex', '0'); } catch (e) {}
    waitIdentity(2500).then(function () {
      if (!identityReady()) return waitIdentity(1500);
    }).then(function () {
      if (visible() && !G.greeted && !G.entered) tryAutoStart();
    });
  }

  function onIdentity() {
    if (!visible() || G.entered || G.greeted) return;
    tryAutoStart();
  }

  window.HPGate = {
    show: show,
    enter: enter,
    tap: onTap,
    hear: function (text) { return afterHeard(text); },
    phase: function () { return G.phase; },
    greeted: function () { return G.greeted; },
    started: function () { return G.started; },
    visible: visible,
    onIdentity: onIdentity,
    addr: addr,
    holdsMic: function () { return visible() && !G.entered && (G.started || G.phase === 'listening' || G.phase === 'speaking' || G.phase === 'thinking'); },
    interrupt: interrupt,
    barge: interrupt,
    mute: setMute,
    micOff: setMicOff,
    endTalk: endTalk,
    history: function () { return G.chat.slice(); },
    lastSay: function () { return G.lastSay; },
    needGesture: function () { return !!G.needGesture; },
    voiceCommand: voiceCommand,
    piSystem: piSystem,
    engine: function () { return G.engine; },
    live: liveOn
  };

  document.addEventListener('visibilitychange', function () {
    if (!visible() || G.entered || G.ended) return;
    if (document.hidden) return;
    unlockCaptureFirst().then(function (cap) {
      if (!visible() || G.entered || G.ended) return;
      if (liveOn()) return;
      if (!G.greeted && (cap.capture || cap.running)) tryAutoStart();
      else if (G.started && !G.micOff) startConversation(true);
    });
  });
})();
