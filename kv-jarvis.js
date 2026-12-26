/* QLDA Hợp Phát – phiên nói chuyện liên tục kiểu J.A.R.V.I.S. với Kiến Vàng
   hoặc linh vật AI cá nhân. Hai cách mở: gọi "Pi" hoặc chạm quả cầu.
   Nghe liên tục, ngừng 3 giây thì gửi câu. Nói xong thì tự nghe tiếp.
   Nói tạm biệt thì chào rồi vào màn hình nghỉ. */
(function () {
  'use strict';

  var SILENCE_MS = 3000;
  var WAKE_KEY = 'hp-goi-pi';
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
    watch: 0,
    t0: 0,
    lastTs: 0,
    lastPaintAt: 0,
    analyser: null,
    micStream: null,
    audioCtx: null,
    freq: null,
    time: null,
    usedGum: false,
    replyWait: 0,
    speakWatch: 0,
    thinkAt: 0,
    speakUiTimer: 0,
    recDelay: 0,
    history: [],
    lastVoiceAt: 0,
    canvas: null,
    ctx: null,
    dpr: 1,
    cssSize: 250,
    nodes: null,
    mini: null,
    miniCtx: null,
    miniSize: 72,
    wakeOn: false,
    wakeRec: null,
    wakeGen: 0,
    wakeHeard: false,
    rippleAt: 0,
    vis: {
      energy: 0.16,
      breath: 0.22,
      hueShift: 0,
      rotX: 0.38,
      rotY: 0,
      ringSpeed: 0.42
    }
  };

  function $(id) {
    var el = document.getElementById(id);
    if (el) return el;
    var alias = {
      'kv-jarvis-mini': 'kv-mini-orb',
      'kv-mini-orb': 'kv-jarvis-mini',
      'kv-wake-btn': 'kv-goi-pi',
      'kv-goi-pi': 'kv-wake-btn',
      'kv-jarvis-ov': 'kv-jarvis-overlay',
      'kv-jarvis-overlay': 'kv-jarvis-ov'
    };
    return alias[id] ? document.getElementById(alias[id]) : null;
  }
  function host() { return window.__KVJarvisHost || null; }
  function hp() { return window.HPVoice || null; }
  function now() { return Date.now(); }

  function isSafari() {
    var ua = navigator.userAgent || '';
    return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
  }
  function exclusiveMic() {
    if (isIOS) return true;
    var ua = navigator.userAgent || '';
    var chromium = !!(window.chrome || /Chrome|Chromium|CriOS|Edg|OPR/i.test(ua));
    if (chromium) return false;
    if (isSafari()) return true;
    if (window.webkitSpeechRecognition && !window.SpeechRecognition) return true;
    return false;
  }
  function shortUtterance() { return exclusiveMic(); }

  function agentInfo() {
    try {
      var H = host();
      if (H && typeof H.agentInfo === 'function') {
        var info = H.agentInfo();
        if (info && info.name) return info;
      }
    } catch (e) {}
    return { pid: 'kien', name: 'Kiến Vàng', label: 'Kiến Vàng', img: 'icons/b07.webp', role: 'Trợ lý' };
  }
  function addressing() {
    try {
      var H = host();
      if (H && typeof H.addressing === 'function') {
        var a = H.addressing();
        if (a && a.xung) return a;
      }
    } catch (e) {}
    try {
      var x = localStorage.getItem('hp-kvxung') || '';
      if (x === 'anh' || x === 'chị' || x === 'bạn') return { xung: x, Xung: x.charAt(0).toUpperCase() + x.slice(1) };
    } catch (e2) {}
    return { xung: 'bạn', Xung: 'Bạn' };
  }
  function xung() { return addressing().xung || 'bạn'; }
  function Xung() { var a = addressing(); return a.Xung || ((a.xung || 'bạn').charAt(0).toUpperCase() + (a.xung || 'bạn').slice(1)); }

  function holdsMic() {
    if (S.active && (S.phase === 'listening' || S.phase === 'paused' || S.recOn)) return true;
    if (S.wakeOn && S.wakeRec) return true;
    return false;
  }

  function unlockAudio() {
    try { hp() && hp().unlock && hp().unlock(); } catch (e) {}
    try { hp() && hp().listenMic && hp().listenMic(); } catch (e2) {}
  }

  function injectCss() {
    if ($('kv-jarvis-css')) return;
    var css = document.createElement('style');
    css.id = 'kv-jarvis-css';
    css.textContent = [
      '#kv-jarvis-overlay{position:fixed;inset:0;z-index:90;display:grid;overflow:hidden;',
      'padding:max(10px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));',
      'background:radial-gradient(120% 80% at 50% 18%,#081c2a 0%,#03080e 58%,#02060a 100%);color:#e8f7ff;text-align:center;-webkit-tap-highlight-color:transparent;pointer-events:auto;touch-action:manipulation}',
      '#kv-jarvis-overlay[hidden]{display:none!important}',
      '#kv-jarvis-overlay:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 58% 36%,rgba(0,245,255,.16),transparent 38%),radial-gradient(circle at 62% 62%,rgba(139,92,246,.12),transparent 48%),radial-gradient(circle at 50% 50%,rgba(251,191,36,.05),transparent 62%)}',
      '#kv-jarvis-stage{position:relative;z-index:1;display:grid;width:100%;height:100%;min-height:0;gap:10px}',
      '#kv-jarvis-who{display:flex;align-items:center;justify-content:flex-start;gap:10px;max-width:100%;padding:6px 14px 6px 6px;border-radius:999px;background:rgba(8,22,32,.55);border:1px solid rgba(0,245,255,.28);box-shadow:0 8px 28px rgba(0,0,0,.28),0 0 24px rgba(0,245,255,.1);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
      '#kv-jarvis-mascot{width:46px;height:46px;object-fit:contain;filter:drop-shadow(0 0 8px rgba(0,245,255,.45));flex:none}',
      '#kv-jarvis-name{font:700 14.5px Inter,system-ui,sans-serif;color:#e8fbff;letter-spacing:.01em;white-space:normal;overflow:hidden;line-height:1.25;max-width:min(420px,78vw);text-align:left}',
      '#kv-jarvis-chatwrap{min-height:0;display:flex;flex-direction:column;border-radius:18px;background:rgba(8,20,30,.38);border:1px solid rgba(180,230,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);overflow:hidden}',
      '#kv-jarvis-chathead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px 0;color:#b8f6ff;font:700 12px Inter,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase}',
      '#kv-jarvis-chat-toggle{display:none;min-height:28px;padding:0 10px;border-radius:999px;border:1px solid rgba(0,245,255,.28);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 12px Inter,system-ui,sans-serif}',
      '#kv-jarvis-chat{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px;scroll-behavior:smooth;-webkit-overflow-scrolling:touch;text-align:left}',
      '#kv-jarvis-chat .jv-msg{max-width:92%;padding:8px 11px;border-radius:14px;font:500 13.5px/1.4 Inter,system-ui,sans-serif;white-space:pre-wrap;word-break:break-word}',
      '#kv-jarvis-chat .jv-msg.me{align-self:flex-end;background:rgba(200,241,105,.16);border:1px solid rgba(200,241,105,.28);color:#f4ffe0}',
      '#kv-jarvis-chat .jv-msg.kv{align-self:flex-start;background:rgba(0,245,255,.1);border:1px solid rgba(0,245,255,.22);color:#e8fbff}',
      '#kv-jarvis-chat .jv-msg.live{opacity:.82;font-style:italic}',
      '#kv-jarvis-chat .jv-who{display:block;margin:0 0 3px;font:700 11px Inter,system-ui,sans-serif;opacity:.72}',
      '#kv-jarvis-orbwrap{position:relative;display:grid;place-items:center;background:transparent;border:0;box-shadow:none;overflow:visible;justify-self:center;align-self:center;cursor:pointer;touch-action:manipulation}',
      '#kv-jarvis-canvas{display:block;cursor:pointer;border:0;border-radius:0;outline:none;box-shadow:none;background:transparent!important;background-color:transparent!important;-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
      '#kv-jarvis-ripple{position:absolute;inset:12%;border-radius:50%;pointer-events:none;border:2px solid rgba(0,245,255,.0);opacity:0}',
      '#kv-jarvis-ripple.on{animation:kvJarvisRipple .55s ease-out}',
      '@keyframes kvJarvisRipple{0%{opacity:.85;transform:scale(.72);border-color:rgba(0,245,255,.8)}100%{opacity:0;transform:scale(1.18);border-color:rgba(0,245,255,0)}}',
      '#kv-jarvis-ring{position:absolute;inset:-10px;border-radius:50%;pointer-events:none;opacity:0;transition:opacity .2s}',
      '#kv-jarvis-ring.on{opacity:1}',
      '#kv-jarvis-ring svg{width:100%;height:100%;transform:rotate(-90deg)}',
      '#kv-jarvis-ring circle{fill:none;stroke-width:3.2;stroke-linecap:round}',
      '#kv-jarvis-ring .bg{stroke:rgba(255,255,255,.12)}',
      '#kv-jarvis-ring .fg{stroke:#00f5ff;filter:drop-shadow(0 0 6px #00f5ff)}',
      '#kv-jarvis-count{position:absolute;bottom:-6px;left:50%;transform:translateX(-50%);font:600 12px Inter,system-ui,sans-serif;color:#b8f6ff;letter-spacing:.04em;opacity:0}',
      '#kv-jarvis-count.on{opacity:1}',
      '#kv-jarvis-dock{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:100%;padding:10px 12px;border-radius:20px;background:rgba(6,16,24,.62);border:1px solid rgba(0,245,255,.18);box-shadow:0 -8px 30px rgba(0,0,0,.28);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}',
      '#kv-jarvis-status{margin:0;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(0,245,255,.28);font:600 13px Inter,system-ui,sans-serif;color:#d7fbff;max-width:100%}',
      '#kv-jarvis-caption{min-height:0;width:100%;margin:0;padding:0 6px;border:0;background:transparent;color:#f4fbff;font:500 14px/1.4 Inter,system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#kv-jarvis-tap{display:none;margin:0;color:#fbbf24;font:600 13px Inter,system-ui,sans-serif}',
      '#kv-jarvis-tap.on{display:block}',
      '#kv-jarvis-voices{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;width:100%;max-width:100%}',
      '#kv-jarvis-voices button{min-height:34px;padding:0 11px;border-radius:999px;border:1.5px solid rgba(0,245,255,.32);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 12.5px Inter,system-ui,sans-serif;white-space:nowrap}',
      '#kv-jarvis-voices button[aria-pressed=true]{background:#c8f169;color:#0b3a31;border-color:#c8f169}',
      '#kv-jarvis-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}',
      '#kv-jarvis-actions button{min-height:42px;padding:0 16px;border-radius:999px;border:1.5px solid rgba(0,245,255,.35);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 13.5px Inter,system-ui,sans-serif}',
      '#kv-jarvis-end{border-color:rgba(244,63,94,.55)!important;background:rgba(244,63,94,.16)!important}',
      '#kv-jarvis-help{width:100%;max-width:560px;margin:0;padding:10px 12px;border-radius:14px;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.45);color:#fff4d6;font:500 13.5px/1.45 Inter,system-ui,sans-serif;text-align:left;white-space:normal}',
      '#kv-jarvis-help[hidden],#kv-jarvis-type[hidden]{display:none!important}',
      '#kv-jarvis-help b{color:#fde68a}',
      '#kv-jarvis-type{display:flex;gap:6px;width:100%;max-width:560px;margin:0}',
      '#kv-jarvis-typein{flex:1;min-width:0;min-height:42px;padding:0 12px;border-radius:12px;border:1.5px solid rgba(0,245,255,.35);background:rgba(255,255,255,.08);color:#fff;font:500 16px Inter,system-ui,sans-serif}',
      '#kv-jarvis-type button{min-height:42px;padding:0 16px;border-radius:12px;border:0;background:#c8f169;color:#0b3a31;font:700 14px Inter,system-ui,sans-serif}',
      '#kv-jarvis-help,#kv-jarvis-type{flex:0 0 auto;width:100%}',
      '#kv-goi-pi,#kv-wake-btn{min-height:36px;padding:0 12px;border-radius:999px;border:1.5px solid rgba(230,245,200,.45);background:transparent;color:#fff;font:700 13px Inter,system-ui,sans-serif;white-space:nowrap;flex:none;z-index:6}',
      '#kv-goi-pi[aria-pressed=true],#kv-wake-btn[aria-pressed=true]{background:#c8f169;color:#0b3a31;border-color:#c8f169}',
      '#kv-mini-orb,#kv-jarvis-mini{position:fixed;right:max(14px,env(safe-area-inset-right,0px));bottom:calc(154px + env(safe-area-inset-bottom,0px));z-index:48;width:72px;height:72px;padding:0;border:0;border-radius:50%;background:transparent;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;filter:drop-shadow(0 0 12px rgba(0,245,255,.55));pointer-events:auto}',
      '#kv-mini-orb[hidden],#kv-jarvis-mini[hidden]{display:none!important}',
      '#kv-mini-orb canvas,#kv-jarvis-mini canvas{display:block;width:72px;height:72px;pointer-events:none}',
      '@media(min-width:960px){#kv-mini-orb,#kv-jarvis-mini{bottom:108px;right:24px}}',
      '@media (orientation:landscape){',
      '#kv-jarvis-stage{grid-template-columns:minmax(220px,26%) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;grid-template-areas:"who orb" "chat orb" "dock dock"}',
      '#kv-jarvis-who{grid-area:who;justify-self:stretch;align-self:start;width:100%}',
      '#kv-jarvis-name{max-width:none}',
      '#kv-jarvis-chatwrap{grid-area:chat}',
      '#kv-jarvis-orbwrap{grid-area:orb}',
      '#kv-jarvis-dock{grid-area:dock;flex-direction:row;flex-wrap:wrap;align-items:center}',
      '#kv-jarvis-caption{flex:1 1 160px;text-align:left;white-space:nowrap}',
      '#kv-jarvis-voices{flex:1 1 380px}',
      '#kv-jarvis-voices button{min-height:32px;padding:0 9px;font-size:12px}',
      '}',
      '@media (orientation:portrait){',
      '#kv-jarvis-stage{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1.15fr) minmax(92px,.55fr) auto;grid-template-areas:"who" "orb" "chat" "dock"}',
      '#kv-jarvis-who{grid-area:who;justify-self:start}',
      '#kv-jarvis-orbwrap{grid-area:orb}',
      '#kv-jarvis-chatwrap{grid-area:chat}',
      '#kv-jarvis-dock{grid-area:dock}',
      '#kv-jarvis-chat-toggle{display:inline-flex;align-items:center}',
      '#kv-jarvis-overlay.chat-collapsed #kv-jarvis-chat{display:none}',
      '#kv-jarvis-overlay.chat-collapsed #kv-jarvis-stage{grid-template-rows:auto minmax(0,1.35fr) auto auto}',
      '}',
      '@media (orientation:landscape) and (max-height:480px){',
      '#kv-jarvis-stage{grid-template-columns:minmax(180px,24%) minmax(0,1fr);gap:8px}',
      '#kv-jarvis-dock{padding:8px 10px;gap:6px}',
      '#kv-jarvis-mascot{width:36px;height:36px}',
      '#kv-jarvis-caption{font-size:13px}',
      '}',
      '@media (orientation:portrait) and (max-width:430px){',
      '#kv-jarvis-voices button{padding:0 9px;font-size:12px}',
      '#kv-jarvis-mascot{width:38px;height:38px}',
      '#kv-jarvis-name{font-size:13px}',
      '#kv-jarvis-chat .jv-msg{font-size:13px}',
      '}',
      '@media (min-width:1100px) and (orientation:landscape){#kv-jarvis-mascot{width:52px;height:52px}#kv-jarvis-name{font-size:15.5px}}'
    ].join('');
    document.head.appendChild(css);
  }

  function flashRipple() {
    var el = $('kv-jarvis-ripple');
    if (!el) return;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    S.rippleAt = now();
  }

  function ensureDom() {
    injectCss();
    var ov = $('kv-jarvis-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'kv-jarvis-overlay';
    ov.setAttribute('data-kv-ov', 'kv-jarvis-ov');
    ov.hidden = true;
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Phiên nói chuyện với Kiến Vàng');
    ov.innerHTML = '<div id="kv-jarvis-stage">' +
      '<div id="kv-jarvis-who"><img id="kv-jarvis-mascot" src="icons/b07.webp" alt=""><span id="kv-jarvis-name">Kiến Vàng</span></div>' +
      '<div id="kv-jarvis-chatwrap">' +
      '<div id="kv-jarvis-chathead"><span>Hội thoại trực tiếp</span><button type="button" id="kv-jarvis-chat-toggle" aria-expanded="true">Thu gọn</button></div>' +
      '<div id="kv-jarvis-chat" role="log" aria-live="polite" aria-relevant="additions"></div></div>' +
      '<div id="kv-jarvis-orbwrap">' +
      '<div id="kv-jarvis-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="56"></circle><circle class="fg" id="kv-jarvis-ringfg" cx="60" cy="60" r="56" stroke-dasharray="351.86" stroke-dashoffset="351.86"></circle></svg></div>' +
      '<canvas id="kv-jarvis-canvas" width="280" height="280" aria-label="Quả cầu hologram"></canvas>' +
      '<div id="kv-jarvis-ripple" aria-hidden="true"></div>' +
      '<div id="kv-jarvis-count"></div></div>' +
      '<div id="kv-jarvis-dock">' +
      '<p id="kv-jarvis-status">🎙️ Đang nghe… (ngừng 3 giây để gửi)</p>' +
      '<p id="kv-jarvis-tap">Chạm quả cầu để nói tiếp</p>' +
      '<p id="kv-jarvis-caption" aria-live="polite">Bạn nói đi, em đang nghe.</p>' +
      '<div id="kv-jarvis-help" role="status" hidden></div>' +
      '<form id="kv-jarvis-type" hidden autocomplete="off"><input id="kv-jarvis-typein" type="text" enterkeyhint="send" placeholder="Gõ chữ để nói với em" aria-label="Gõ chữ để nói"><button type="submit">Gửi</button></form>' +
      '<div id="kv-jarvis-voices" role="group" aria-label="Giọng nói"></div>' +
      '<div id="kv-jarvis-actions">' +
      '<button type="button" id="kv-jarvis-kb">⌨️ Gõ chữ</button>' +
      '<button type="button" id="kv-jarvis-mute">🔊 Đang bật tiếng</button>' +
      '<button type="button" id="kv-jarvis-end">⏹ Kết thúc phiên nói chuyện</button>' +
      '</div></div></div>';
    document.body.appendChild(ov);
    S.canvas = $('kv-jarvis-canvas');
    S.canvas.style.background = 'transparent';
    S.canvas.style.backgroundColor = 'transparent';
    S.canvas.style.border = '0';
    S.canvas.style.boxShadow = 'none';
    S.canvas.style.borderRadius = '0';
    S.canvas.style.touchAction = 'manipulation';
    S.canvas.style.cursor = 'pointer';
    S.ctx = S.canvas.getContext('2d', { alpha: true });
    function overlayControl(el) {
      return !!(el && el.closest && el.closest('button, a, input, textarea, select, canvas, [data-mcg], #kv-jarvis-chat, #kv-jarvis-chatwrap, #kv-jarvis-dock, #kv-jarvis-orbwrap'));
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
    $('kv-jarvis-kb').addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var f = $('kv-jarvis-type');
      showType(!!(f && f.hidden), true);
    });
    $('kv-jarvis-type').addEventListener('submit', function (e) {
      e.preventDefault(); e.stopPropagation();
      var inp = $('kv-jarvis-typein');
      var t = inp ? String(inp.value || '').trim() : '';
      if (!t) return;
      inp.value = '';
      try { inp.blur(); } catch (err) {}
      sendText(t);
    });
    $('kv-jarvis-voices').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mcg]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      pickVoice(b.getAttribute('data-mcg'));
    });
    fillVoices();
    function tapOrb(e) {
      e.preventDefault();
      e.stopPropagation();
      flashRipple();
      onOrbTap();
    }
    S.canvas.addEventListener('click', tapOrb);
    var wrap = $('kv-jarvis-orbwrap');
    if (wrap) wrap.addEventListener('click', function (e) {
      if (e.target === S.canvas) return;
      tapOrb(e);
    });
    var tog = $('kv-jarvis-chat-toggle');
    if (tog) tog.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var collapsed = ov.classList.toggle('chat-collapsed');
      tog.setAttribute('aria-expanded', String(!collapsed));
      tog.textContent = collapsed ? 'Mở hội thoại' : 'Thu gọn';
      resizeCanvas();
    });
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', function () { setTimeout(resizeCanvas, 80); });
    if (typeof ResizeObserver === 'function') {
      try {
        var ro = new ResizeObserver(function () { resizeCanvas(); });
        if (wrap) ro.observe(wrap);
        ro.observe(ov);
      } catch (e) {}
    }
    return ov;
  }

  function homeBlocked() {
    var login = document.getElementById('fb-login');
    if (login) return true;
    var gate = document.getElementById('gate');
    if (gate && !gate.hidden) return true;
    var sleep = document.getElementById('hp-sleep-screen');
    if (sleep && !sleep.hidden) return true;
    return false;
  }

  function bindWakeBtn(btn) {
    if (!btn || btn.dataset.kvBound === '1') return;
    btn.dataset.kvBound = '1';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      unlockAudio();
      setWakeEnabled(!S.wakeOn, true);
    });
  }

  function bindMiniBtn(mini) {
    if (!mini || mini.dataset.kvBound === '1') return;
    mini.dataset.kvBound = '1';
    mini.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      S.tapAt = now();
      unlockAudio();
      launchFromHome();
    });
  }

  function ensureHomeUi() {
    injectCss();
    var top = document.querySelector('header.top');
    var btn = document.getElementById('kv-goi-pi') || document.getElementById('kv-wake-btn');
    if (top && !btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'kv-goi-pi';
      btn.setAttribute('data-kv-wake', 'kv-wake-btn');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', 'Gọi Pi');
      btn.textContent = '🎙 Gọi Pi';
      var gear = document.getElementById('set-open');
      if (gear && gear.parentNode === top) top.insertBefore(btn, gear);
      else top.appendChild(btn);
    }
    if (btn) {
      if (!btn.id) btn.id = 'kv-goi-pi';
      btn.hidden = false;
      btn.style.display = '';
      btn.style.visibility = 'visible';
      btn.style.pointerEvents = 'auto';
      bindWakeBtn(btn);
    }
    var mini = document.getElementById('kv-mini-orb') || document.getElementById('kv-jarvis-mini');
    if (!mini) {
      mini = document.createElement('button');
      mini.type = 'button';
      mini.id = 'kv-mini-orb';
      mini.setAttribute('data-kv-mini', 'kv-jarvis-mini');
      mini.setAttribute('aria-label', 'Mở quả cầu J.A.R.V.I.S.');
      mini.innerHTML = '<canvas id="kv-mini-canvas" width="72" height="72"></canvas>';
      document.body.appendChild(mini);
    }
    bindMiniBtn(mini);
    S.mini = document.getElementById('kv-mini-canvas') || (mini && mini.querySelector('canvas'));
    if (S.mini && !S.mini.id) S.mini.id = 'kv-mini-canvas';
    try { S.miniCtx = S.mini && S.mini.getContext('2d', { alpha: true }); } catch (e) { S.miniCtx = null; }
    syncHomeUi();
    resizeMini();
    startDraw();
  }

  function syncHomeUi() {
    var btn = document.getElementById('kv-goi-pi') || document.getElementById('kv-wake-btn');
    if (btn) {
      btn.hidden = false;
      btn.setAttribute('aria-pressed', String(!!S.wakeOn));
      btn.textContent = S.wakeOn ? '🎙 Gọi Pi · đang nghe' : '🎙 Gọi Pi';
    }
    var mini = document.getElementById('kv-mini-orb') || document.getElementById('kv-jarvis-mini');
    if (mini) {
      var hide = !!(S.active || homeBlocked());
      mini.hidden = hide;
      mini.style.pointerEvents = hide ? 'none' : 'auto';
      if (!hide) {
        mini.style.display = 'block';
        mini.style.visibility = 'visible';
        mini.style.opacity = '1';
      }
    }
  }

  function refreshHomeUi() {
    try { ensureHomeUi(); } catch (e) {}
    try { syncHomeUi(); } catch (e2) {}
    try { startDraw(); } catch (e3) {}
  }

  function orbCssSize() {
    var w = window.innerWidth || 390;
    var h = window.innerHeight || 844;
    var landscape = w > h;
    var size;
    if (landscape) {
      var left = Math.max(180, Math.min(w * 0.26, 360));
      var dock = h <= 480 ? 108 : 128;
      var availW = w - left - 48;
      var availH = h - dock - 28;
      size = Math.floor(Math.min(availW, availH) * 0.9);
      size = Math.max(240, Math.min(440, size));
      if (w >= 1100 && h >= 700) size = Math.max(380, Math.min(440, size));
    } else {
      size = Math.floor(Math.min(w - 36, h * 0.38));
      size = Math.max(260, Math.min(300, size));
      if (w >= 768) size = Math.max(300, Math.min(380, Math.floor(Math.min(w * 0.46, h * 0.4))));
    }
    return size;
  }

  function resizeCanvas() {
    if (!S.canvas) return;
    var wrap = $('kv-jarvis-orbwrap');
    var measured = 0;
    try {
      if (wrap) measured = Math.floor(Math.min(wrap.clientWidth || 0, wrap.clientHeight || 0));
    } catch (e) {}
    S.cssSize = orbCssSize();
    if (measured >= 180) S.cssSize = Math.max(S.cssSize, Math.min(measured, 440));
    if (!S.cssSize || S.cssSize < 180) S.cssSize = 250;
    S.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    S.canvas.style.width = S.cssSize + 'px';
    S.canvas.style.height = S.cssSize + 'px';
    var bw = Math.max(2, Math.round(S.cssSize * S.dpr));
    var bh = Math.max(2, Math.round(S.cssSize * S.dpr));
    if (S.canvas.width !== bw || S.canvas.height !== bh) {
      S.canvas.width = bw;
      S.canvas.height = bh;
      S.ctx = S.canvas.getContext('2d', { alpha: true });
    }
    if (wrap) {
      wrap.style.width = S.cssSize + 'px';
      wrap.style.height = S.cssSize + 'px';
    }
  }

  function resizeMini() {
    if (!S.mini) return;
    S.miniSize = 72;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    S.mini.style.width = S.miniSize + 'px';
    S.mini.style.height = S.miniSize + 'px';
    var bw = Math.max(2, Math.round(S.miniSize * dpr));
    if (S.mini.width !== bw || S.mini.height !== bw) {
      S.mini.width = bw;
      S.mini.height = bw;
      S.miniCtx = S.mini.getContext('2d', { alpha: true });
    }
  }

  function setStatus(text) {
    var el = $('kv-jarvis-status');
    if (el) el.textContent = text;
  }
  function setCaption(text) {
    var el = $('kv-jarvis-caption');
    if (el) el.textContent = text || '';
    renderChat(text);
  }
  function chatLog() {
    try {
      var H = host();
      if (H && typeof H.chatLog === 'function') return H.chatLog() || [];
    } catch (e) {}
    return [];
  }
  function renderChat(live) {
    var box = $('kv-jarvis-chat');
    if (!box) return;
    var info = agentInfo();
    var addr = addressing();
    var meName = addr.Goi || addr.goi || addr.Xung || 'Bạn';
    var kvName = info.name || 'Trợ lý';
    var rows = chatLog();
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var m = rows[i] || {};
      var mine = m.who === 'me';
      var t = String(m.t || '').trim();
      if (!t) continue;
      html += '<div class="jv-msg ' + (mine ? 'me' : 'kv') + '"><span class="jv-who">' +
        (mine ? meName : kvName) + '</span>' + escapeHtml(t) + '</div>';
    }
    var liveText = String(live || '').trim();
    var last = rows.length ? String((rows[rows.length - 1] || {}).t || '').trim() : '';
    if (liveText && liveText !== last && S.phase === 'listening') {
      html += '<div class="jv-msg me live"><span class="jv-who">' + meName + '</span>' + escapeHtml(liveText) + '</div>';
    }
    box.innerHTML = html || '<div class="jv-msg kv"><span class="jv-who">' + kvName + '</span>Phiên nói chuyện đã sẵn sàng.</div>';
    box.scrollTop = box.scrollHeight;
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function setTap(on) {
    S.needTap = !!on;
    var el = $('kv-jarvis-tap');
    if (el) el.classList.toggle('on', !!on);
  }
  function syncAgentBadge() {
    var info = agentInfo();
    var name = $('kv-jarvis-name');
    var img = $('kv-jarvis-mascot');
    var ov = $('kv-jarvis-overlay');
    if (name) name.textContent = info.label || info.name || 'Kiến Vàng';
    if (img) {
      img.src = info.img || 'icons/b07.webp';
      img.alt = info.name || '';
    }
    if (ov) ov.setAttribute('aria-label', 'Phiên nói chuyện với ' + (info.name || 'Kiến Vàng'));
    var canvas = $('kv-jarvis-canvas');
    if (canvas) canvas.setAttribute('aria-label', 'Quả cầu ' + (info.name || 'Kiến Vàng'));
  }
  function setPhase(phase) {
    S.phase = phase;
    if (!S.history.length || S.history[S.history.length - 1] !== phase) S.history.push(phase);
    if (phase === 'thinking') S.thinkAt = now();
    var ov = $('kv-jarvis-overlay');
    if (ov) ov.setAttribute('data-phase', phase);
    var nm = agentInfo().name || 'Kiến Vàng';
    if (phase === 'listening') setStatus('🎙️ Đang nghe… (ngừng 3 giây để gửi)');
    else if (phase === 'thinking') setStatus('✨ ' + nm + ' đang suy nghĩ…');
    else if (phase === 'speaking') setStatus('🔊 ' + nm + ' đang trả lời… (chạm quả cầu để ngắt lời)');
    else if (phase === 'paused') setStatus('🎙️ Chạm quả cầu để nói tiếp');
    else if (phase === 'idle') setStatus('🎙️ Chạm quả cầu hoặc gọi Pi để nói');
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
    S.time = null;
    try { if (S.audioCtx && S.audioCtx.state !== 'closed') S.audioCtx.close(); } catch (e) {}
    S.audioCtx = null;
  }

  function startAnalyser() {
    if (exclusiveMic()) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    stopAnalyser();
    S.usedGum = true;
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
        S.time = new Uint8Array(an.fftSize);
      } catch (e) {
        var tracks = stream.getTracks();
        for (var j = 0; j < tracks.length; j++) try { tracks[j].stop(); } catch (e2) {}
      }
    }).catch(function () {});
  }

  function analyserLevel() {
    if (!S.analyser) return 0;
    try {
      var rms = 0;
      if (S.time) {
        S.analyser.getByteTimeDomainData(S.time);
        var acc = 0;
        for (var i = 0; i < S.time.length; i++) {
          var v = (S.time[i] - 128) / 128;
          acc += v * v;
        }
        rms = Math.sqrt(acc / S.time.length);
      }
      var spec = 0;
      if (S.freq) {
        S.analyser.getByteFrequencyData(S.freq);
        var sum = 0;
        for (var k = 0; k < S.freq.length; k++) sum += S.freq[k];
        spec = (sum / S.freq.length) / 90;
      }
      return Math.min(1, Math.max(rms * 2.4, spec));
    } catch (e) { return 0; }
  }

  function stopRec() {
    S.recOn = false;
    if (S.recDelay) { clearTimeout(S.recDelay); S.recDelay = 0; }
    var rec = S.rec;
    S.rec = null;
    if (!rec) return;
    try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.onspeechstart = null; rec.onsoundstart = null; rec.onspeechend = null; rec.onstart = null; } catch (e) {}
    try { rec.stop(); } catch (e) {}
    try { rec.abort(); } catch (e) {}
  }

  function SR() { return window.SpeechRecognition || window.webkitSpeechRecognition; }

  function foldVi(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isWakePhrase(text) {
    var t = foldVi(text);
    if (!t) return false;
    if (/^(hey |alo |ok |okay |goi |oi )?pi( oi| a| ah| nhe| e| o)?$/.test(t)) return true;
    if (/^(hey|alo|ok|okay|goi)\s+pi\b/.test(t) && t.length <= 18) return true;
    if (t === 'pi' || t.indexOf('pi oi') === 0 || t.indexOf('pi a') === 0) return true;
    return false;
  }

  function stripWake(text) {
    var raw = String(text || '').trim();
    var t = foldVi(raw);
    if (!isWakePhrase(t) && !/^(hey |alo |ok |okay |goi |oi )?pi\b/.test(t)) return raw;
    return raw.replace(/^(hey|alo|ok|okay|gọi|goi|ơi|oi)?\s*pi(\s*(ơi|oi|à|a|ah|nhé|nhe))?\s*/i, '').trim();
  }

  function rememberMicGrant() {
    try {
      if (localStorage.getItem(WAKE_KEY) == null) localStorage.setItem(WAKE_KEY, '1');
    } catch (e) {}
    if (wakePreferred()) S.wakeOn = true;
    syncHomeUi();
  }

  function wakePreferred() {
    try {
      var v = localStorage.getItem(WAKE_KEY);
      if (v === '0') return false;
      if (v === '1') return true;
    } catch (e) {}
    return !!S.wakeOn;
  }

  function setWakeEnabled(on, persist) {
    S.wakeOn = !!on;
    if (persist) {
      try { localStorage.setItem(WAKE_KEY, on ? '1' : '0'); } catch (e) {}
    }
    syncHomeUi();
    if (S.wakeOn && !S.active) startWake();
    else stopWake();
  }

  function stopWake() {
    S.wakeGen++;
    var rec = S.wakeRec;
    S.wakeRec = null;
    if (!rec) return;
    try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.onstart = null; } catch (e) {}
    try { rec.stop(); } catch (e) {}
    try { rec.abort(); } catch (e) {}
  }

  function handleWakeText(text) {
    var raw = String(text || '').trim();
    if (!raw) return false;
    var folded = foldVi(raw);
    var wake = isWakePhrase(raw) || (/^(hey |alo |ok |okay |goi |oi )?pi\b/.test(folded) && folded.length <= 24);
    if (!wake) return false;
    S.wakeHeard = true;
    stopWake();
    if (S.active) {
      var rest = stripWake(raw);
      setTap(false);
      resumeListen();
      if (rest) {
        S.finals = rest;
        S.interim = '';
        setCaption(rest);
        armSilence();
      }
      return true;
    }
    launchFromHome();
    return true;
  }

  function startWake() {
    if (!S.wakeOn || S.active || S.closing || homeBlocked()) return;
    var Ctor = SR();
    if (!Ctor) return;
    stopWake();
    try { hp() && hp().listenMic && hp().listenMic(); } catch (e) {}
    var gen = ++S.wakeGen;
    var rec;
    try { rec = new Ctor(); } catch (e) { return; }
    rec.lang = 'vi-VN';
    rec.continuous = !shortUtterance();
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    S.wakeRec = rec;
    rec.onresult = function (ev) {
      if (gen !== S.wakeGen || S.active) return;
      var said = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var bit = (r[0] && r[0].transcript) ? String(r[0].transcript) : '';
        if (bit) said += (said ? ' ' : '') + bit;
      }
      if (said) handleWakeText(said);
    };
    rec.onerror = function (ev) {
      if (gen !== S.wakeGen) return;
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        setWakeEnabled(false, true);
      }
    };
    rec.onend = function () {
      if (gen !== S.wakeGen) return;
      S.wakeRec = null;
      if (!S.wakeOn || S.active || S.closing) return;
      setTimeout(function () {
        if (gen !== S.wakeGen || !S.wakeOn || S.active) return;
        startWake();
      }, shortUtterance() ? 220 : 280);
    };
    try { rec.start(); } catch (e) {}
  }

  function startRec() {
    if (!S.active || S.closing) return;
    stopWake();
    var Ctor = SR();
    if (!Ctor) {
      micFail(inAppName() ? 'inapp' : 'nosr');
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
    rec.continuous = !shortUtterance();
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    S.rec = rec;
    rec.onstart = function () {
      if (gen !== S.recGen) return;
      S.recOn = true;
      S.recStarted = true;
      S.capErr = 0;
      try { localStorage.setItem('hp-mic-ok', '1'); } catch (e) {}
      rememberMicGrant();
      setTap(false);
      if (S.phase !== 'listening') setPhase('listening');
    };
    rec.onsoundstart = function () { if (gen === S.recGen) { heard(); bumpListen(0.55); } };
    rec.onspeechstart = function () { if (gen === S.recGen) { heard(); bumpListen(0.72); } };
    rec.onresult = function (ev) {
      if (gen !== S.recGen || !S.active || S.phase !== 'listening') return;
      heard();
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
      bumpListen(Math.min(1, 0.42 + got.length / 24));
      var live = transcript();
      if (live && isWakePhrase(live) && !S.finals.replace(live, '').trim()) {
        S.finals = '';
        S.interim = '';
        bumpListen(0.8);
        setCaption(Xung() + ' nói đi, em đang nghe.');
        return;
      }
      if (live) setCaption(live);
      armSilence();
    };
    rec.onerror = function (ev) {
      if (gen !== S.recGen) return;
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        if (S.recStarted || micGrantedBefore()) {
          // Máy đã từng nghe được: lỗi thường chỉ thoáng qua (iPhone đang phát tiếng). Dừng nhẹ như bản cũ, chạm quả cầu là nghe lại.
          setTap(true);
          setPhase('paused');
          setCaption(Xung() + ' chạm quả cầu để em nghe tiếp nhé.');
          return;
        }
        micFail(inAppName() ? 'inapp' : (err === 'not-allowed' ? 'denied' : 'service'));
        return;
      }
      if (err === 'audio-capture') {
        var talkingNow = false;
        try { talkingNow = !!(hp() && hp().speaking && hp().speaking()); } catch (e1) {}
        if (talkingNow || S.heardAny) return;
        S.capErr = (S.capErr || 0) + 1;
        if (S.capErr >= 4) { micFail('capture'); return; }
        return;
      }
      if (err === 'language-not-supported') { micFail('lang'); return; }
      if (err === 'network') {
        S.netErr = (S.netErr || 0) + 1;
        if (S.netErr >= 4 && !S.heardAny) { micFail('network'); return; }
        return;
      }
      if (err === 'aborted' || err === 'no-speech') return;
    };
    rec.onend = function () {
      if (gen !== S.recGen) return;
      S.recOn = false;
      S.rec = null;
      if (S.interim) {
        S.finals = (S.finals ? S.finals + ' ' : '') + S.interim;
        S.interim = '';
      }
      if (!S.active || S.closing || S.phase !== 'listening') return;
      setTimeout(function () {
        if (!S.active || S.closing || S.phase !== 'listening' || S.needTap) return;
        startRec();
      }, shortUtterance() ? 160 : 180);
    };
    try {
      rec.start();
      S.recOn = true;
      setPhase('listening');
      if (!S.heardAny && !S.quietTimer) armQuiet();
      startAnalyser();
    } catch (e) {
      S.recOn = false;
      setTap(true);
      setPhase('paused');
      if (inAppName()) micFail('inapp');
    }
  }

  /* ---- Micro trên máy từng người: báo rõ lý do, hướng dẫn, dự phòng gõ chữ ---- */
  var UA = navigator.userAgent || '';
  function inAppName() {
    if (/Zalo/i.test(UA)) return 'Zalo';
    if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(UA)) return 'Facebook';
    if (/Instagram/i.test(UA)) return 'Instagram';
    if (/Line\//i.test(UA)) return 'Line';
    if (/MicroMessenger/i.test(UA)) return 'WeChat';
    if (/TikTok|musical_ly|BytedanceWebview/i.test(UA)) return 'TikTok';
    if (/; wv\)/.test(UA)) return 'một ứng dụng khác';
    return '';
  }
  function isStandalone() {
    try { if (window.navigator.standalone) return true; } catch (e) {}
    try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true; } catch (e2) {}
    return false;
  }
  function browserHint() {
    return isIOS ? 'Safari' : 'Chrome';
  }
  function micHelpText(kind) {
    var X = Xung(), x = xung(), app = inAppName(), br = browserHint();
    if (kind === 'inapp') return X + ' đang mở app ngay trong <b>' + app + '</b>, nơi này không cho nghe giọng nói. ' + X + ' bấm nút <b>⋯</b> ở góc màn hình, chọn <b>Mở bằng trình duyệt</b> (' + br + '), đăng nhập rồi chạm quả cầu. Trong lúc này ' + x + ' gõ chữ bên dưới cũng được.';
    if (kind === 'nosr') return 'Trình duyệt này chưa nhận được giọng nói. ' + X + ' mở link app bằng <b>' + br + '</b>' + (isIOS ? ' trên iPhone' : '') + ' rồi chạm quả cầu. Trong lúc này ' + x + ' gõ chữ bên dưới cũng được.';
    if (kind === 'denied') return 'Micro đang bị chặn cho app. ' + (isIOS
      ? X + ' vào <b>Cài đặt</b> của iPhone, chọn <b>Safari</b> (hoặc mục Ứng dụng › Safari), mở <b>Micrô</b> và chọn <b>Hỏi</b> hoặc <b>Cho phép</b>. Nếu Safari có chữ <b>aA</b> trên thanh địa chỉ, chạm vào đó › Cài đặt trang web › Micrô › Cho phép.'
      : X + ' chạm biểu tượng ổ khóa cạnh địa chỉ trang, mở <b>Quyền</b> › <b>Micrô</b> › Cho phép.') + ' Xong ' + x + ' chạm quả cầu để thử lại.';
    if (kind === 'service') return isIOS
      ? 'iPhone đang tắt nhận giọng nói cho trình duyệt. ' + X + ' vào <b>Cài đặt › Cài đặt chung › Bàn phím</b>, bật <b>Đọc chính tả</b>; nếu vẫn chưa được thì bật thêm <b>Siri</b>. Xong ' + x + ' chạm quả cầu để thử lại.'
      : 'Trình duyệt đang tắt dịch vụ nhận giọng nói. ' + X + ' thử mở app bằng <b>Chrome</b> mới nhất rồi chạm quả cầu.';
    if (kind === 'capture') return 'Máy chưa lấy được micro. Có thể đang có cuộc gọi, hoặc app khác (Zalo, Messenger, ghi âm) giữ micro. ' + X + ' tắt app đó rồi chạm quả cầu để thử lại.';
    if (kind === 'network') return 'Nhận giọng nói cần mạng ổn định mà mạng đang chập chờn. ' + X + ' kiểm tra Wi‑Fi hoặc 4G rồi chạm quả cầu, hoặc gõ chữ bên dưới.';
    if (kind === 'lang') return 'Máy này chưa nhận được tiếng Việt bằng giọng nói. ' + X + ' gõ chữ bên dưới giúp em nhé.';
    if (kind === 'quiet') {
      var tips = ['Em chưa nghe thấy tiếng nào từ micro.'];
      if (app) tips.push(X + ' đang mở trong <b>' + app + '</b>: bấm <b>⋯</b> › Mở bằng trình duyệt (' + br + ').');
      else if (isIOS && isStandalone()) tips.push('Nếu ' + x + ' mở từ biểu tượng ngoài màn hình chính, thử mở link bằng <b>Safari</b>.');
      tips.push(isIOS ? 'Kiểm tra <b>Cài đặt › Cài đặt chung › Bàn phím › Đọc chính tả</b> đang bật, và Safari được dùng <b>Micrô</b>.' : 'Kiểm tra trình duyệt được dùng <b>Micrô</b>.');
      tips.push('Chạm quả cầu rồi nói to, rõ. Hoặc gõ chữ bên dưới.');
      return tips.join(' ');
    }
    return '';
  }
  function showHelp(kind) {
    var el = $('kv-jarvis-help');
    if (!el) return;
    var t = kind ? micHelpText(kind) : '';
    S.helpKind = t ? kind : '';
    el.innerHTML = t;
    el.hidden = !t;
  }
  function showType(on, focus) {
    var f = $('kv-jarvis-type');
    if (!f) return;
    f.hidden = !on;
    if (on && focus) { var i = $('kv-jarvis-typein'); if (i) try { i.focus(); } catch (e) {} }
  }
  function micFail(kind) {
    S.micBroken = true;
    clearQuiet();
    stopRec();
    stopAnalyser();
    setTap(true);
    setPhase('paused');
    setCaption(kind === 'denied' ? 'Micro đang bị chặn.' : kind === 'service' ? 'Máy đang tắt nhận giọng nói.' : kind === 'nosr' || kind === 'inapp' ? 'Trình duyệt này chưa nghe được giọng nói.' : 'Chưa nghe được micro.');
    showHelp(kind);
    showType(true, false);
  }
  function clearQuiet() { if (S.quietTimer) { clearTimeout(S.quietTimer); S.quietTimer = 0; } }
  function armQuiet() {
    clearQuiet();
    S.quietTimer = setTimeout(function () {
      S.quietTimer = 0;
      if (!S.active || S.closing || S.phase !== 'listening' || S.heardAny || S.recStarted || transcript()) return;
      showHelp('quiet');
      showType(true, false);
    }, 9000);
  }
  function heard() {
    S.heardAny = true;
    S.netErr = 0;
    clearQuiet();
    if (S.helpKind === 'quiet' || S.helpKind === 'network') showHelp('');
  }
  function checkMicPermission() {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return;
      navigator.permissions.query({ name: 'microphone' }).then(function (st) {
        if (st && st.state === 'denied' && S.active && !S.closing && !S.recStarted && !micGrantedBefore()) { showHelp('denied'); showType(true, false); }
      }).catch(function () {});
    } catch (e) {}
  }
  function micGrantedBefore() {
    try { return localStorage.getItem(WAKE_KEY) != null || localStorage.getItem('hp-mic-ok') === '1'; } catch (e) { return false; }
  }
  function sendText(text) {
    if (!S.active || S.closing) return;
    clearSilence();
    clearQuiet();
    stopRec();
    stopAnalyser();
    S.finals = '';
    S.interim = '';
    dispatchText(text);
  }

  function startListenSoon() {
    if (S.recDelay) { clearTimeout(S.recDelay); S.recDelay = 0; }
    if (S.micBroken) { setTap(true); setPhase('paused'); showType(true, false); setCaption(Xung() + ' gõ tiếp bên dưới, hoặc chạm quả cầu để thử micro lại.'); return; }
    var wait = exclusiveMic() ? 260 : 0;
    // Máy chưa từng cho phép micro: bật nghe ngay trong lần chạm để iPhone hiện hộp hỏi quyền.
    if (wait && now() - (S.tapAt || 0) < 900 && !micGrantedBefore()) wait = 0;
    if (!wait) { startRec(); return; }
    S.recDelay = setTimeout(function () {
      S.recDelay = 0;
      if (S.active && !S.closing) startRec();
    }, wait);
  }

  function resumeListen() {
    if (!S.active || S.closing) return;
    S.finals = '';
    S.interim = '';
    clearSilence();
    setCaption(Xung() + ' nói tiếp đi, em đang nghe.');
    setTap(false);
    setPhase('listening');
    startListenSoon();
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
    renderChat();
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
    dispatchText(text);
  }

  function dispatchText(text) {
    setCaption(text);
    setPhase('thinking');
    setTimeout(function () { renderChat(); }, 0);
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
    S.tapAt = now();
    if (S.micBroken) {
      S.micBroken = false;
      S.netErr = 0;
      S.heardAny = false;
      showHelp('');
    }
    unlockAudio();
    if (!S.active) {
      launchFromHome();
      return;
    }
    var talking = false;
    try { talking = !!(hp() && hp().speaking && hp().speaking()); } catch (e) {}
    if (S.phase === 'speaking' || talking) {
      try { hp() && hp().stop && hp().stop(); } catch (e) {}
      resumeListen();
      return;
    }
    if (S.phase === 'listening') {
      if (transcript()) {
        commitUtterance();
        return;
      }
      S.finals = '';
      S.interim = '';
      clearSilence();
      startListenSoon();
      return;
    }
    if (S.needTap || S.phase === 'paused' || S.phase === 'idle' || S.phase === 'thinking') {
      setTap(false);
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
        try { window.HPX && HPX.stopTaskChime && HPX.stopTaskChime(); } catch (e) {}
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
    clearQuiet();
    clearTimeout(S.replyWait);
    clearTimeout(S.speakWatch);
    stopRec();
    stopAnalyser();
    try { hp() && hp().stop && hp().stop(); } catch (e) {}
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
  }

  function hideOverlay() {
    var ov = $('kv-jarvis-overlay');
    if (ov) ov.hidden = true;
    syncHomeUi();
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
    if (wakePreferred()) {
      S.wakeOn = true;
      setTimeout(startWake, 280);
    }
    syncHomeUi();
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

  function listenLevel(t) {
    var live = analyserLevel();
    var wave = 0.22 + 0.16 * Math.abs(Math.sin(t * 5.4)) + 0.1 * Math.abs(Math.sin(t * 9.1));
    if (now() - S.lastVoiceAt < 220) wave = Math.max(wave, 0.55 + 0.3 * Math.abs(Math.sin(t * 11)));
    var decay = (now() - S.lastVoiceAt) < 180 ? S.listenEnergy : S.listenEnergy * 0.9;
    S.listenEnergy = Math.max(0.16, decay);
    return Math.max(S.listenEnergy, live, wave);
  }

  function spring(cur, target, k, dt) {
    return cur + (target - cur) * (1 - Math.exp(-k * dt));
  }

  function fibNodes() {
    if (S.nodes) return S.nodes;
    var N = 168;
    var ga = Math.PI * (3 - Math.sqrt(5));
    var out = [];
    for (var i = 0; i < N; i++) {
      var y = 1 - (i / (N - 1)) * 2;
      var r = Math.sqrt(Math.max(0, 1 - y * y));
      var th = ga * i;
      out.push({ x: Math.cos(th) * r, y: y, z: Math.sin(th) * r, i: i });
    }
    S.nodes = out;
    return out;
  }

  function rot3(p, rx, ry) {
    var cy = Math.cos(ry), sy = Math.sin(ry);
    var x1 = p.x * cy + p.z * sy;
    var z1 = -p.x * sy + p.z * cy;
    var cx = Math.cos(rx), sx = Math.sin(rx);
    return { x: x1, y: p.y * cx - z1 * sx, z: p.y * sx + z1 * cx };
  }

  function project(p, R) {
    var f = 2.55 / (2.55 - p.z);
    return { x: p.x * R * f, y: p.y * R * f, s: f, z: p.z };
  }

  function hsla(h, s, l, a) {
    return 'hsla(' + ((h % 360) + 360) % 360 + ',' + s + '%,' + l + '%,' + a + ')';
  }

  function phasePalette(phase, hue) {
    if (phase === 'thinking') return { h1: 42 + hue, h2: 28 + hue, h3: 18 + hue, sat: 92 };
    if (phase === 'speaking') return { h1: 48 + hue, h2: 186 + hue, h3: 312 + hue, sat: 90 };
    if (phase === 'listening') return { h1: 188 + hue, h2: 214 + hue, h3: 268 + hue, sat: 94 };
    return { h1: 190 + hue, h2: 250 + hue, h3: 42 + hue, sat: 80 };
  }

  function strokeClosed(ctx, pts) {
    if (!pts.length) return;
    var n = pts.length;
    ctx.beginPath();
    ctx.moveTo((pts[n - 1].x + pts[0].x) * 0.5, (pts[n - 1].y + pts[0].y) * 0.5);
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      var q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) * 0.5, (p.y + q.y) * 0.5);
    }
    ctx.closePath();
  }

  function plasmaPts(count, radius, t, energy, seed, cadence) {
    var pts = [];
    for (var i = 0; i < count; i++) {
      var a = (i / count) * Math.PI * 2;
      var w = Math.sin(a * 3 + t * (1.15 + seed * 0.22) + seed) * (0.045 + energy * 0.09);
      w += Math.sin(a * 5 - t * (1.7 + seed * 0.18) + seed * 1.7) * (0.028 + energy * 0.06);
      w += Math.sin(a * 8 + t * (2.4 + cadence) + seed) * (0.016 + energy * 0.05);
      w += Math.sin(t * (3.1 + cadence * 2) + seed) * energy * 0.035;
      var rr = radius * (1 + w);
      pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr });
    }
    return pts;
  }

  function drawHudRing(ctx, radius, t, speed, dir, energy, pal, segs, ticks) {
    var rot = t * speed * dir;
    ctx.save();
    ctx.rotate(rot);
    ctx.lineCap = 'round';
    for (var s = 0; s < segs; s++) {
      var a0 = (s / segs) * Math.PI * 2 + 0.08;
      var a1 = a0 + (Math.PI * 2 / segs) * 0.62;
      ctx.beginPath();
      ctx.arc(0, 0, radius, a0, a1);
      ctx.strokeStyle = hsla(s % 2 ? pal.h1 : pal.h2, pal.sat, 62, 0.28 + energy * 0.5);
      ctx.lineWidth = 1.15 + energy * 0.7;
      ctx.stroke();
    }
    if (ticks) {
      for (var i = 0; i < ticks; i++) {
        var ang = (i / ticks) * Math.PI * 2;
        var inner = radius - (i % 6 === 0 ? 7 : 3.4);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        ctx.lineTo(Math.cos(ang) * radius, Math.sin(ang) * radius);
        ctx.strokeStyle = hsla(pal.h1, 80, 72, i % 6 === 0 ? 0.55 : 0.22);
        ctx.lineWidth = i % 6 === 0 ? 1.2 : 0.7;
        ctx.stroke();
      }
    }
    var dots = 5;
    for (var d = 0; d < dots; d++) {
      var da = (d / dots) * Math.PI * 2 + t * 0.4;
      ctx.beginPath();
      ctx.fillStyle = hsla(pal.h3, 95, 70, 0.7 + energy * 0.25);
      ctx.arc(Math.cos(da) * radius, Math.sin(da) * radius, 1.7 + energy * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function paintOrb(ctx, canvas, css, dpr, phase, t, dt) {
    if (!ctx || !canvas || !css) return;
    var raw = 0.16;
    if (phase === 'listening') raw = listenLevel(t);
    else if (phase === 'thinking') raw = 0.48 + 0.16 * Math.sin(t * 3.2);
    else if (phase === 'speaking') {
      var cadence = 0.55 + 0.45 * Math.abs(Math.sin(t * 7.4) * Math.sin(t * 3.1));
      raw = Math.max(speakLevel(), 0.28 + cadence * 0.42);
    } else raw = 0.18 + 0.08 * Math.sin(t * 1.6);

    var vis = S.vis;
    vis.energy = spring(vis.energy, raw, 7.2, dt);
    vis.breath = spring(vis.breath, 0.18 + vis.energy * 0.55 + 0.08 * Math.sin(t * 1.35), 4.4, dt);
    var hueTarget = phase === 'thinking' ? 18 : phase === 'speaking' ? 8 * Math.sin(t * 0.7) : phase === 'listening' ? -6 : 0;
    vis.hueShift = spring(vis.hueShift, hueTarget, 3.2, dt);
    vis.rotX = spring(vis.rotX, 0.34 + 0.08 * Math.sin(t * 0.37), 2.4, dt);
    var spin = phase === 'thinking' ? 0.95 : phase === 'listening' ? 0.46 + vis.energy * 0.55 : phase === 'speaking' ? 0.38 + vis.energy * 0.3 : 0.22;
    vis.rotY += spin * dt;
    vis.ringSpeed = spring(vis.ringSpeed, phase === 'thinking' ? 1.15 : phase === 'speaking' ? 0.72 : phase === 'listening' ? 0.58 : 0.34, 3.6, dt);

    var energy = vis.energy;
    var pal = phasePalette(phase, vis.hueShift);
    var maxR = css * 0.5 * 0.90;
    var R = Math.min(css * 0.205 * (1 + vis.breath * 0.18), maxR * 0.42);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, css, css);
    ctx.save();
    ctx.translate(css / 2, css / 2);
    ctx.beginPath();
    ctx.arc(0, 0, maxR, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';

    var auraR = Math.min(R * (2.35 + vis.breath * 0.35), maxR);
    var aura = ctx.createRadialGradient(0, 0, R * 0.08, 0, 0, auraR);
    aura.addColorStop(0, hsla(pal.h1, pal.sat, 62, 0.34 + energy * 0.22));
    aura.addColorStop(0.28, hsla(pal.h2, pal.sat, 52, 0.18 + energy * 0.12));
    aura.addColorStop(0.58, hsla(pal.h3, 80, 48, 0.08 + energy * 0.08));
    aura.addColorStop(0.82, hsla(pal.h3, 70, 40, 0.02));
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    var nodes = fibNodes();
    var proj = [];
    for (var i = 0; i < nodes.length; i++) {
      var rp = rot3(nodes[i], vis.rotX, vis.rotY);
      var pr = project(rp, R * 1.02);
      pr.i = i;
      proj.push(pr);
    }
    proj.sort(function (a, b) { return a.z - b.z; });

    ctx.lineWidth = 0.7;
    for (var c = 0; c < proj.length; c += 3) {
      var aN = proj[c];
      if (aN.z < -0.15) continue;
      var bN = proj[(c + 7) % proj.length];
      var dx = aN.x - bN.x, dy = aN.y - bN.y;
      if (dx * dx + dy * dy > (R * 0.55) * (R * 0.55)) continue;
      ctx.beginPath();
      ctx.moveTo(aN.x, aN.y);
      ctx.lineTo(bN.x, bN.y);
      ctx.strokeStyle = hsla(pal.h1, 90, 70, 0.08 + energy * 0.16);
      ctx.stroke();
    }

    for (var n = 0; n < proj.length; n++) {
      var p = proj[n];
      var depth = (p.z + 1) * 0.5;
      var spark = energy > 0.55 && (n % 11 === 0) ? energy * 2.4 : 0;
      var rad = (0.85 + depth * 1.55 + energy * 0.7 + spark) * p.s;
      var alpha = 0.18 + depth * 0.62 + energy * 0.2;
      ctx.beginPath();
      ctx.fillStyle = hsla(n % 5 === 0 ? pal.h3 : pal.h1, 96, 68 + depth * 18, alpha);
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    var shells = phase === 'thinking' ? 4 : 3;
    var samples = 112;
    for (var sh = 0; sh < shells; sh++) {
      var cad = phase === 'speaking' ? 0.8 : phase === 'listening' ? 0.55 : 0.2;
      var pts = plasmaPts(samples, R * (1.08 + sh * 0.11), t, energy, sh + 1, cad);
      strokeClosed(ctx, pts);
      ctx.strokeStyle = hsla(sh % 2 ? pal.h2 : pal.h1, pal.sat, 64, 0.22 + energy * 0.38);
      ctx.lineWidth = 1.15 + energy * 1.15;
      ctx.stroke();
    }

    var ringTight = phase === 'thinking' ? 0.92 : 1;
    drawHudRing(ctx, Math.min(R * 1.42 * ringTight, maxR * 0.78), t, vis.ringSpeed, 1, energy, pal, 7, 48);
    drawHudRing(ctx, Math.min(R * 1.62 * ringTight, maxR * 0.86), t, vis.ringSpeed * 0.72, -1, energy, pal, 5, 36);
    drawHudRing(ctx, Math.min(R * 1.84 * ringTight, maxR * 0.92), t, vis.ringSpeed * 0.48, 1, energy, pal, 9, 60);

    var coreR = R * (0.42 + energy * 0.08);
    var core = ctx.createRadialGradient(-coreR * 0.18, -coreR * 0.22, coreR * 0.04, 0, 0, coreR);
    core.addColorStop(0, 'rgba(255,255,255,0.96)');
    core.addColorStop(0.22, hsla(pal.h1, 100, 78, 0.92));
    core.addColorStop(0.55, hsla(pal.h2, 90, 58, 0.7));
    core.addColorStop(1, hsla(pal.h3, 80, 42, 0.08));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function paintAll(ts) {
    var stamp = (typeof ts === 'number' && ts) ? ts : ((typeof performance !== 'undefined' && performance.now) ? performance.now() : now());
    var dt = S.lastTs ? Math.min(0.05, Math.max(0.001, (stamp - S.lastTs) / 1000)) : 0.016;
    S.lastTs = stamp;
    S.lastPaintAt = now();
    var t = (now() - (S.t0 || now())) / 1000;
    try {
      if (S.active && S.canvas) {
        if (!S.cssSize || S.canvas.width < 4) resizeCanvas();
        if (!S.ctx) S.ctx = S.canvas.getContext('2d', { alpha: true });
        paintOrb(S.ctx, S.canvas, S.cssSize, S.dpr, S.phase, t, dt);
      }
      var miniBtn = document.getElementById('kv-mini-orb') || document.getElementById('kv-jarvis-mini');
      if (miniBtn && !miniBtn.hidden && S.mini && S.miniCtx) {
        if (S.mini.width < 4) resizeMini();
        var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        paintOrb(S.miniCtx, S.mini, S.miniSize, dpr, S.wakeOn ? 'listening' : 'idle', t, dt);
      }
    } catch (e) {}
  }

  function draw(ts) {
    S.raf = 0;
    paintAll(ts);
    scheduleDraw();
  }

  function scheduleDraw() {
    if (S.raf) return;
    S.raf = requestAnimationFrame(draw);
  }

  function startDraw() {
    S.t0 = S.t0 || now();
    S.lastTs = 0;
    resizeCanvas();
    resizeMini();
    scheduleDraw();
    if (!S.watch) {
      S.watch = setInterval(function () {
        if (document.hidden) return;
        if (now() - S.lastPaintAt > 40) paintAll();
      }, 32);
    }
  }

  function launchFromHome() {
    unlockAudio();
    stopWake();
    refreshHomeUi();
    var H = host();
    try {
      if (H && typeof H.openAssistant === 'function') {
        H.openAssistant(true);
      }
    } catch (e) {}
    if (!S.active) openSession();
    try { syncAgentBadge(); } catch (e2) {}
  }

  function openSession() {
    ensureDom();
    ensureHomeUi();
    stopWake();
    S.active = true;
    unlockAudio();
    try { hp() && hp().stop && hp().stop(); } catch (e) {}
    S.closing = false;
    S.history = [];
    S.finals = '';
    S.interim = '';
    S.listenEnergy = 0.16;
    S.needTap = false;
    S.vis.energy = 0.16;
    S.vis.breath = 0.22;
    S.micBroken = false;
    S.heardAny = false;
    S.recStarted = false;
    S.capErr = 0;
    S.netErr = 0;
    var ov = $('kv-jarvis-overlay');
    ov.hidden = false;
    showHelp('');
    showType(false, false);
    if (inAppName()) { showHelp('inapp'); showType(true, false); }
    checkMicPermission();
    muteUi();
    fillVoices();
    syncAgentBadge();
    setCaption(Xung() + ' nói đi, em đang nghe.');
    renderChat();
    setTap(false);
    setPhase('listening');
    startDraw();
    requestAnimationFrame(function () { resizeCanvas(); paintAll(); });
    setTimeout(function () { resizeCanvas(); paintAll(); }, 60);
    startListenSoon();
    syncHomeUi();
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

  function boot() {
    ensureDom();
    ensureHomeUi();
    bindVoice();
    try {
      if (localStorage.getItem(WAKE_KEY) === '1') S.wakeOn = true;
    } catch (e) {}
    syncHomeUi();
    startDraw();
    setInterval(refreshHomeUi, 800);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopWake();
      else {
        refreshHomeUi();
        if (S.wakeOn && !S.active) startWake();
      }
    });
    window.addEventListener('hp-auth-ready', refreshHomeUi);
    window.addEventListener('hp-login-done', refreshHomeUi);
    window.addEventListener('focus', refreshHomeUi);
    try {
      var mo = new MutationObserver(function () { refreshHomeUi(); });
      mo.observe(document.body, { childList: true });
      var gate = document.getElementById('gate');
      if (gate) mo.observe(gate, { attributes: true, attributeFilter: ['hidden'] });
    } catch (e3) {}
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
    simulateWake: handleWakeText,
    commit: commitUtterance,
    tapOrb: onOrbTap,
    sendText: sendText,
    micState: function () { return { broken: !!S.micBroken, help: S.helpKind || '', heard: !!S.heardAny }; },
    syncVoices: syncVoices,
    syncAgent: syncAgentBadge,
    syncChat: renderChat,
    holdsMic: holdsMic,
    exclusiveMic: exclusiveMic,
    usedGetUserMedia: function () { return !!S.usedGum; },
    wakeEnabled: function () { return !!S.wakeOn; },
    setWakeEnabled: function (on) { setWakeEnabled(!!on, true); },
    launch: launchFromHome,
    syncHome: refreshHomeUi,
    refreshHome: refreshHomeUi
  };
  window.openKV = function () { launchFromHome(); };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
