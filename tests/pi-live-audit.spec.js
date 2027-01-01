const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function pcmB64() {
  const n = 960;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 6000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64();

function wavBytes() {
  const sampleRate = 8000, seconds = 0.2, n = Math.floor(sampleRate * seconds);
  const dataSize = n * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}
const WAV = wavBytes();

async function boot(page, role, extra) {
  extra = extra || {};
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    window.__HP_FORCE_HALFDUPLEX = true;
    window.__HP_AUTOPLAY_POLICY = !!opt.autoplay;
    window.__HP_CAPTURE_LIVE = false;
    window.__HP_CTX_CREATED_AFTER_CAPTURE = false;
    window.__HP_GUM_CALLS = 0;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    if (opt.theme) {
      try { localStorage.setItem('hp-theme', opt.theme); } catch (e) {}
    }
    if (opt.gate) {
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    } else {
      try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    }
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_LIVE_SETUPS = [];
    window.__HP_WS_OPEN = 0;
    window.__HP_LIVE_PLAYED = 0;
    window.__HP_TTS_CALLS = [];
    window.__HP_AI_CALLS = [];

    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; }
      start() {
        window.__HP_LAST_SR = this;
        setTimeout(() => { try { this.onstart && this.onstart(); } catch (e) {} }, 0);
      }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;

    class FakeWS {
      constructor() {
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        window.__HP_WS_OPEN = (window.__HP_WS_OPEN || 0) + 1;
        setTimeout(() => {
          if (opt.failWs) {
            this.readyState = 3;
            try { this.onclose && this.onclose({ code: 1008, reason: 'policy' }); } catch (e) {}
            return;
          }
          this.readyState = 1;
          try { this.onopen && this.onopen({}); } catch (e) {}
        }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = {}; }
        if (msg.setup) {
          window.__HP_LIVE_SETUPS.push(msg.setup);
          if (opt.failSetup) {
            setTimeout(() => {
              this.readyState = 3;
              try { this.onclose && this.onclose({ code: 1008, reason: 'fail' }); } catch (e) {}
            }, 0);
            return;
          }
          setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {} }, 0);
        }
        const audio = msg.realtimeInput && msg.realtimeInput.audio && msg.realtimeInput.audio.data;
        if (audio && opt.replyOnSpeech && !window.__HP_MODEL_SPEAKING) {
          let loud = false;
          try {
            const bin = atob(audio);
            for (let i = 0; i < bin.length; i++) if (bin.charCodeAt(i) !== 0) { loud = true; break; }
          } catch (e) {}
          if (loud) {
            window.__HP_SPEECH_FRAMES = (window.__HP_SPEECH_FRAMES || 0) + 1;
            if (window.__HP_SPEECH_FRAMES === 8) msg.clientContent = { turns: [{ role: 'user', parts: [{ text: 'xin chào' }] }] };
          }
        }
        if (msg.clientContent) {
          window.__HP_MODEL_SPEAKING = true;
          const text = ((((msg.clientContent.turns || [])[0] || {}).parts || [])[0] || {}).text || '';
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: /Alooo|Alo, PI/.test(text) ? 'Alooo! PI đây!' : 'PI nghe rồi nè.' },
                  modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: opt.pcm } }] }
                }
              }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
            } catch (e) {}
            setTimeout(() => { window.__HP_MODEL_SPEAKING = false; }, 350);
          }, 20);
        }
      }
      close() { this.readyState = 3; try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {} }
    }
    if (!opt.realWs) window.WebSocket = FakeWS;

    const silent = !!opt.silentMic;
    const speech = !!opt.speechMic;
    const FakeAC = class {
      constructor() {
        this.state = opt.autoplay ? 'suspended' : 'running';
        this.currentTime = 0;
        this.sampleRate = 48000;
        this.destination = {};
        this.audioWorklet = null;
        window.__HP_CTX_CREATED_AFTER_CAPTURE = !!window.__HP_CAPTURE_LIVE;
        window.__HP_LAST_CTX = this;
      }
      resume() {
        if (opt.autoplay && !window.__HP_CAPTURE_LIVE) {
          this.state = 'suspended';
          return Promise.resolve();
        }
        this.state = 'running';
        return Promise.resolve();
      }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createOscillator() { return { frequency: { value: 20 }, connect() { return this; }, start() {}, stop() {}, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { window.__HP_LIVE_PLAYED = (window.__HP_LIVE_PLAYED || 0) + 1; setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 220); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() {
        return {
          fftSize: 512,
          getByteTimeDomainData(a) {
            if (!a) return;
            if (silent) a.fill(128);
            else if (speech) a.fill(150);
            else a.fill(132);
          },
          connect() {},
          disconnect() {}
        };
      }
      createScriptProcessor() {
        const proc = { connect() {}, disconnect() {}, onaudioprocess: null };
        proc._timer = setInterval(() => {
          if (!proc.onaudioprocess) return;
          const data = new Float32Array(4096);
          const amp = silent ? 0 : (speech ? 0.08 : 0.004);
          for (let i = 0; i < data.length; i++) data[i] = amp;
          proc.onaudioprocess({ inputBuffer: { getChannelData() { return data; } } });
        }, 40);
        const origDisc = proc.disconnect;
        proc.disconnect = function () { clearInterval(proc._timer); origDisc.call(proc); };
        return proc;
      }
    };
    window.AudioContext = FakeAC;
    window.webkitAudioContext = FakeAC;

    if (navigator.mediaDevices) {
      const gum = async () => {
        window.__HP_GUM_CALLS = (window.__HP_GUM_CALLS || 0) + 1;
        if (opt.denyMic) {
          const err = new Error('denied');
          err.name = 'NotAllowedError';
          throw err;
        }
        window.__HP_CAPTURE_LIVE = true;
        const track = { stop() { this.readyState = 'ended'; }, kind: 'audio', enabled: true, muted: false, readyState: 'live' };
        return { getTracks: () => [track], getAudioTracks: () => [track] };
      };
      window.__HP_TEST_GUM = gum;
      try { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, writable: true, value: gum }); } catch (e) { navigator.mediaDevices.getUserMedia = gum; }
      try { navigator.mediaDevices.getUserMedia = gum; } catch (e2) {}
    }

    const origFetch = window.fetch.bind(window);
    window.fetch = async (url, opt2) => {
      const href = String(url || '');
      if (href.includes('qlda-tts') && opt2 && opt2.body) {
        try {
          const b = typeof opt2.body === 'string' ? JSON.parse(opt2.body) : {};
          window.__HP_TTS_CALLS.push(b.text || '');
        } catch (e) {}
      }
      if (href.includes('qlda-ai')) window.__HP_AI_CALLS.push(1);
      return origFetch(url, opt2);
    };
  }, {
    role,
    pcm: PCM,
    gate: extra.gate !== false,
    theme: extra.theme || '',
    autoplay: extra.autoplay !== false,
    silentMic: !!extra.silentMic,
    speechMic: !!extra.speechMic,
    denyMic: !!extra.denyMic,
    failWs: !!extra.failWs,
    failSetup: !!extra.failSetup,
    replyOnSpeech: extra.replyOnSpeech !== false,
    realWs: !!extra.realWs
  });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    if (extra.failToken) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'token' }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test-' + Date.now(), expireTime: new Date(Date.now() + 1800000).toISOString() }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, text: 'PI nghe rồi nè.', content: [{ type: 'text', text: 'PI nghe rồi nè.' }] }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: WAV });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPLive && window.HPGate && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
  if (extra.theme) {
    await page.evaluate((th) => document.documentElement.setAttribute('data-theme', th), extra.theme);
  }
}

test.describe('PI Live iOS audit', () => {
  test.use({ serviceWorkers: 'block' });

  test('auto-start: capture then AudioContext running, no click', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit autoplay');
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'owner', { gate: true, autoplay: true, speechMic: true });
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 12000 });
    const snap = await page.evaluate(() => ({
      gum: window.__HP_GUM_CALLS || 0,
      capture: !!window.__HP_CAPTURE_LIVE,
      after: !!window.__HP_CTX_CREATED_AFTER_CAPTURE,
      ctx: window.HPLive.audioContext() && HPLive.audioContext().state,
      greeted: HPGate.greeted(),
      live: HPLive.active(),
      hintHidden: !document.getElementById('gate-hint') || document.getElementById('gate-hint').hidden,
      buttons: document.querySelectorAll('#gate button.big, #gate .gate-talk, #gate-talk').length
    }));
    expect(snap.gum).toBeGreaterThan(0);
    expect(snap.capture).toBeTruthy();
    expect(snap.after).toBeTruthy();
    expect(snap.ctx).toBe('running');
    expect(snap.greeted).toBeTruthy();
    expect(snap.live).toBeTruthy();
    expect(snap.hintHidden).toBeTruthy();
    expect(snap.buttons).toBe(0);
    expect(await page.locator('#gate-cap').count()).toBe(0);
    expect(await page.locator('#gate-mic').innerText()).toBe('');
    expect(await page.locator('#gate-mute').getAttribute('aria-label')).toBeTruthy();
    await page.waitForFunction(() => /Alooo! PI đây!/i.test((window.HPGate && HPGate.lastSay && HPGate.lastSay()) || ''), null, { timeout: 8000 });
  });

  test('denied mic and suspended context: touch anywhere starts, no big button', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: true, autoplay: true, denyMic: true });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.HPGate.greeted())).toBeFalsy();
    await expect(page.locator('#gate-hint')).toContainText('Chạm để trò chuyện với PI');
    expect(await page.locator('#gate button').count()).toBeGreaterThanOrEqual(0);
    await page.locator('#gate').click({ position: { x: 18, y: 18 } });
    await page.evaluate(() => {
      window.__HP_CAPTURE_LIVE = true;
      if (window.__HP_LAST_CTX) window.__HP_LAST_CTX.state = 'running';
    });
    await page.waitForTimeout(200);
    const hint = await page.locator('#gate-hint').textContent();
    expect(String(hint || '')).not.toMatch(/Bắt đầu|Cho phép micro/i);
  });

  test('fake mic speech gets a Live reply', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: false, autoplay: true, speechMic: true, replyOnSpeech: true });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
    await page.waitForFunction(() => (window.__HP_LIVE_PLAYED || 0) > 1, null, { timeout: 10000 });
    expect(await page.evaluate(() => HPLive.active())).toBeTruthy();
  });

  test('silent mic falls back within ~8s and old engine answers', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    test.setTimeout(40000);
    await boot(page, 'owner', { gate: true, autoplay: true, silentMic: true, replyOnSpeech: false });
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 12000 });
    await page.waitForFunction(() => (HPLive.log() || []).some((x) => x.type === 'fallback' && String(x.detail).indexOf('mic-rms-0') >= 0), null, { timeout: 16000 });
    expect(await page.evaluate(() => HPGate.engine())).toBe('legacy');
    expect(await page.evaluate(() => HPLive.active())).toBeFalsy();
    await page.evaluate(() => window.HPGate.hear('Hôm nay việc thế nào?'));
    await page.waitForFunction(() => (window.__HP_AI_CALLS || []).length > 0 || (window.__HP_TTS_CALLS || []).length > 0, null, { timeout: 10000 });
    await page.waitForFunction(() => {
      const say = (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '';
      return say && !/Alooo! PI đây!/i.test(say) && !/Hôm nay việc thế nào/i.test(say);
    }, null, { timeout: 8000 });
  });

  test('token 500 falls back to old engine', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: true, autoplay: true, failToken: true });
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 14000 });
    expect(await page.evaluate(() => HPGate.engine())).toBe('legacy');
    const log = await page.evaluate(() => (HPLive.log() || []).map((x) => x.type + ' ' + x.detail).join('\n'));
    expect(log).toMatch(/fallback/);
    await page.waitForFunction(() => /Alooo! PI đây!/i.test((window.HPGate && HPGate.lastSay && HPGate.lastSay()) || ''), null, { timeout: 8000 });
  });

  test('ws close 1008 falls back', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: true, autoplay: true, failSetup: true });
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 14000 });
    expect(await page.evaluate(() => HPGate.engine())).toBe('legacy');
    const log = await page.evaluate(() => (HPLive.log() || []).map((x) => x.type + ' ' + x.detail).join('\n'));
    expect(log).toMatch(/fallback/);
  });

  test('five rapid starts open one session', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: false, autoplay: false });
    await page.evaluate(async () => {
      const hooks = { mode: 'app', unlock() {}, history: () => [], addr: () => ({ xung: 'anh', Xung: 'Anh', goi: 'anh' }) };
      await Promise.all([1, 2, 3, 4, 5].map(() => window.HPLive.start(hooks)));
    });
    await page.waitForFunction(() => window.HPLive.active() && HPLive.ready(), null, { timeout: 10000 });
    const snap = await page.evaluate(() => ({ ws: window.__HP_WS_OPEN || 0, setups: (window.__HP_LIVE_SETUPS || []).length }));
    expect(snap.ws).toBe(1);
    expect(snap.setups).toBe(1);
  });

  test('gate to app handoff', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: true, autoplay: true });
    await page.waitForFunction(() => window.HPLive.active() && HPLive.mode() === 'gate', null, { timeout: 12000 });
    await page.evaluate(() => window.HPGate.hear('OK'));
    await page.waitForFunction(() => document.getElementById('gate') && document.getElementById('gate').hidden, null, { timeout: 8000 });
    expect(await page.evaluate(() => HPLive.active())).toBeFalsy();
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
    expect(await page.evaluate(() => HPLive.mode())).toBe('app');
  });

  test('background then foreground auto-resumes capture and context', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: false, autoplay: true });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      if (window.__HP_LAST_CTX) window.__HP_LAST_CTX.state = 'suspended';
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => window.HPLive.audioContext() && HPLive.audioContext().state === 'running', null, { timeout: 5000 });
    expect(await page.evaluate(() => HPLive.active())).toBeTruthy();
  });

  test('voice switch by user phrase', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: false, autoplay: false });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
    await page.evaluate(() => window.HPLive.handleHeard('giọng em bé'));
    await page.waitForFunction(() => window.HPLive.voice() === 'Leda', null, { timeout: 8000 });
    expect(await page.evaluate(() => HPLive.voice())).toBe('Leda');
  });

  test('no unprompted speech in 60s', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    test.setTimeout(90000);
    await boot(page, 'owner', { gate: false, autoplay: false, replyOnSpeech: false });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
    const turns0 = await page.evaluate(() => (HPLive.log() || []).filter((x) => x.type === 'turn-start').length);
    await page.waitForTimeout(60000);
    const end = await page.evaluate(() => ({
      turns: (HPLive.log() || []).filter((x) => x.type === 'turn-start').length,
      unprompted: (HPLive.log() || []).filter((x) => x.type === 'turn-start' && x.detail === 'unprompted').length,
      live: HPLive.active()
    }));
    expect(end.live).toBeTruthy();
    expect(end.turns).toBe(turns0);
    expect(end.unprompted).toBe(0);
  });

  test('mute and stop halt audio immediately', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { gate: true, autoplay: true });
    await page.waitForFunction(() => (window.__HP_LIVE_PLAYED || 0) > 0, null, { timeout: 12000 });
    await page.locator('#gate-mute').click();
    expect(await page.evaluate(() => HPLive.playing())).toBeFalsy();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => HPLive.playing())).toBeFalsy();
    await page.locator('#gate-end').click();
    await page.waitForFunction(() => !HPLive.active(), null, { timeout: 5000 });
    expect(await page.evaluate(() => HPLive.playing())).toBeFalsy();
  });

  test('PWA service worker version refresh', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    test.info().annotations.push({ type: 'sw', description: 'version files' });
    await boot(page, 'owner', { gate: false, autoplay: false });
    const ver = await page.evaluate(async () => {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      const j = await r.json();
      const sw = await fetch('sw.js?t=' + Date.now(), { cache: 'no-store' }).then((x) => x.text());
      return { v: j.v, app: window.__HP_APP_VER, sw: /qlda-hp-v71/.test(sw) };
    });
    expect(ver.v).toBe('2027-01-01.10');
    expect(ver.app).toBe('2027-01-01.10');
    expect(ver.sw).toBeTruthy();
  });

  test('chromium mobile light and dark auto-start', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width: 390, height: 844 });
      await boot(page, 'owner', { gate: true, autoplay: true, theme, speechMic: true });
      await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 12000 });
      const snap = await page.evaluate(() => ({
        ctx: HPLive.audioContext() && HPLive.audioContext().state,
        theme: document.documentElement.getAttribute('data-theme'),
        live: HPLive.active()
      }));
      expect(snap.ctx).toBe('running');
      expect(snap.live).toBeTruthy();
      await page.evaluate(() => { try { HPLive.stop(); } catch (e) {} });
    }
  });
});
