const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function pcmB64(samples) {
  const n = samples || 480;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 4000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64(960);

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

async function bootLive(page, role, extra) {
  extra = extra || {};
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    try { if (opt.role !== 'owner') localStorage.setItem('hp-pi-live-beta', '1'); } catch (e) {}
    try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_TEST_GATE_GESTURE = true;
    window.__HP_LIVE_SENT = [];
    window.__HP_LIVE_SETUPS = [];
    window.__HP_LIVE_PLAYED = 0;
    window.__HP_WAKELOCK = false;
    window.__HP_LIVE_CLOSED = 0;

    class FakeWS {
      constructor(url) {
        this.url = String(url || '');
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        window.__HP_LIVE_WS_URL = this.url;
        setTimeout(() => {
          this.readyState = 1;
          try { this.onopen && this.onopen({}); } catch (e) {}
        }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = { raw: String(raw) }; }
        window.__HP_LIVE_SENT.push(msg);
        if (msg.setup) {
          window.__HP_LIVE_SETUPS.push(msg.setup);
          const fail = !!opt.failSetup;
          setTimeout(() => {
            if (fail) {
              this.readyState = 3;
              try { this.onclose && this.onclose({ code: 1008, reason: 'fail' }); } catch (e) {}
              return;
            }
            try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {}
          }, 0);
        }
        if (msg.clientContent) {
          const text = (((msg.clientContent.turns || [])[0] || {}).parts || [])[0];
          const said = (text && text.text) || '';
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: /Alooo/.test(said) ? 'Alooo! PI đây!' : 'PI nghe rồi nè.' },
                  modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: opt.pcm } }] }
                }
              }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
            } catch (e) {}
          }, 20);
        }
      }
      close() {
        this.readyState = 3;
        window.__HP_LIVE_CLOSED = (window.__HP_LIVE_CLOSED || 0) + 1;
        try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {}
      }
    }
    if (!opt.failWs) window.WebSocket = FakeWS;

    const FakeAC = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; this.audioWorklet = null; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: c || 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, _t: 0, connect() { return this; }, disconnect() {}, start() { window.__HP_LIVE_PLAYED = (window.__HP_LIVE_PLAYED || 0) + 1; src._t = setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 400); }, stop() { try { clearTimeout(src._t); } catch (e) {} try { if (src.onended) src.onended(); } catch (e2) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, getByteTimeDomainData(a) { if (a) a.fill(132); }, connect() {}, disconnect() {} }; }
      createScriptProcessor() {
        const proc = { connect() {}, disconnect() {}, onaudioprocess: null };
        proc._timer = setInterval(() => {
          if (!proc.onaudioprocess) return;
          const data = new Float32Array(4096);
          for (let i = 0; i < data.length; i++) data[i] = 0.004;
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
      navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true, muted: false }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true, muted: false }] });
    }
    try {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async () => {
            window.__HP_WAKELOCK = true;
            window.__HP_AWAKE = true;
            return { release: async () => { window.__HP_WAKELOCK = false; window.__HP_AWAKE = false; }, addEventListener() {} };
          }
        }
      });
    } catch (e) {
      navigator.wakeLock = {
        request: async () => {
          window.__HP_WAKELOCK = true;
          window.__HP_AWAKE = true;
          return { release: async () => { window.__HP_WAKELOCK = false; }, addEventListener() {} };
        }
      };
    }
  }, { role, failWs: !!extra.failWs, failSetup: !!extra.failSetup, pcm: PCM });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    if (extra.failToken) {
      await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'token' }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test', expireTime: new Date(Date.now() + 1800000).toISOString() }) });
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
  await page.waitForFunction(() => window.__HP && window.HPGate && window.HPLive && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

async function startPi(page) {
  await page.waitForFunction(() => window.HPGate.greeted() && window.HPGate.engine() === 'live', null, { timeout: 12000 });
}

test.describe('PI Gemini Live', () => {
  test('first gesture starts Live, greeting sent, audio played, wake lock on', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLive(page, 'owner');
    await startPi(page);
    await page.waitForFunction(() => /Alooo! PI đây!/i.test((window.HPGate && HPGate.lastSay && HPGate.lastSay()) || ''), null, { timeout: 8000 });
    const sent = await page.evaluate(() => window.__HP_LIVE_SENT || []);
    expect(JSON.stringify(sent)).toMatch(/Alooo! PI đây!/);
    const setup = await page.evaluate(() => (window.__HP_LIVE_SETUPS || [])[0] || {});
    expect(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Aoede');
    expect(setup.generationConfig.enableAffectiveDialog).toBeTruthy();
    expect(setup.proactivity && setup.proactivity.proactiveAudio).toBeFalsy();
    expect(JSON.stringify(setup.tools || [])).toMatch(/googleSearch/);
    expect(JSON.stringify(setup.systemInstruction || {})).toMatch(/hiểu lòng người|đồng cảm/);
    await page.waitForFunction(() => (window.__HP_LIVE_PLAYED || 0) > 0, null, { timeout: 5000 });
    expect(await page.evaluate(() => !!(window.__HP_WAKELOCK || window.__HP_AWAKE || window.__HP_NOSLEEP))).toBeTruthy();
    await expect(page.locator('#gate')).toBeVisible();
  });

  test('interrupted flushes playback', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootLive(page, 'owner');
    await startPi(page);
    await page.waitForFunction(() => window.HPLive && HPLive.playing(), null, { timeout: 5000 });
    await page.evaluate(() => {
      const ws = window.__HP_LIVE_WS;
      ws.onmessage({ data: JSON.stringify({ serverContent: { interrupted: true } }) });
    });
    await page.waitForFunction(() => window.HPLive && !HPLive.playing(), null, { timeout: 2000 });
    expect(await page.evaluate(() => window.HPLive.playing())).toBeFalsy();
  });

  test('voice switch reconnects with new voiceName', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootLive(page, 'thi');
    await startPi(page);
    await page.evaluate(() => window.HPGate.hear('PI đổi giọng em bé'));
    await page.waitForFunction(() => (window.__HP_LIVE_SETUPS || []).length >= 2, null, { timeout: 8000 });
    let setups = await page.evaluate(() => window.__HP_LIVE_SETUPS || []);
    expect(setups[setups.length - 1].generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Leda');
    const hint = JSON.stringify(setups[setups.length - 1].systemInstruction || {});
    expect(hint).toMatch(/6-year-old Vietnamese little girl/);
    await page.waitForTimeout(5100);
    await page.evaluate(() => window.HPGate.hear('PI nói giọng nam'));
    await page.waitForFunction(() => (window.__HP_LIVE_SETUPS || []).some((s) => s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Puck'), null, { timeout: 8000 });
    await page.waitForTimeout(5100);
    await page.evaluate(() => window.HPGate.hear('giọng nam số 3'));
    await page.waitForFunction(() => (window.__HP_LIVE_SETUPS || []).some((s) => s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Charon'), null, { timeout: 8000 });
    await page.waitForTimeout(5100);
    await page.evaluate(() => window.HPGate.hear('giọng mặc định'));
    await page.waitForFunction(() => {
      const s = window.__HP_LIVE_SETUPS || [];
      return s.length && s[s.length - 1].generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Aoede';
    }, null, { timeout: 8000 });
  });

  test('mute halts playback and end closes socket + wake lock', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootLive(page, 'owner');
    await startPi(page);
    await page.locator('#gate-mute').click();
    expect(await page.evaluate(() => window.HPVoice.muted())).toBeTruthy();
    expect(await page.evaluate(() => window.HPLive.playing())).toBeFalsy();
    await page.locator('#gate-end').click();
    await page.waitForFunction(() => !window.HPLive.active(), null, { timeout: 5000 });
    expect(await page.evaluate(() => !!(window.__HP_WAKELOCK || window.__HP_AWAKE))).toBeFalsy();
    expect(await page.evaluate(() => window.__HP_LIVE_CLOSED || 0)).toBeGreaterThan(0);
  });

  test('OK enters the app', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootLive(page, 'owner');
    await startPi(page);
    await page.evaluate(() => window.HPGate.hear('OK'));
    await expect(page.locator('#gate')).toBeHidden({ timeout: 8000 });
    expect(await page.evaluate(() => !!(window.__HP_WAKELOCK || window.__HP_AWAKE))).toBeFalsy();
  });

  test('fallback path when Live WS/token fails', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootLive(page, 'thi', { failToken: true });
    await page.locator('#gate').click({ position: { x: 24, y: 24 } });
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 12000 });
    expect(await page.evaluate(() => window.HPGate.engine())).toBe('legacy');
    await page.waitForFunction(() => /Alooo! PI đây!/i.test((window.HPGate && HPGate.lastSay && HPGate.lastSay()) || ''), null, { timeout: 8000 });
  });

  test('screenshots live gate iphone and desktop', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    fs.mkdirSync(ART, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLive(page, 'owner');
    await startPi(page);
    await page.screenshot({ path: path.join(ART, 'gate-live-iphone.png') });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: path.join(ART, 'gate-live-desktop.png') });
  });
});
