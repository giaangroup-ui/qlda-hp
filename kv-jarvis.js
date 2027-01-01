/* QLDA Hợp Phát – phiên nói chuyện liên tục kiểu J.A.R.V.I.S. với Kiến Vàng
   hoặc linh vật AI cá nhân. Hai cách mở: gọi "Pi" hoặc chạm quả cầu.
   Nghe liên tục, ngừng 1 giây thì gửi câu. Nói xong thì tự nghe tiếp.
   Nói tạm biệt thì chào rồi vào màn hình nghỉ. */
(function () {
  'use strict';

  var SILENCE_MS = 1000;
  var SILENCE_FINAL_MS = 900;
  var SILENCE_HOLD_MS = 1600;
  var RESULT_SETTLE_MS = 180;
  var CONT_WORDS = {
    va: 1, nhung: 1, thi: 1, la: 1, cua: 1, cho: 1, voi: 1, de: 1, ma: 1, roi: 1,
    hoac: 1, vi: 1, neu: 1, khi: 1, con: 1, hay: 1, rang: 1, nhu: 1, theo: 1,
    trong: 1, tren: 1, duoi: 1, ve: 1, tu: 1, den: 1, se: 1, dang: 1, da: 1,
    cung: 1, van: 1, bi: 1, duoc: 1, mot: 1, cac: 1, nhung: 1, va: 1
  };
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
    uttBase: '',
    lastHeard: 0,
    lastResultAt: 0,
    lastFinal: false,
    silenceMs: 1000,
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
    emptyEnds: 0,
    recStartedAt: 0,
    gotSpeech: false,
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
    live: false,
    liveWait: null,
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
      var HP = window.__HP;
      if (HP && typeof HP.myAddr === 'function') {
        var m = HP.myAddr();
        if (m && m.xung) return m;
      }
    } catch (e0) {}
    try {
      var H = host();
      if (H && typeof H.addressing === 'function') {
        var a = H.addressing();
        if (a && a.xung) return a;
      }
    } catch (e) {}
    try {
      var uid = '';
      try { uid = (window.__HP && window.__HP.S && window.__HP.S.me) || ''; } catch (e3) {}
      var x = uid ? (localStorage.getItem('hp-kvxung-' + uid) || '') : '';
      if (x === 'anh' || x === 'chị' || x === 'bạn' || x === 'em') return { xung: x, Xung: x.charAt(0).toUpperCase() + x.slice(1) };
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

  function livePreferred() {
    try { return !!(window.HPLive && HPLive.enabled && HPLive.enabled() && !(HPLive.gaveUp && HPLive.gaveUp())); } catch (e) { return false; }
  }

  function unlockAudio() {
    try { window.HPLive && HPLive.unlockAudio && HPLive.unlockAudio(); } catch (eL) {}
    try {
      if (livePreferred()) {
        hp() && hp().listenMic && hp().listenMic();
      } else {
        hp() && hp().unlock && hp().unlock();
        hp() && hp().listenMic && hp().listenMic();
      }
    } catch (e) {}
  }

  function injectCss() {
    if ($('kv-jarvis-css')) return;
    var css = document.createElement('style');
    css.id = 'kv-jarvis-css';
    css.textContent = [
      '#kv-jarvis-overlay{position:fixed;inset:0;z-index:120;display:grid;overflow:hidden;',
      'padding:max(10px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));',
      'background:radial-gradient(120% 80% at 50% 18%,#081c2a 0%,#03080e 58%,#02060a 100%);color:#e8f7ff;text-align:center;-webkit-tap-highlight-color:transparent;pointer-events:auto;touch-action:manipulation}',
      '#kv-jarvis-overlay[hidden]{display:none!important}',
      '#kv-jarvis-overlay:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 58% 36%,rgba(0,245,255,.16),transparent 38%),radial-gradient(circle at 62% 62%,rgba(139,92,246,.12),transparent 48%),radial-gradient(circle at 50% 50%,rgba(251,191,36,.05),transparent 62%)}',
      '#kv-jarvis-stage{position:relative;z-index:1;display:grid;width:100%;height:100%;min-height:0;gap:10px}',
      '#kv-jarvis-top{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-width:0}',
      '#kv-jarvis-who{display:flex;align-items:center;justify-content:flex-start;gap:10px;max-width:calc(100% - 52px);padding:6px 14px 6px 6px;border-radius:999px;background:rgba(8,22,32,.55);border:1px solid rgba(0,245,255,.28);box-shadow:0 8px 28px rgba(0,0,0,.28),0 0 24px rgba(0,245,255,.1);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
      '#kv-jarvis-settings-btn{flex:none;width:42px;height:42px;border-radius:50%;border:1px solid rgba(0,245,255,.32);background:rgba(8,22,32,.55);color:#e8fbff;font-size:20px;line-height:1;display:grid;place-items:center;box-shadow:0 8px 24px rgba(0,0,0,.24);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
      '#kv-jarvis-sheet{position:absolute;inset:0;z-index:6;display:none;align-items:flex-end;justify-content:center;padding:16px;background:rgba(2,8,14,.42);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
      '#kv-jarvis-sheet[hidden]{display:none!important}',
      '#kv-jarvis-sheet.on{display:flex}',
      'html[data-theme=light] #kv-jarvis-sheet-card{background:rgba(10,28,40,.88)}',
      'html[data-theme=dark] #kv-jarvis-sheet-card{background:rgba(6,16,24,.9)}',
      '#kv-jarvis-sheet-card{width:min(440px,100%);max-height:min(78vh,560px);overflow:auto;padding:14px 14px 16px;border-radius:22px;background:rgba(8,20,30,.82);border:1px solid rgba(0,245,255,.28);box-shadow:0 18px 50px rgba(0,0,0,.4);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);text-align:left}',
      '#kv-jarvis-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px}',
      '#kv-jarvis-sheet-head b{font:700 15px Inter,system-ui,sans-serif;color:#e8fbff}',
      '#kv-jarvis-sheet-x{width:34px;height:34px;border-radius:50%;border:1px solid rgba(0,245,255,.28);background:rgba(255,255,255,.06);color:#e8f7ff;font:700 16px Inter,system-ui,sans-serif}',
      '#kv-jarvis-sheet-card h3{margin:0 0 8px;font:700 12px Inter,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#b8f6ff}',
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
      '#kv-jarvis-dock{display:flex;flex-direction:column;align-items:stretch;justify-content:center;gap:6px;width:100%;padding:8px 10px;border-radius:18px;background:rgba(6,16,24,.62);border:1px solid rgba(0,245,255,.18);box-shadow:0 -8px 30px rgba(0,0,0,.28);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}',
      '#kv-jarvis-line{display:flex;flex-direction:column;align-items:stretch;gap:3px;min-width:0;width:100%}',
      '#kv-jarvis-status{margin:0;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(0,245,255,.28);font:600 12px Inter,system-ui,sans-serif;color:#d7fbff;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;align-self:flex-start}',
      '#kv-jarvis-caption{display:none!important}',
      'html[data-theme=light] #kv-jarvis-dock{background:rgba(255,255,255,.72);border-color:rgba(15,40,48,.12)}',
      'html[data-theme=light] #kv-jarvis-status{background:rgba(15,40,48,.06);border-color:rgba(15,40,48,.14);color:#16343a}',
      'html[data-theme=light] #kv-jarvis-actions button,html[data-theme=light] #kv-jarvis-quick input{background:transparent;border-color:rgba(15,40,48,.18);color:#16343a}',
      '#kv-jarvis-actions button,#kv-jarvis-quick input{background:transparent;border-radius:0;border-width:0 0 1px 0}',
      '#kv-jarvis-tap{display:none;margin:0;color:#fbbf24;font:600 12px Inter,system-ui,sans-serif}',
      '#kv-jarvis-tap.on{display:block}',
      '#kv-jarvis-voices{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-start;width:100%;max-width:100%;margin:0 0 12px}',
      '#kv-jarvis-voices button{min-height:36px;padding:0 12px;border-radius:999px;border:1.5px solid rgba(0,245,255,.32);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 12.5px Inter,system-ui,sans-serif;white-space:nowrap}',
      '#kv-jarvis-voices button[aria-pressed=true]{background:#c8f169;color:#0b3a31;border-color:#c8f169}',
      '#kv-jarvis-actions{display:flex;flex-wrap:nowrap;gap:8px;justify-content:stretch;align-items:center;width:100%}',
      '#kv-jarvis-actions button{min-height:38px;padding:0 12px;border-radius:999px;border:1.5px solid rgba(0,245,255,.35);background:rgba(255,255,255,.06);color:#e8f7ff;font:600 13px Inter,system-ui,sans-serif}',
      '#kv-jarvis-mute{width:100%;margin-top:4px;min-height:42px;padding:0 14px;border-radius:999px;border:1.5px solid rgba(0,245,255,.35);background:rgba(255,255,255,.08);color:#e8f7ff;font:700 14px Inter,system-ui,sans-serif}',
      '#kv-jarvis-end{flex:none;border-color:rgba(244,63,94,.55)!important;background:rgba(244,63,94,.16)!important;white-space:nowrap}',
      '#kv-jarvis-quick{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0;width:auto;margin:0}',
      '#kv-jarvis-quick-in{flex:1 1 auto;min-width:0;min-height:38px;padding:0 12px;border-radius:999px;border:1px solid rgba(0,245,255,.28);background:rgba(255,255,255,.07);color:#e8f7ff;font:500 13.5px Inter,system-ui,sans-serif;outline:none}',
      '#kv-jarvis-quick-in::placeholder{color:rgba(215,251,255,.55)}',
      '#kv-jarvis-quick-in:focus{border-color:rgba(200,241,105,.7);box-shadow:0 0 0 2px rgba(200,241,105,.18)}',
      '#kv-jarvis-quick-send{flex:none;min-height:38px;padding:0 14px;border-radius:999px;border:1.5px solid rgba(200,241,105,.55);background:#c8f169;color:#0b3a31;font:700 13px Inter,system-ui,sans-serif}',
      'html[data-theme=light] #kv-jarvis-overlay{background:radial-gradient(120% 80% at 50% 18%,#f7fbfc 0%,#e7eef1 58%,#dfe8ea 100%);color:#16343a}',
      'html[data-theme=light] #kv-jarvis-who,html[data-theme=light] #kv-jarvis-settings-btn{background:rgba(255,255,255,.78);border-color:rgba(15,40,48,.12);color:#16343a}',
      'html[data-theme=light] #kv-jarvis-name,html[data-theme=light] #kv-jarvis-chathead{color:#16343a}',
      'html[data-theme=light] #kv-jarvis-chatwrap{background:rgba(255,255,255,.72);border-color:rgba(15,40,48,.1)}',
      'html[data-theme=light] #kv-jarvis-chat .jv-msg.kv{background:rgba(15,90,100,.08);border-color:rgba(15,90,100,.16);color:#16343a}',
      'html[data-theme=light] #kv-jarvis-chat .jv-msg.me{background:rgba(90,130,40,.12);border-color:rgba(90,130,40,.22);color:#24340f}',
      'html[data-theme=light] #kv-jarvis-dock{background:rgba(255,255,255,.86);border-color:rgba(15,40,48,.1)}',
      'html[data-theme=light] #kv-jarvis-status{background:rgba(15,40,48,.06);border-color:rgba(15,40,48,.12);color:#16343a}',
      'html[data-theme=light] #kv-jarvis-quick-in{background:transparent;color:#16343a;border-color:rgba(15,40,48,.16)}',
      'html[data-theme=light] #kv-jarvis-quick-in::placeholder{color:rgba(22,52,58,.45)}',
      'html[data-theme=light] #kv-jarvis-actions button{color:#16343a}',
      'html[data-theme=dark] #kv-jarvis-quick-in{background:rgba(255,255,255,.06);color:#e8f7ff}',
      '#kv-goi-pi,#kv-wake-btn{min-height:36px;padding:0 12px;border-radius:999px;border:1.5px solid rgba(230,245,200,.45);background:transparent;color:#fff;font:700 13px Inter,system-ui,sans-serif;white-space:nowrap;flex:none;z-index:81;position:relative}',
      '#kv-goi-pi[aria-pressed=true],#kv-wake-btn[aria-pressed=true]{background:#c8f169;color:#0b3a31;border-color:#c8f169}',
      '#kv-mini-orb,#kv-jarvis-mini{position:fixed;right:max(14px,env(safe-area-inset-right,0px));bottom:calc(154px + env(safe-area-inset-bottom,0px));z-index:80;width:72px;height:72px;padding:0;border:0;border-radius:50%;background:transparent;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;filter:drop-shadow(0 0 12px rgba(0,245,255,.55));pointer-events:auto}',
      '#kv-mini-orb[hidden],#kv-jarvis-mini[hidden]{display:none!important}',
      '#kv-mini-orb canvas,#kv-jarvis-mini canvas{display:block;width:72px;height:72px;pointer-events:none}',
      '@media(min-width:960px){#kv-mini-orb,#kv-jarvis-mini{bottom:108px;right:24px}}',
      '@media (orientation:landscape){',
      '#kv-jarvis-stage{grid-template-columns:minmax(220px,26%) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;grid-template-areas:"top orb" "chat orb" "dock dock"}',
      '#kv-jarvis-top{grid-area:top;justify-self:stretch;align-self:start;width:100%}',
      '#kv-jarvis-who{justify-self:stretch;align-self:start;width:auto;flex:1 1 auto}',
      '#kv-jarvis-name{max-width:none}',
      '#kv-jarvis-chatwrap{grid-area:chat}',
      '#kv-jarvis-orbwrap{grid-area:orb}',
      '#kv-jarvis-dock{grid-area:dock}',
      '#kv-jarvis-caption{text-align:left;white-space:nowrap}',
      '}',
      '@media (orientation:portrait){',
      '#kv-jarvis-stage{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1.35fr) minmax(150px,.9fr) auto;grid-template-areas:"top" "orb" "chat" "dock"}',
      '#kv-jarvis-top{grid-area:top}',
      '#kv-jarvis-orbwrap{grid-area:orb}',
      '#kv-jarvis-chatwrap{grid-area:chat}',
      '#kv-jarvis-dock{grid-area:dock}',
      '#kv-jarvis-chat-toggle{display:inline-flex;align-items:center}',
      'html[data-theme=light] #kv-jarvis-chat-toggle{color:#0f3340;border-color:rgba(15,51,64,.28);background:rgba(15,51,64,.06)}',
      '#kv-jarvis-overlay.chat-collapsed #kv-jarvis-chat{display:none}',
      '#kv-jarvis-overlay.chat-collapsed #kv-jarvis-stage{grid-template-rows:auto minmax(0,1.55fr) auto auto}',
      '}',
      '@media (orientation:landscape) and (max-height:480px){',
      '#kv-jarvis-stage{grid-template-columns:minmax(180px,24%) minmax(0,1fr);gap:8px}',
      '#kv-jarvis-dock{padding:6px 8px;gap:5px}',
      '#kv-jarvis-mascot{width:36px;height:36px}',
      '#kv-jarvis-caption{font-size:13px}',
      '#kv-jarvis-voices button{min-height:28px;padding:0 8px;font-size:11.5px}',
      '#kv-jarvis-actions button{min-height:34px;padding:0 12px;font-size:12.5px}',
      '#kv-jarvis-quick-in,#kv-jarvis-quick-send{min-height:34px}',
      '#kv-jarvis-settings-btn{width:36px;height:36px;font-size:18px}',
      '#kv-jarvis-status{font-size:11.5px}',
      '}',
      '@media (orientation:portrait) and (max-width:430px){',
      '#kv-jarvis-voices button{padding:0 9px;font-size:12px}',
      '#kv-jarvis-mascot{width:38px;height:38px}',
      '#kv-jarvis-status{font-size:12px}',
      '#kv-jarvis-name{font-size:13px}',
      '#kv-jarvis-chat .jv-msg{font-size:13px}',
      '#kv-jarvis-quick-in{font-size:13px}',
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
    ov.setAttribute('aria-label', 'Phiên nói chuyện với PI');
    ov.innerHTML = '<div id="kv-jarvis-stage">' +
      '<div id="kv-jarvis-top">' +
      '<div id="kv-jarvis-who"><img id="kv-jarvis-mascot" src="app-icons/pi-icon-192.png" alt="PI"><span id="kv-jarvis-name">PI</span></div>' +
      '<button type="button" id="kv-jarvis-settings-btn" aria-label="Cài đặt giọng nói" aria-haspopup="dialog" aria-expanded="false">⚙️</button>' +
      '</div>' +
      '<div id="kv-jarvis-chatwrap">' +
      '<div id="kv-jarvis-chathead"><span>Hội thoại trực tiếp</span><button type="button" id="kv-jarvis-chat-toggle" aria-expanded="true">Thu gọn</button></div>' +
      '<div id="kv-jarvis-chat" role="log" aria-live="polite" aria-relevant="additions"></div></div>' +
      '<div id="kv-jarvis-orbwrap">' +
      '<div id="kv-jarvis-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="56"></circle><circle class="fg" id="kv-jarvis-ringfg" cx="60" cy="60" r="56" stroke-dasharray="351.86" stroke-dashoffset="351.86"></circle></svg></div>' +
      '<canvas id="kv-jarvis-canvas" width="280" height="280" aria-label="Quả cầu hologram"></canvas>' +
      '<div id="kv-jarvis-ripple" aria-hidden="true"></div>' +
      '<div id="kv-jarvis-count"></div></div>' +
      '<div id="kv-jarvis-dock">' +
      '<div id="kv-jarvis-line">' +
      '<p id="kv-jarvis-status">🎙️ Đang nghe… (ngừng 1 giây để gửi)</p>' +
      '<p id="kv-jarvis-caption" aria-live="polite">Bạn nói đi, em đang nghe.</p>' +
      '</div>' +
      '<p id="kv-jarvis-tap">Chạm quả cầu để nói tiếp</p>' +
      '<div id="kv-jarvis-actions">' +
      '<button type="button" id="kv-jarvis-end" aria-label="Kết thúc">Kết thúc</button>' +
      '<form id="kv-jarvis-quick" autocomplete="off">' +
      '<input id="kv-jarvis-quick-in" type="text" maxlength="400" enterkeyhint="send" placeholder="Gõ nhanh câu hỏi..." aria-label="Gõ nhanh câu hỏi">' +
      '<button type="submit" id="kv-jarvis-quick-send">Gửi</button>' +
      '</form></div></div></div>' +
      '<div id="kv-jarvis-sheet" hidden>' +
      '<div id="kv-jarvis-sheet-card" role="dialog" aria-modal="true" aria-label="Cài đặt giọng nói">' +
      '<div id="kv-jarvis-sheet-head"><b>Cài đặt giọng nói</b><button type="button" id="kv-jarvis-sheet-x" aria-label="Đóng">×</button></div>' +
      '<h3>Giọng đọc</h3>' +
      '<div id="kv-jarvis-voices" role="group" aria-label="Giọng nói"></div>' +
      '<h3>Âm thanh</h3>' +
      '<button type="button" id="kv-jarvis-mute">🔊 Đang bật tiếng</button>' +
      '</div></div>';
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
      return !!(el && el.closest && el.closest('button, a, input, textarea, select, canvas, [data-mcg], #kv-jarvis-chat, #kv-jarvis-chatwrap, #kv-jarvis-dock, #kv-jarvis-orbwrap, #kv-jarvis-sheet, #kv-jarvis-top'));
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
    var setBtn = $('kv-jarvis-settings-btn');
    if (setBtn) setBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setSettingsOpen(!settingsOpen());
    });
    var sheet = $('kv-jarvis-sheet');
    if (sheet) sheet.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target === sheet) setSettingsOpen(false);
    });
    var sheetX = $('kv-jarvis-sheet-x');
    if (sheetX) sheetX.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setSettingsOpen(false);
    });
    var quick = $('kv-jarvis-quick');
    if (quick) quick.addEventListener('submit', function (e) {
      e.preventDefault();
      e.stopPropagation();
      sendQuickText();
    });
    var quickIn = $('kv-jarvis-quick-in');
    if (quickIn) {
      quickIn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      quickIn.addEventListener('click', function (e) { e.stopPropagation(); });
    }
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
      try { pokeOrb(); } catch (eP) {}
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
      var dock = h <= 480 ? 108 : 118;
      try {
        var dockEl = $('kv-jarvis-dock');
        if (dockEl) dock = Math.max(dock, Math.ceil(dockEl.getBoundingClientRect().height) + 16);
      } catch (e) {}
      var availW = w - left - 48;
      var availH = h - dock - 28;
      size = Math.floor(Math.min(availW, availH) * 0.96);
      size = Math.max(h <= 480 ? 176 : 240, Math.min(480, size));
      if (w >= 1100 && h >= 700) size = Math.max(400, Math.min(480, size));
    } else {
      size = Math.floor(Math.min(w - 12, h * 0.56));
      size = Math.max(320, Math.min(560, size));
      if (w >= 768) size = Math.max(320, Math.min(420, Math.floor(Math.min(w * 0.5, h * 0.48))));
    }
    return size;
  }

  function resizeCanvas() {
    if (!S.canvas) return;
    var wrap = $('kv-jarvis-orbwrap');
    var measured = 0;
    try {
      if (wrap) {
        wrap.style.width = '';
        wrap.style.height = '';
        measured = Math.floor(Math.min(wrap.clientWidth || 0, wrap.clientHeight || 0));
      }
    } catch (e) {}
    S.cssSize = orbCssSize();
    if (measured >= 120) S.cssSize = Math.min(S.cssSize, measured);
    if (!S.cssSize || S.cssSize < 140) S.cssSize = Math.max(140, measured || 180);
    S.dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    if (el) el.textContent = '';
    if (text) S.liveCaption = String(text);
    renderChat();
  }
  function voiceMemKey() {
    var uid = '';
    try { uid = (window.__HP && window.__HP.S && window.__HP.S.me) || ''; } catch (e) {}
    return 'hp-pi-voice-' + (uid || 'anon');
  }
  function loadVoiceChat() {
    try {
      var raw = JSON.parse(localStorage.getItem(voiceMemKey()) || '[]');
      S.voiceTurns = Array.isArray(raw) ? raw.slice(-40) : [];
    } catch (e) { S.voiceTurns = []; }
  }
  function saveVoiceChat() {
    try { localStorage.setItem(voiceMemKey(), JSON.stringify((S.voiceTurns || []).slice(-40))); } catch (e) {}
  }
  function pushVoiceTurn(role, text) {
    var t = String(text || '').trim();
    if (!t) return;
    if (!S.voiceTurns) S.voiceTurns = [];
    var who = role === 'user' || role === 'me' ? 'me' : 'kv';
    var last = S.voiceTurns.length ? S.voiceTurns[S.voiceTurns.length - 1] : null;
    if (last && last.who === who && last.t === t) return;
    S.voiceTurns.push({ who: who, t: t });
    if (S.voiceTurns.length > 40) S.voiceTurns = S.voiceTurns.slice(-40);
    S.liveUser = '';
    S.livePi = '';
    saveVoiceChat();
    renderChat();
  }
  function chatLog() {
    return (S.voiceTurns || []).slice();
  }
  function renderChat() {
    var box = $('kv-jarvis-chat');
    if (!box) return;
    var addr = addressing();
    var meName = addr.Goi || addr.goi || addr.Xung || 'Bạn';
    var rows = chatLog();
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var m = rows[i] || {};
      var mine = m.who === 'me';
      var t = String(m.t || '').trim();
      if (!t) continue;
      html += '<div class="jv-msg ' + (mine ? 'me' : 'kv') + '"><span class="jv-who">' +
        (mine ? meName : 'PI') + '</span>' + escapeHtml(t) + '</div>';
    }
    if (S.liveUser) {
      html += '<div class="jv-msg me live"><span class="jv-who">' + meName + '</span>' + escapeHtml(S.liveUser) + '</div>';
    }
    if (S.livePi) {
      html += '<div class="jv-msg kv live"><span class="jv-who">PI</span>' + escapeHtml(S.livePi) + '</div>';
    }
    box.innerHTML = html || ('<div class="jv-msg kv"><span class="jv-who">PI</span>' + escapeHtml(Xung() + ' nói đi, em đang nghe.') + '</div>');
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
    if (name) name.textContent = 'PI';
    if (img) {
      img.src = 'app-icons/pi-icon-192.png';
      img.alt = 'PI';
    }
    if (ov) ov.setAttribute('aria-label', 'Phiên nói chuyện với PI');
    var canvas = $('kv-jarvis-canvas');
    if (canvas) canvas.setAttribute('aria-label', 'Quả cầu PI');
  }
  function setPhase(phase) {
    S.phase = phase;
    if (!S.history.length || S.history[S.history.length - 1] !== phase) S.history.push(phase);
    if (phase === 'thinking') S.thinkAt = now();
    var ov = $('kv-jarvis-overlay');
    if (ov) ov.setAttribute('data-phase', phase);
    var talking = false;
    try { talking = !!(window.HPLive && HPLive.playing && HPLive.playing()); } catch (eP) {}
    if (talking) phase = 'speaking';
    S.phase = phase;
    if (phase === 'connecting') setStatus('Đang kết nối…');
    else if (phase === 'listening') setStatus(liveOn() ? 'Đang nghe…' : '🎙️ Đang nghe… (ngừng 1 giây để gửi)');
    else if (phase === 'thinking') setStatus('Đang suy nghĩ…');
    else if (phase === 'speaking') setStatus('Đang nói…');
    else if (phase === 'paused') setStatus('Tạm dừng');
    else if (phase === 'idle') setStatus('Tạm dừng');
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
    try {
      if (liveOn() && window.HPLive && HPLive.handleHeard) {
        var map = { nu: 'giọng mặc định', nam: 'giọng nam', trecon: 'giọng em bé', kechuyen: 'giọng mặc định', longtieng: 'giọng nam', onggia: 'giọng nam số 3' };
        if (map[id]) HPLive.handleHeard(map[id]);
      }
    } catch (eL) {}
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

  function settingsOpen() {
    var sheet = $('kv-jarvis-sheet');
    return !!(sheet && sheet.classList.contains('on'));
  }
  function setSettingsOpen(on) {
    var sheet = $('kv-jarvis-sheet');
    var btn = $('kv-jarvis-settings-btn');
    if (!sheet) return;
    sheet.hidden = !on;
    sheet.classList.toggle('on', !!on);
    if (btn) btn.setAttribute('aria-expanded', String(!!on));
    if (on) {
      fillVoices();
      syncVoices();
      muteUi();
    }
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

  function foldVi(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tidyTranscript(s) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    var parts = t.split(' ');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var w = parts[i];
      if (!w) continue;
      if (out.length && foldVi(out[out.length - 1]) === foldVi(w) && foldVi(w).length >= 2) continue;
      out.push(w);
    }
    t = out.join(' ');
    var half = Math.floor(out.length / 2);
    if (out.length >= 4 && out.length % 2 === 0) {
      var a = foldVi(out.slice(0, half).join(' '));
      var b = foldVi(out.slice(half).join(' '));
      if (a && a === b) t = out.slice(0, half).join(' ');
    }
    return t;
  }

  function mergeHeard(base, add) {
    var a = tidyTranscript(base);
    var b = tidyTranscript(add);
    if (!b) return a;
    if (!a) return b;
    var fa = foldVi(a);
    var fb = foldVi(b);
    if (!fb) return a;
    if (fa === fb) return a.length >= b.length ? a : b;
    if (fa.indexOf(fb) === 0 && fa.length > fb.length) return a;
    if (fb.indexOf(fa) === 0) return b;
    if (fa.slice(-fb.length) === fb) return a;
    var aw = a.split(' ');
    var bw = b.split(' ');
    var max = Math.min(aw.length, bw.length);
    for (var n = max; n >= 1; n--) {
      var tail = foldVi(aw.slice(aw.length - n).join(' '));
      var head = foldVi(bw.slice(0, n).join(' '));
      if (tail && tail === head) return tidyTranscript(aw.concat(bw.slice(n)).join(' '));
    }
    return tidyTranscript(a + ' ' + b);
  }

  function lev(a, b) {
    a = String(a || '');
    b = String(b || '');
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var prev = [];
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      var cur = [i];
      for (var k = 1; k <= b.length; k++) {
        var cost = a.charAt(i - 1) === b.charAt(k - 1) ? 0 : 1;
        cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + cost);
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function domainPhrases() {
    var list = [
      ['kien vang', 'Kiến Vàng'],
      ['giao viec', 'giao việc'],
      ['cham cong', 'chấm công'],
      ['ho so', 'hồ sơ'],
      ['mat bang', 'mặt bằng'],
      ['du an', 'dự án'],
      ['pccc', 'PCCC'],
      ['qcvn', 'QCVN'],
      ['pi', 'Pi']
    ];
    try {
      var H = window.__HP;
      var people = H && typeof H.people === 'function' ? H.people() : [];
      for (var i = 0; i < people.length; i++) {
        var ten = String((people[i] && people[i].ten) || '').trim();
        if (ten) list.push([foldVi(ten), ten]);
        var bits = ten.split(/\s+/);
        if (bits.length >= 2) {
          var last2 = bits.slice(-2).join(' ');
          if (foldVi(last2).length >= 5) list.push([foldVi(last2), last2]);
        }
      }
    } catch (e) {}
    return list;
  }

  function correctDomain(text) {
    var raw = tidyTranscript(text);
    if (!raw) return '';
    var words = raw.split(' ');
    var phrases = domainPhrases();
    phrases.sort(function (a, b) { return b[0].split(' ').length - a[0].split(' ').length; });
    var used = [];
    for (var i = 0; i < words.length; i++) used[i] = false;
    for (var p = 0; p < phrases.length; p++) {
      var key = phrases[p][0];
      var canon = phrases[p][1];
      var kw = key.split(' ').filter(Boolean);
      if (!kw.length) continue;
      if (kw.length === 1 && kw[0].length < 4 && kw[0] !== 'pi') continue;
      for (var i = 0; i <= words.length - kw.length; i++) {
        var skip = false;
        for (var u = 0; u < kw.length; u++) if (used[i + u]) skip = true;
        if (skip) continue;
        var slice = words.slice(i, i + kw.length).join(' ');
        var folded = foldVi(slice);
        if (!folded) continue;
        var dist = lev(folded, key);
        var maxDist = key.length >= 10 ? 2 : key.length >= 6 ? 1 : 0;
        if (kw[0] === 'pi' && kw.length === 1) maxDist = 0;
        if (folded === key || (dist > 0 && dist <= maxDist && folded.length >= 4)) {
          var repl = canon.split(' ');
          if (repl.length !== kw.length) continue;
          for (var r = 0; r < repl.length; r++) {
            words[i + r] = repl[r];
            used[i + r] = true;
          }
        }
      }
    }
    return tidyTranscript(words.join(' '));
  }

  function transcript() {
    return tidyTranscript((S.finals || '') + ' ' + (S.interim || ''));
  }

  function lastWordFolded(text) {
    var t = foldVi(text);
    if (!t) return '';
    var bits = t.split(' ');
    return bits[bits.length - 1] || '';
  }

  function endsWithContinuation(text) {
    var w = lastWordFolded(text);
    return !!(w && CONT_WORDS[w]);
  }

  function silenceWaitMs() {
    var text = transcript();
    if (!text) return SILENCE_MS;
    if (!S.lastFinal || S.interim) return SILENCE_HOLD_MS;
    if (endsWithContinuation(text)) return SILENCE_HOLD_MS;
    return SILENCE_FINAL_MS;
  }

  function pickAlt(result) {
    if (!result) return { text: '', confidence: 0 };
    var best = result[0] || {};
    var bestText = best.transcript ? String(best.transcript) : '';
    var bestConf = typeof best.confidence === 'number' ? best.confidence : 0;
    var n = result.length || 0;
    for (var i = 1; i < n; i++) {
      var alt = result[i] || {};
      var t = alt.transcript ? String(alt.transcript) : '';
      if (!t) continue;
      var c = typeof alt.confidence === 'number' ? alt.confidence : 0;
      if (c > bestConf + 0.02 || (!bestText && t)) {
        best = alt;
        bestText = t;
        bestConf = c;
      }
    }
    return { text: bestText, confidence: bestConf };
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
      var left = Math.max(0, (S.silenceMs - (now() - S.lastHeard)) / 1000);
      lab.textContent = left > 0.05 ? ('Gửi sau ' + left.toFixed(1) + 's') : '';
    }
    if (fg) {
      var total = S.silenceMs || SILENCE_MS;
      var leftMs = Math.max(0, total - (now() - S.lastHeard));
      var p = Math.max(0, Math.min(1, leftMs / total));
      fg.setAttribute('stroke-dashoffset', String(351.86 * (1 - p)));
    }
  }

  function armSilence() {
    clearSilence();
    if (!S.active || S.phase !== 'listening') return;
    if (!transcript()) return;
    S.lastHeard = now();
    S.silenceMs = silenceWaitMs();
    S.countLeft = S.silenceMs / 1000;
    paintCount();
    S.countTimer = setInterval(function () {
      if (!S.active || S.phase !== 'listening') { clearSilence(); return; }
      var leftMs = S.silenceMs - (now() - S.lastHeard);
      S.countLeft = Math.max(0, leftMs / 1000);
      paintCount();
    }, 80);
    S.silenceTimer = setTimeout(function () {
      S.silenceTimer = 0;
      commitUtterance();
    }, S.silenceMs);
  }

  function stopAnalyser() {
    S.micStream = null;
    S.analyser = null;
    S.freq = null;
    S.time = null;
    S.audioCtx = null;
  }

  function startAnalyser() {
    if (exclusiveMic()) return;
    try { if (window.HPLive && HPLive.active && HPLive.active()) return; } catch (eL) {}
    stopAnalyser();
    S.usedGum = true;
    var pending = null;
    try { if (window.HPLive && HPLive.primeMic) pending = HPLive.primeMic(); } catch (eP) {}
    if (!pending) return;
    pending.then(function (stream) {
      if (!S.active || S.phase !== 'listening') return;
      try {
        var ctx = (window.HPLive && HPLive.audioContext && HPLive.audioContext()) || null;
        if (!ctx) return;
        var src = ctx.createMediaStreamSource(stream);
        var an = ctx.createAnalyser();
        an.fftSize = 256;
        src.connect(an);
        S.micStream = stream;
        S.audioCtx = ctx;
        S.analyser = an;
        S.freq = new Uint8Array(an.frequencyBinCount);
        S.time = new Uint8Array(an.fftSize);
      } catch (e) {}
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
    try { if (window.HPLive && HPLive.active && HPLive.active()) return; } catch (eL) {}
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
    rec.maxAlternatives = 3;
    S.wakeRec = rec;
    rec.onresult = function (ev) {
      if (gen !== S.wakeGen || S.active) return;
      var said = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var bit = pickAlt(r).text;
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

  function armMic() {
    try { hp() && hp().listenMic && hp().listenMic(); } catch (e) {}
    try {
      if ((!hp() || !hp().listenMic) && navigator.audioSession) {
        try { navigator.audioSession.type = 'play-and-record'; } catch (e2) {
          try { navigator.audioSession.type = 'auto'; } catch (e3) {}
        }
      }
    } catch (e4) {}
  }

  function pauseForRetry(caption) {
    stopRec();
    stopAnalyser();
    setTap(true);
    setPhase('paused');
    if (caption) setCaption(caption);
  }

  function recErrorHint(err) {
    var who = Xung();
    if (err === 'not-allowed' || err === 'service-not-allowed') {
      return who + ' kiểm tra quyền micro, bật Đọc chính tả trên iPhone (Cài đặt → Cài đặt chung → Bàn phím), hoặc mở app bằng Safari thay vì trình duyệt Zalo. Chạm quả cầu để thử lại, hoặc gõ nhanh câu hỏi bên dưới.';
    }
    if (err === 'audio-capture') {
      return 'Máy chưa bắt được micro. ' + who + ' kiểm tra quyền micro rồi chạm quả cầu để thử lại, hoặc gõ nhanh câu hỏi bên dưới.';
    }
    if (err === 'network') {
      return 'Nhận giọng nói đang cần mạng. ' + who + ' kiểm tra kết nối rồi chạm quả cầu để thử lại, hoặc gõ nhanh câu hỏi bên dưới.';
    }
    return '';
  }

  function startRec() {
    if (!S.active || S.closing) return;
    try { if (liveOn() || (window.HPLive && HPLive.active && HPLive.active())) return; } catch (eLive) {}
    stopWake();
    armMic();
    var Ctor = SR();
    if (!Ctor) {
      pauseForRetry('Máy này chưa nhận giọng nói trên trình duyệt. ' + Xung() + ' gõ nhanh câu hỏi bên dưới giúp em.');
      return;
    }
    stopRec();
    stopAnalyser();
    try {
      var ios = /iP(hone|ad|od)/i.test(navigator.userAgent || '');
      if (ios && window.HPLive && HPLive.releaseMic) HPLive.releaseMic();
    } catch (eIos) {}
    armMic();
    var gen = ++S.recGen;
    var rec;
    try { rec = new Ctor(); } catch (e) {
      pauseForRetry('Chưa mở được micro. ' + Xung() + ' chạm quả cầu để thử lại, hoặc gõ nhanh câu hỏi bên dưới.');
      return;
    }
    rec.lang = 'vi-VN';
    rec.continuous = !shortUtterance();
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    S.rec = rec;
    S.uttBase = S.finals || '';
    rec.onstart = function () {
      if (gen !== S.recGen) return;
      S.recOn = true;
      S.recStartedAt = now();
      S.gotSpeech = false;
      rememberMicGrant();
      setTap(false);
      if (S.phase !== 'listening') setPhase('listening');
    };
    rec.onsoundstart = function () { if (gen === S.recGen) bumpListen(0.55); };
    rec.onspeechstart = function () { if (gen === S.recGen) bumpListen(0.72); };
    rec.onresult = function (ev) {
      if (gen !== S.recGen || !S.active || S.phase !== 'listening') return;
      var sessionFinal = '';
      var interim = '';
      var got = '';
      var sawFinal = false;
      var lastWasFinal = false;
      for (var i = 0; i < ev.results.length; i++) {
        var r = ev.results[i];
        var t = pickAlt(r).text;
        if (!t) continue;
        got += t;
        if (r.isFinal) {
          sessionFinal = mergeHeard(sessionFinal, t);
          sawFinal = true;
          lastWasFinal = true;
        } else {
          interim = mergeHeard(interim, t);
          lastWasFinal = false;
        }
      }
      S.finals = mergeHeard(S.uttBase || '', sessionFinal);
      S.interim = interim;
      S.lastFinal = !!(sawFinal && lastWasFinal && !interim);
      S.lastResultAt = now();
      bumpListen(Math.min(1, 0.42 + got.length / 24));
      var live = transcript();
      if (live && isWakePhrase(live) && !S.finals.replace(live, '').trim()) {
        S.finals = '';
        S.interim = '';
        S.uttBase = '';
        bumpListen(0.8);
        setCaption(Xung() + ' nói đi, em đang nghe.');
        return;
      }
      if (live) setCaption(live);
      S.gotSpeech = true;
      S.emptyEnds = 0;
      armSilence();
    };
    rec.onerror = function (ev) {
      if (gen !== S.recGen) return;
      var err = ev && ev.error;
      var hint = recErrorHint(err);
      if (hint) {
        pauseForRetry(hint);
        return;
      }
      if (err === 'aborted') return;
    };
    rec.onend = function () {
      if (gen !== S.recGen) return;
      S.recOn = false;
      S.rec = null;
      if (S.interim) {
        S.finals = mergeHeard(S.finals, S.interim);
        S.interim = '';
        S.lastFinal = true;
      }
      if (!S.active || S.closing || S.phase !== 'listening') return;
      var heard = !!(S.gotSpeech || transcript());
      var rapidEmpty = !heard && S.recStartedAt && (now() - S.recStartedAt) < 400;
      if (rapidEmpty) {
        S.emptyEnds++;
        if (S.emptyEnds >= 3) {
          pauseForRetry('Micro vừa mở rồi tắt ngay, chưa nhận được tiếng nói. ' + Xung() + ' bật Đọc chính tả trên iPhone, mở bằng Safari thay vì trình duyệt Zalo, rồi chạm quả cầu để thử lại. Hoặc gõ nhanh câu hỏi bên dưới.');
          return;
        }
      } else if (heard) {
        S.emptyEnds = 0;
      }
      var recentSpeech = S.lastResultAt && (now() - S.lastResultAt) < 700;
      var restartWait = shortUtterance() ? (recentSpeech ? 30 : 90) : (recentSpeech ? 40 : 120);
      setTimeout(function () {
        if (!S.active || S.closing || S.phase !== 'listening' || S.needTap) return;
        startRec();
      }, restartWait);
    };
    try {
      rec.start();
      S.recOn = true;
      S.recStartedAt = now();
      setPhase('listening');
      startAnalyser();
    } catch (e) {
      S.recOn = false;
      pauseForRetry('Chưa mở được micro. ' + Xung() + ' chạm quả cầu để thử lại, hoặc gõ nhanh câu hỏi bên dưới.');
    }
  }

  function startListenNow() {
    if (S.recDelay) { clearTimeout(S.recDelay); S.recDelay = 0; }
    try { if (liveOn() || (window.HPLive && HPLive.active && HPLive.active())) return; } catch (eLive) {}
    try { hp() && hp().stop && hp().stop(); } catch (e) {}
    try { if (window.HPLive && HPLive.holdAwake) HPLive.holdAwake(); } catch (eW) {}
    armMic();
    S.emptyEnds = 0;
    startRec();
  }

  function startListenSoon(immediate) {
    if (immediate) { startListenNow(); return; }
    if (S.recDelay) { clearTimeout(S.recDelay); S.recDelay = 0; }
    armMic();
    var wait = exclusiveMic() ? 200 : 0;
    if (!wait) { startRec(); return; }
    S.recDelay = setTimeout(function () {
      S.recDelay = 0;
      if (S.active && !S.closing) {
        armMic();
        startRec();
      }
    }, wait);
  }

  function resumeListen(fromTap) {
    if (!S.active || S.closing) return;
    S.finals = '';
    S.interim = '';
    S.uttBase = '';
    S.lastFinal = false;
    S.lastResultAt = 0;
    S.emptyEnds = 0;
    clearSilence();
    setCaption(Xung() + ' nói tiếp đi, em đang nghe.');
    setTap(false);
    setPhase('listening');
    if (fromTap) startListenNow();
    else startListenSoon();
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
      var queued = false;
      try { queued = !!(hp() && hp().queued && hp().queued()); } catch (e2) {}
      if (!saw && (queued || now() - t0 < 2200)) {
        S.speakWatch = setTimeout(tick, 80);
        return;
      }
      next();
    }
    tick();
  }

  function afterReply(text) {
    if (!S.active) return;
    if (text) pushVoiceTurn('assistant', String(text));
    renderChat();
    if (S.closing) return;
    waitSpeakThen(function () {
      if (!S.active || S.closing) return;
      resumeListen();
    });
  }

  function watchLiveUpgrade() {
    if (S.liveUpgrade) return;
    var n = 0;
    S.liveUpgrade = setInterval(function () {
      n++;
      if (!S.active || S.closing || S.live || S.liveGaveUp || n > 24) {
        clearInterval(S.liveUpgrade);
        S.liveUpgrade = 0;
        return;
      }
      var on = false;
      try { on = !!(window.HPLive && HPLive.enabled && HPLive.enabled() && !(HPLive.gaveUp && HPLive.gaveUp())); } catch (e) {}
      if (!on) return;
      clearInterval(S.liveUpgrade);
      S.liveUpgrade = 0;
      stopRec();
      stopAnalyser();
      tryLiveApp().then(function (ok) {
        if (!S.active || S.closing) return;
        if (ok) {
          setCaption('PI đang nghe…');
          setPhase('listening');
        } else startListenNow();
      });
    }, 250);
  }

  function liveOn() {
    try { return !!(S.live && window.HPLive && HPLive.active && HPLive.active()); } catch (e) { return false; }
  }

  function appLiveHooks() {
    return {
      mode: 'app',
      addr: function () {
        try { if (host() && host().addressing) return host().addressing(); } catch (e) {}
        return { xung: 'bạn', Xung: 'Bạn', goi: 'bạn' };
      },
      history: function () {
        try {
          var log = host() && host().chatLog && host().chatLog();
          var voice = (S.voiceTurns || []).slice(-20);
          if (voice.length) {
            return voice.map(function (m) {
              return { role: m.who === 'me' ? 'user' : 'assistant', content: m.t };
            });
          }
          return (log || []).slice(-20).map(function (m) {
            return { role: m.who === 'me' ? 'user' : 'assistant', content: m.t };
          });
        } catch (e) { return []; }
      },
      greetLine: function () {
        var A = { Xung: 'Bạn' };
        try { if (host() && host().addressing) A = host().addressing() || A; } catch (e) {}
        return 'Alo, PI đây! ' + (A.Xung || 'Bạn') + ' nói đi, em đang nghe nè.';
      },
      muted: function () { try { return !!(hp() && hp().muted && hp().muted()); } catch (e) { return false; } },
      micOff: function () { return false; },
      needGesture: function () { return false; },
      unlock: unlockAudio,
      who: function () {
        var A = {};
        try { A = (host() && host().addressing && host().addressing()) || {}; } catch (e) {}
        var role = '';
        try { role = (window.__HP && window.__HP.S && window.__HP.S.owner) ? 'quản trị / kiến trúc sư' : 'thành viên'; } catch (e2) {}
        return { name: A.goi || A.xung || '', role: role };
      },
      appCtx: function () {
        try {
          if (window.__HP && typeof window.__HP.kvAdvisorCtx === 'function') {
            return String(window.__HP.kvAdvisorCtx('dieu-hanh') || '').slice(0, 1800);
          }
        } catch (e) {}
        return '';
      },
      appTools: function () {
        try {
          if (window.__HP && typeof window.__HP.kvChatTools === 'function') return window.__HP.kvChatTools('') || [];
        } catch (e) {}
        return [];
      },
      onPhase: function (p) {
        if (!S.active) return;
        try { if (window.HPLive && HPLive.playing && HPLive.playing()) p = 'speaking'; } catch (eP) {}
        setPhase(p || 'listening');
      },
      onCaption: function (text) {
        if (!text) return;
        S.livePi = String(text);
        renderChat();
      },
      onGreeting: function (line) {
        if (!line) return;
        S.livePi = String(line);
        renderChat();
      },
      pushTurn: function (role, text) { pushVoiceTurn(role, text); },
      onHeard: function (text) {
        if (!text) return;
        S.liveUser = String(text);
        renderChat();
      },
      onVoice: function () { try { syncVoices(); } catch (e) {} },
      onLiveLost: function () {
        if (!S.active || S.closing) return;
        S.live = false;
        S.liveGaveUp = true;
        try { stopLiveApp(); } catch (e) {}
        setCaption(Xung() + ' nói đi, em đang nghe.');
        startListenNow();
      },
      onNeedTap: function () {
        S.needTap = true;
        setTap(true);
        setCaption('Chạm để nói tiếp');
      },
      onResume: function () { S.needTap = false; setTap(false); }
    };
  }

  async function tryLiveApp() {
    if (!window.HPLive || typeof HPLive.start !== 'function') return false;
    try { if (window.__HP_TEST_FORCE_LEGACY || S.liveGaveUp) return false; } catch (e) {}
    try { if (HPLive.gaveUp && HPLive.gaveUp()) return false; } catch (eG) { return false; }
    try { if (HPLive.enabled && !HPLive.enabled()) return false; } catch (eOn) { return false; }
    var ok = false;
    try {
      ok = await HPLive.start(appLiveHooks());
    } catch (e2) { ok = false; }
    if (!ok) {
      try { if (HPLive.active && HPLive.active()) HPLive.stop(); } catch (eS) {}
    }
    if (ok) {
      S.live = true;
      stopRec();
      stopAnalyser();
      setPhase(HPLive.phase() || 'listening');
      return true;
    }
    S.live = false;
    try { console.warn('PI in-app Live fallback', HPLive.fallbackReason && HPLive.fallbackReason()); } catch (e3) {}
    return false;
  }

  function stopLiveApp() {
    S.live = false;
    try { if (window.HPLive && HPLive.active && HPLive.active() && HPLive.mode && HPLive.mode() === 'app') HPLive.stop(); } catch (e) {}
  }

  function commitUtterance(force) {
    if (liveOn()) {
      var liveText = transcript();
      if (liveText) HPLive.handleHeard(liveText);
      return;
    }
    if (S.active && S.liveWait && !S.live && S.phase !== 'listening') {
      Promise.resolve(S.liveWait).then(function () {
        if (!S.active || S.closing) return;
        if (liveOn()) {
          var queued = transcript();
          if (queued) HPLive.handleHeard(queued);
        } else commitUtterance(true);
      });
      return;
    }
    if (!S.active || S.closing || S.phase !== 'listening') return;
    var text = transcript();
    if (!text) return;
    if (!force && S.lastResultAt && (now() - S.lastResultAt) < RESULT_SETTLE_MS) {
      if (S.silenceTimer) { clearTimeout(S.silenceTimer); S.silenceTimer = 0; }
      S.silenceTimer = setTimeout(function () {
        S.silenceTimer = 0;
        commitUtterance(false);
      }, RESULT_SETTLE_MS - (now() - S.lastResultAt) + 20);
      return;
    }
    text = correctDomain(text) || text;
    clearSilence();
    stopRec();
    stopAnalyser();
    S.finals = '';
    S.interim = '';
    pushVoiceTurn('user', text);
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
    unlockAudio();
    if (!S.active) {
      launchFromHome();
      return;
    }
    var talking = false;
    try { talking = !!(hp() && hp().speaking && hp().speaking()); } catch (e) {}
    try { if (liveOn() && HPLive.playing && HPLive.playing()) talking = true; } catch (eL) {}
    if ((S.phase === 'speaking' || talking) && S.phase !== 'listening') {
      try { hp() && hp().stop && hp().stop(); } catch (e) {}
      try { if (liveOn()) HPLive.interrupt(); } catch (e2) {}
      if (!liveOn()) resumeListen(true);
      else setPhase('listening');
      return;
    }
    if (S.phase === 'listening') {
      if (transcript()) {
        commitUtterance(true);
        return;
      }
      S.finals = '';
      S.interim = '';
      clearSilence();
      startListenNow();
      return;
    }
    if (S.needTap || S.phase === 'paused' || S.phase === 'idle' || S.phase === 'thinking') {
      setTap(false);
      resumeListen(true);
    }
  }

  function sendQuickText() {
    var inp = $('kv-jarvis-quick-in');
    var text = inp ? String(inp.value || '').trim() : '';
    if (!text) return;
    if (inp) inp.value = '';
    if (!S.active) openSession();
    if (!S.active || S.closing) return;
    if (liveOn()) {
      pushVoiceTurn('user', text);
      HPLive.handleHeard(text);
      return;
    }
    clearSilence();
    stopRec();
    stopAnalyser();
    S.finals = '';
    S.interim = '';
    S.emptyEnds = 0;
    pushVoiceTurn('user', text);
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

  function toggleMute() {
    var voice = hp();
    var off = false;
    try { off = !!(voice && voice.muted && voice.muted()); } catch (e) {}
    try {
      if (off) {
        voice && voice.setMuted && voice.setMuted(false);
        try { if (liveOn()) HPLive.setMuted(false); } catch (eL2) {}
        try { localStorage.setItem('kvvoice', '1'); } catch (e) {}
      } else {
        voice && voice.setMuted && voice.setMuted(true);
        voice && voice.stop && voice.stop();
        try { if (liveOn()) HPLive.setMuted(true); } catch (eL) {}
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
    clearTimeout(S.replyWait);
    clearTimeout(S.speakWatch);
    stopRec();
    stopAnalyser();
    try { hp() && hp().stop && hp().stop(); } catch (e) {}
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
  }

  function pauseForBackground() {
    if (!S.active) {
      stopWake();
      stopRec();
      stopAnalyser();
      return;
    }
    if (liveOn()) {
      try { HPLive.pauseForBackground && HPLive.pauseForBackground(); } catch (e) {}
      try { HPLive.flushPlayback && HPLive.flushPlayback(); } catch (e2) {}
      return;
    }
    haltAll();
    setTap(true);
    if (S.phase === 'listening' || S.phase === 'speaking' || S.phase === 'thinking') setPhase('paused');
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
    stopLiveApp();
    try { if (window.HPLive && HPLive.releaseAwake) HPLive.releaseAwake(true); } catch (eW) {}
    haltAll();
    setSettingsOpen(false);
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

  function agcSlot(key) {
    if (!S.agc) S.agc = {};
    if (!S.agc[key]) S.agc[key] = { floor: 0.002, peak: 0.012, smooth: 0, hist: [], histAt: 0 };
    return S.agc[key];
  }

  function visualAgc(key, level, dt) {
    var a = agcSlot(key);
    var x = Math.max(0, +level || 0);
    dt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    a.histAt += dt;
    if (a.histAt >= 0.05) {
      a.histAt = 0;
      a.hist.push(x);
      while (a.hist.length > 40) a.hist.shift();
    }
    var winMin = x;
    for (var i = 0; i < a.hist.length; i++) if (a.hist[i] < winMin) winMin = a.hist[i];
    if (winMin < a.floor) a.floor += (winMin - a.floor) * (1 - Math.exp(-dt / 0.35));
    else a.floor += (winMin - a.floor) * (1 - Math.exp(-dt / 1.2));
    if (x > a.peak) a.peak += (x - a.peak) * (1 - Math.exp(-dt / 0.03));
    else a.peak += (x - a.peak) * (1 - Math.exp(-dt / 1.5));
    var span = Math.max(0.006, a.peak - a.floor);
    var gate = Math.max(0.0015, a.floor * 0.45);
    var norm = x <= a.floor + gate ? 0 : (x - a.floor) / span;
    if (norm < 0) norm = 0;
    if (norm > 1) norm = 1;
    norm = Math.sqrt(norm);
    var k = norm > a.smooth ? 26 : 5.4;
    a.smooth += (norm - a.smooth) * (1 - Math.exp(-k * dt));
    a.gain = x > 0.0004 ? a.smooth / x : 0;
    return a.smooth;
  }

  function detailQ() {
    var q = S.detailQ == null ? 1 : S.detailQ;
    if (q < 0.5) q = 0.5;
    if (q > 1) q = 1;
    return q;
  }

  function fibNodes() {
    var N = 168 * detailQ();
    if (S.nodes && S.nodeN === N) return S.nodes;
    S.nodeN = N;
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

  var EMO_ALIAS = { neutral: 'vui_ve', happy: 'cuoi_lon', angry: 'tuc_gian', surprised: 'ngac_nhien', sad: 'buon', thinking: 'suy_nghi' };
  var EMO_OK = {
    vui_ve: 1, cuoi_lon: 1, yeu_thuong: 1, hung_phan: 1, buon: 1, khoc: 1, tuc_gian: 1, phan_no: 1,
    ngac_nhien: 1, thac_mac: 1, suy_nghi: 1, tinh_nghich: 1, dong_y: 1, cam_on: 1, buon_ngu: 1, chao_ban: 1
  };
  var EMO_COLOR = {
    vui_ve: '#3db4ff', cuoi_lon: '#c084fc', yeu_thuong: '#ff6ad5', hung_phan: '#ffd24a',
    buon: '#9ec8ff', khoc: '#3d8dff', tuc_gian: '#ff3b4a', phan_no: '#ff5a22',
    ngac_nhien: '#c084fc', thac_mac: '#4db7ff', suy_nghi: '#62c8ff', tinh_nghich: '#5ad4ff',
    dong_y: '#3dff8a', cam_on: '#ff7ad9', buon_ngu: '#6aa8ff', chao_ban: '#4db7ff'
  };

  function canonEmo(state) {
    state = String(state || 'vui_ve');
    if (EMO_ALIAS[state]) state = EMO_ALIAS[state];
    if (!EMO_OK[state]) state = 'vui_ve';
    return state;
  }

  function logEmotion(state, source) {
    try {
      if (window.HPLive && HPLive.noteEmotion) HPLive.noteEmotion(state, source);
    } catch (e) {}
  }

  function setEmotion(state, source) {
    try {
      state = canonEmo(state);
      var cur = S.emo || { name: 'vui_ve', from: 'vui_ve', at: 0, until: 0, poke: 0 };
      cur.from = cur.name || 'vui_ve';
      cur.name = state;
      cur.at = Date.now();
      cur.until = (state === 'vui_ve' || state === 'buon_ngu') ? 0 : Date.now() + 5000;
      cur.source = source || 'local';
      S.emo = cur;
      S.lastLiveAt = Date.now();
      logEmotion(state, cur.source);
      return state;
    } catch (e) {
      S.emo = { name: 'vui_ve', from: 'vui_ve', at: Date.now(), until: 0, poke: 0 };
      return 'vui_ve';
    }
  }

  function pokeOrb() {
    var now = Date.now();
    S.pokeAt = (S.pokeAt || []).filter(function (t) { return now - t <= 4000; });
    S.pokeAt.push(now);
    return setEmotion(S.pokeAt.length >= 3 ? 'phan_no' : 'tuc_gian', 'poke');
  }

  function currentEmotion() {
    var e = S.emo;
    if (!e) return 'vui_ve';
    if (e.name !== 'vui_ve' && e.name !== 'buon_ngu' && e.until && Date.now() > e.until) {
      e.from = e.name;
      e.name = 'vui_ve';
      e.at = Date.now();
      e.until = 0;
      logEmotion('vui_ve', 'decay');
    }
    return e.name || 'vui_ve';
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
    ctx.restore();
  }

  function hexRgb(hex) {
    var h = String(hex || '#3db4ff').replace('#', '');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function rgba(hex, a) {
    var c = hexRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  }

  function drawGlove(ctx, x, y, s, rot, wave) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot + (wave || 0));
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(245,250,255,0.96)';
    ctx.strokeStyle = 'rgba(180,220,255,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 6, 11, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (var i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(-7 + i * 4.6, -6, 2.3, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(10, 4, 3.2, 5.2, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawEye(ctx, x, y, kind, blink, glance, color) {
    ctx.save();
    ctx.translate(x + glance, y);
    if (blink || kind === 'closed' || kind === 'happy' || kind === 'sleep') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (kind === 'happy') ctx.arc(0, 2, 9, Math.PI * 1.15, Math.PI * 1.85);
      else if (kind === 'sad') ctx.arc(0, -2, 9, 0.2, Math.PI - 0.2);
      else ctx.arc(0, 0, 9, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.restore();
      return;
    }
    var glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.35, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#071018';
    ctx.beginPath();
    ctx.ellipse(0, 1, 12, kind === 'round' ? 14 : 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 9, kind === 'round' ? 10.5 : 9.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#041018';
    ctx.beginPath();
    ctx.arc(0.4, 2, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(-3.2, -2.2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-8, -7);
    ctx.quadraticCurveTo(-2, -12, 6, -8);
    ctx.stroke();
    ctx.restore();
  }

  function drawHeart(ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.bezierCurveTo(-10, -2, -6, -10, 0, -4);
    ctx.bezierCurveTo(6, -10, 10, -2, 0, 6);
    ctx.fill();
    ctx.restore();
  }

  function drawStar(ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * Math.PI * 2 / 5;
      var b = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
      ctx.lineTo(Math.cos(b) * s * 0.42, Math.sin(b) * s * 0.42);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function paintBubble(ctx, canvas, css, dpr, phase, t, levels, energy, expr, mixFrom, mix) {
    var color = EMO_COLOR[expr] || EMO_COLOR.vui_ve;
    var listen = phase === 'listening' ? energy : 0;
    var speak = phase === 'speaking' ? energy : 0;
    var fx = S.fx == null ? 1 : S.fx;
    var R = css * 0.34;
    var bob = Math.sin(t * 1.6) * css * 0.012;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (ctx.globalAlpha >= 1) ctx.clearRect(0, 0, css, css);
    ctx.save();
    ctx.translate(css / 2, css / 2 + bob);
    ctx.globalCompositeOperation = 'source-over';

    if (expr === 'phan_no') {
      for (var f = 0; f < 10; f++) {
        var fa = (f / 10) * Math.PI * 2 + t * 1.4;
        var fr = R * (1.02 + 0.08 * Math.abs(Math.sin(t * 8 + f)));
        ctx.fillStyle = f % 2 ? 'rgba(255,90,20,0.55)' : 'rgba(255,180,40,0.45)';
        ctx.beginPath();
        ctx.ellipse(Math.cos(fa) * fr, Math.sin(fa) * fr, 7, 14, fa, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.rotate(-0.42);
    ctx.strokeStyle = rgba(color, 0.35 + listen * 0.45);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.28, R * 0.38, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    var glass = ctx.createRadialGradient(-R * 0.2, -R * 0.25, R * 0.1, 0, 0, R);
    glass.addColorStop(0, 'rgba(18,28,48,0.15)');
    glass.addColorStop(0.72, 'rgba(4,8,16,0.82)');
    glass.addColorStop(1, rgba(color, 0.18));
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = rgba(color, 0.55 + listen * 0.35);
    ctx.lineWidth = 1;
    var traces = [
      [-0.62, -0.18, -0.28, -0.18, -0.28, 0.22],
      [0.62, -0.18, 0.28, -0.18, 0.28, 0.22],
      [-0.42, 0.48, 0, 0.48, 0.42, 0.48],
      [-0.5, -0.42, 0.5, -0.42]
    ];
    for (var tr = 0; tr < traces.length; tr++) {
      var pts = traces[tr];
      ctx.beginPath();
      ctx.moveTo(pts[0] * R, pts[1] * R);
      for (var pi = 2; pi < pts.length; pi += 2) ctx.lineTo(pts[pi] * R, pts[pi + 1] * R);
      ctx.stroke();
      if (fx) {
        var pulse = (t * 0.55 + tr * 0.2) % 1;
        var px = pts[0] * R + (pts[pts.length - 2] * R - pts[0] * R) * pulse;
        var py = pts[1] * R + (pts[pts.length - 1] * R - pts[1] * R) * pulse;
        ctx.fillStyle = rgba(color, 0.85);
        ctx.beginPath();
        ctx.arc(px, py, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgba(color, 0.8);
      ctx.beginPath();
      ctx.arc(pts[0] * R, pts[1] * R, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    var blink = false;
    if (!S.blinkAt) S.blinkAt = Date.now() + 4000;
    if (Date.now() > S.blinkAt) {
      blink = Date.now() < S.blinkAt + 140;
      if (Date.now() > S.blinkAt + 140) S.blinkAt = Date.now() + 3000 + Math.floor(Math.random() * 3000);
    }
    var glance = Math.sin(t * 0.7) * 2.2 + (phase === 'listening' ? 1.2 : 0);
    var eyeKind = 'open';
    if (expr === 'cuoi_lon' || expr === 'dong_y' || expr === 'cam_on') eyeKind = 'happy';
    if (expr === 'suy_nghi' || expr === 'buon_ngu') eyeKind = 'sleep';
    if (expr === 'buon' || expr === 'khoc') eyeKind = 'sad';
    if (expr === 'ngac_nhien') eyeKind = 'round';
    if (expr === 'yeu_thuong') eyeKind = 'heart';
    if (expr === 'hung_phan') eyeKind = 'star';
    var eyeY = -R * 0.06;
    var eyeDx = R * 0.30;
    if (eyeKind === 'heart') {
      drawHeart(ctx, -eyeDx, eyeY, 1.15, '#ff4fbf');
      drawHeart(ctx, eyeDx, eyeY, 1.15, '#ff4fbf');
    } else if (eyeKind === 'star') {
      drawStar(ctx, -eyeDx, eyeY, 11, '#ffe27a');
      drawStar(ctx, eyeDx, eyeY, 11, '#ffe27a');
    } else {
      drawEye(ctx, -eyeDx, eyeY, eyeKind, blink && eyeKind === 'open', glance, expr === 'phan_no' ? '#ffe566' : color);
      if (expr === 'tinh_nghich') drawEye(ctx, eyeDx, eyeY, 'closed', true, glance, color);
      else drawEye(ctx, eyeDx, eyeY, eyeKind, blink && eyeKind === 'open', glance, expr === 'phan_no' ? '#ffe566' : color);
    }
    if (expr === 'tuc_gian' || expr === 'phan_no') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-eyeDx - 10, eyeY - 14);
      ctx.lineTo(-eyeDx + 8, eyeY - 8);
      ctx.moveTo(eyeDx + 10, eyeY - 14);
      ctx.lineTo(eyeDx - 8, eyeY - 8);
      ctx.stroke();
    }
    if (expr === 'tuc_gian') {
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(R * 0.42, -R * 0.42);
      ctx.lineTo(R * 0.5, -R * 0.52);
      ctx.lineTo(R * 0.46, -R * 0.58);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255,120,170,0.85)';
    for (var b = 0; b < 3; b++) {
      ctx.save();
      ctx.translate(-R * 0.42 + b * 4, R * 0.16);
      ctx.rotate(-0.6);
      ctx.fillRect(0, 0, 2.2, 7);
      ctx.restore();
      ctx.save();
      ctx.translate(R * 0.34 + b * 4, R * 0.16);
      ctx.rotate(-0.6);
      ctx.fillRect(0, 0, 2.2, 7);
      ctx.restore();
    }

    var mouthOpen = speak > 0.18 ? Math.min(1, speak) : 0;
    ctx.fillStyle = expr === 'phan_no' ? '#ffd0d0' : '#ff8ec8';
    ctx.strokeStyle = '#ff8ec8';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    if (expr === 'ngac_nhien' || expr === 'khoc' || mouthOpen > 0.25) {
      ctx.beginPath();
      ctx.ellipse(0, R * 0.22, 7, 5 + mouthOpen * 8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (expr === 'buon' || expr === 'tuc_gian' || expr === 'phan_no') {
      ctx.beginPath();
      ctx.arc(0, R * 0.28, 8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (expr === 'buon_ngu' || expr === 'suy_nghi') {
      ctx.beginPath();
      ctx.arc(0, R * 0.2, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, R * 0.16, 9, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }

    if (expr === 'buon' || expr === 'khoc') {
      ctx.fillStyle = 'rgba(90,180,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(-eyeDx, eyeY + 16, 3, expr === 'khoc' ? 16 : 7, 0, 0, Math.PI * 2);
      ctx.fill();
      if (expr === 'khoc') {
        ctx.beginPath();
        ctx.ellipse(eyeDx, eyeY + 16, 3, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (expr === 'cuoi_lon' || expr === 'ngac_nhien' || expr === 'chao_ban' || expr === 'tinh_nghich') {
      ctx.fillStyle = color;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText(expr === 'ngac_nhien' ? '!!' : '✦', R * 0.62, -R * 0.55);
    }
    if (expr === 'thac_mac') {
      ctx.fillStyle = color;
      ctx.font = '700 22px Inter, sans-serif';
      ctx.fillText('?', R * 0.55, -R * 0.42);
      drawGlove(ctx, R * 0.42, R * 0.42, 0.85, -0.4, 0);
    }
    if (expr === 'suy_nghi' || expr === 'cam_on') {
      drawGlove(ctx, -R * 0.28, R * 0.48, 0.8, 0.5, 0);
      drawGlove(ctx, R * 0.28, R * 0.48, 0.8, -0.5, 0);
    }
    if (expr === 'cam_on') drawHeart(ctx, 0, R * 0.42, 1.3, '#ff5ec8');
    if (expr === 'dong_y') {
      drawGlove(ctx, -R * 0.72, R * 0.15, 0.9, -0.2, 0);
      drawGlove(ctx, R * 0.72, R * 0.15, 0.9, 0.2, 0);
    }
    if (expr === 'chao_ban') drawGlove(ctx, R * 0.78, -R * 0.05, 0.95, 0.3, Math.sin(t * 8) * 0.35);
    if (expr === 'buon_ngu') {
      ctx.fillStyle = rgba(color, 0.9);
      ctx.font = '700 14px Inter, sans-serif';
      ctx.fillText('Z', R * 0.55, -R * 0.48);
      ctx.font = '700 10px Inter, sans-serif';
      ctx.fillText('z', R * 0.7, -R * 0.62);
    }
    if (expr === 'yeu_thuong') {
      drawHeart(ctx, -R * 0.7, -R * 0.45, 0.55, '#ff6ad5');
      drawHeart(ctx, R * 0.72, -R * 0.28, 0.4, '#ff6ad5');
    }

    ctx.save();
    ctx.rotate(-0.42);
    ctx.strokeStyle = rgba(color, 0.85 + listen * 0.15);
    ctx.lineWidth = 3.4;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.28, R * 0.38, 0, 0, Math.PI);
    ctx.stroke();
    if (fx) {
      var streak = (t * 0.8) % 1;
      var sa = streak * Math.PI;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(Math.cos(sa) * R * 1.28, Math.sin(sa) * R * 0.38, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.shadowColor = color;
    ctx.shadowBlur = 16 + listen * 10;
    ctx.strokeStyle = rgba(color, 0.95);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.98, -2.5, -0.7);
    ctx.stroke();
    ctx.strokeStyle = rgba(color, 0.45);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.62, R * 0.42, R * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(color, 0.55);
    ctx.beginPath();
    ctx.ellipse(0, R * 0.92, R * 0.34, R * 0.08, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (mix < 1 && mixFrom && mixFrom !== expr) {
      ctx.globalAlpha = 1 - mix;
    }
    ctx.restore();
    try {
      canvas.dataset.emotion = expr;
      canvas.dataset.amp = String(Math.round(energy * 100));
      canvas.dataset.phase = phase;
      var coreScale = 1 + Math.max(0, energy - 0.12) * 0.38;
      if (coreScale > 1.35) coreScale = 1.35;
      canvas.dataset.core = String(Math.round(coreScale * 100));
    } catch (eD) {}
  }

  function paintOrb(ctx, canvas, css, dpr, phase, t, dt, levels) {
    if (!ctx || !canvas || !css) return;
    var raw = 0.16;
    if (phase === 'listening') raw = 0.16;
    else if (phase === 'thinking') raw = 0.36 + 0.08 * Math.sin(t * 2.2);
    else if (phase === 'speaking') raw = 0.22;
    else raw = 0.14 + 0.05 * Math.sin(t * 1.15);
    if (levels) {
      var micLv = visualAgc('mic', +levels.mic || 0, dt);
      var outLv = visualAgc('out', +levels.out || 0, dt);
      if (phase === 'listening') raw = 0.08 + micLv * 0.88;
      else if (phase === 'speaking') raw = 0.08 + outLv * 0.88;
      else raw = Math.max(raw, 0.12 + micLv * 0.2);
      if (micLv > 0.2 || outLv > 0.2) S.lastLiveAt = Date.now();
    } else if (phase === 'listening') {
      raw = listenLevel(t);
    }
    var vis = S.vis;
    var attack = raw > vis.energy ? 18 : 5.2;
    vis.energy = spring(vis.energy, raw, attack, dt);
    var energy = vis.energy;
    if (phase === 'thinking' && currentEmotion() === 'vui_ve') setEmotion('suy_nghi', 'phase');
    if (!S.lastLiveAt) S.lastLiveAt = Date.now();
    if (Date.now() - S.lastLiveAt > 60000 && currentEmotion() === 'vui_ve') setEmotion('buon_ngu', 'idle');
    var emo = S.emo || { name: 'vui_ve', from: 'vui_ve', at: 0 };
    var expr = currentEmotion();
    var mix = Math.max(0, Math.min(1, (Date.now() - (emo.at || 0)) / 300));
    if (mix < 1 && emo.from && emo.from !== expr) {
      paintBubble(ctx, canvas, css, dpr, phase, t, levels, energy, canonEmo(emo.from), emo.from, 1);
      ctx.globalAlpha = mix;
      paintBubble(ctx, canvas, css, dpr, phase, t, levels, energy, expr, emo.from, 1);
      ctx.globalAlpha = 1;
    } else {
      paintBubble(ctx, canvas, css, dpr, phase, t, levels, energy, expr, emo.from, mix);
    }
  }

  function noteFrame(ms) {
    S.frameMs = S.frameMs ? S.frameMs * 0.85 + ms * 0.15 : ms;
    S.frameN = (S.frameN || 0) + 1;
    if (S.frameN > 24 && S.frameMs > 20) {
      S.fx = 0;
      S.detailQ = 0.5;
      S.nodes = null;
      S.frameN = 0;
      S.frameMs = 16;
    }
  }

  function paintAll(ts) {
    if (document.hidden) return;
    var tPaint = (typeof performance !== 'undefined' && performance.now) ? performance.now() : now();
    var stamp = (typeof ts === 'number' && ts) ? ts : tPaint;
    var dt = S.lastTs ? Math.min(0.05, Math.max(0.001, (stamp - S.lastTs) / 1000)) : 0.016;
    S.lastTs = stamp;
    S.lastPaintAt = now();
    var t = (now() - (S.t0 || now())) / 1000;
    try {
      if (S.active && S.canvas) {
        if (!S.cssSize || S.canvas.width < 4) resizeCanvas();
        if (!S.ctx) S.ctx = S.canvas.getContext('2d', { alpha: true });
        var liveLv = null;
        try { if (liveOn() && window.HPLive && HPLive.levels) liveLv = HPLive.levels(); } catch (eLv) {}
        paintOrb(S.ctx, S.canvas, S.cssSize, S.dpr, S.phase, t, dt, liveLv);
      }
      var miniBtn = document.getElementById('kv-mini-orb') || document.getElementById('kv-jarvis-mini');
      if (miniBtn && !miniBtn.hidden && S.mini && S.miniCtx) {
        if (S.mini.width < 4) resizeMini();
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        paintOrb(S.miniCtx, S.mini, S.miniSize, dpr, S.wakeOn ? 'listening' : 'idle', t, dt);
      }
    } catch (e) {}
    noteFrame(((typeof performance !== 'undefined' && performance.now) ? performance.now() : now()) - tPaint);
  }

  function draw(ts) {
    S.raf = 0;
    if (document.hidden) return;
    paintAll(ts);
    scheduleDraw();
  }

  function scheduleDraw() {
    if (S.raf || document.hidden) return;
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
    try {
      if (window.HPLive && HPLive.active && HPLive.active() && HPLive.mode && HPLive.mode() === 'gate') HPLive.stop();
    } catch (eG) {}
    if (S.active && $('kv-jarvis-overlay') && !$('kv-jarvis-overlay').hidden) {
      unlockAudio();
      try { syncAgentBadge(); } catch (e) {}
      if (S.phase !== 'listening' && S.phase !== 'thinking' && S.phase !== 'speaking') startListenNow();
      syncHomeUi();
      return;
    }
    S.active = true;
    try { if (window.HPLive && HPLive.captureThenUnlock) HPLive.captureThenUnlock(); } catch (eCap) {}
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
    var ov = $('kv-jarvis-overlay');
    ov.hidden = false;
    muteUi();
    fillVoices();
    syncAgentBadge();
    loadVoiceChat();
    S.liveUser = '';
    S.livePi = '';
    setCaption('');
    renderChat();
    setTap(false);
    setPhase('connecting');
    startDraw();
    requestAnimationFrame(function () { resizeCanvas(); paintAll(); });
    setTimeout(function () { resizeCanvas(); paintAll(); }, 60);
    try { if (window.HPLive && HPLive.holdAwake) HPLive.holdAwake(); } catch (eW) {}
    var forceLegacy = false;
    try { forceLegacy = !!window.__HP_TEST_FORCE_LEGACY; } catch (eF) {}
    if (forceLegacy || !window.HPLive) {
      try { if (window.HPLive && HPLive.logEngine) HPLive.logEngine('old', 'legacy-test'); } catch (eL) {}
      setCaption('');
      setPhase('listening');
      startListenNow();
    } else {
      S.liveWait = (async function () {
        try {
          if (window.__HP && typeof window.__HP.waitIdentity === 'function') await window.__HP.waitIdentity(4000);
        } catch (eW) {}
        if (!S.active || S.closing) return false;
        var on = false;
        try { on = !!(HPLive.enabled && HPLive.enabled()); } catch (eOn) { on = false; }
        if (!on) {
          try { HPLive.logEngine && HPLive.logEngine('old', HPLive.reason ? HPLive.reason() : 'not-admin'); } catch (eR) {}
          return false;
        }
        return tryLiveApp();
      })().then(function (ok) {
        if (!S.active || S.closing) return;
        if (!ok) {
          setCaption('');
          startListenNow();
          watchLiveUpgrade();
        } else {
          setCaption('PI đang nghe…');
          setStatus('PI đang nghe');
          setPhase('listening');
        }
      });
    }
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
    if (liveOn() && isFinal !== false) {
      HPLive.handleHeard(String(text || '').trim());
      return;
    }
    S.phase = 'listening';
    var t = String(text || '').trim();
    if (!t) return;
    if (isFinal === false) {
      S.interim = t;
      S.lastFinal = false;
    } else {
      S.finals = mergeHeard(S.finals, t);
      S.interim = '';
      S.lastFinal = true;
    }
    S.lastResultAt = now();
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
      if (document.hidden) {
        stopWake();
        pauseForBackground();
        if (S.raf) cancelAnimationFrame(S.raf);
        S.raf = 0;
      } else {
        refreshHomeUi();
        scheduleDraw();
        if (!liveOn() && S.active && (S.phase === 'paused' || S.phase === 'listening')) {
          resumeListen(true);
        }
        if (S.wakeOn && !S.active) startWake();
      }
    });
    window.addEventListener('pagehide', function () {
      stopWake();
      pauseForBackground();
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
    SILENCE_HOLD_MS: SILENCE_HOLD_MS,
    SILENCE_FINAL_MS: SILENCE_FINAL_MS,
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
    commit: function () { commitUtterance(true); },
    correctDomain: correctDomain,
    mergeHeard: mergeHeard,
    tapOrb: onOrbTap,
    setEmotion: setEmotion,
    pokeOrb: pokeOrb,
    emotion: currentEmotion,
    frameMs: function () { return S.frameMs || 0; },
    detail: detailQ,
    syncVoices: syncVoices,
    openSettings: function () { setSettingsOpen(true); },
    closeSettings: function () { setSettingsOpen(false); },
    settingsOpen: settingsOpen,
    syncAgent: syncAgentBadge,
    syncChat: renderChat,
    holdsMic: holdsMic,
    pauseForBackground: pauseForBackground,
    live: liveOn,
    exclusiveMic: exclusiveMic,
    usedGetUserMedia: function () { return !!S.usedGum; },
    wakeEnabled: function () { return !!S.wakeOn; },
    setWakeEnabled: function (on) { setWakeEnabled(!!on, true); },
    launch: launchFromHome,
    syncHome: refreshHomeUi,
    refreshHome: refreshHomeUi,
    paintOrb: function (canvas, phase, levels) {
      if (!canvas) return;
      var css = canvas.clientWidth || canvas.width || 280;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var bw = Math.max(2, Math.round(css * dpr));
      var bh = Math.max(2, Math.round(css * dpr));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      var ctx = canvas.getContext('2d', { alpha: true });
      if (!S.t0) S.t0 = now();
      var t = (now() - S.t0) / 1000;
      paintOrb(ctx, canvas, css, dpr, phase || 'idle', t, 0.016, levels);
    }
  };
  window.openKV = function () { launchFromHome(); };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
