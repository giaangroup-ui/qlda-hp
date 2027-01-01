const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';
test.use({ serviceWorkers: 'block' });

function pcmB64(ms) {
  const n = Math.max(240, Math.round(24000 * (ms || 40) / 1000));
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 5000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64(80);

async function boot(page) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = 'owner';
    window.__HP_FORCE_HALFDUPLEX = true;
    window.__HP_TEST_MIC_LEVEL = 0.01;
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_LIVE_SETUPS = [];
    window.__HP_LIVE_SENT = [];
    window.__HP_WS_LIVE = 0;
    window.__HP_GREET_SENDS = 0;
    class FakeWS {
      constructor() {
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        window.__HP_WS_LIVE = (window.__HP_WS_LIVE || 0) + 1;
        setTimeout(() => { this.readyState = 1; try { this.onopen && this.onopen({}); } catch (e) {} }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = {}; }
        window.__HP_LIVE_SENT.push(msg);
        if (msg.setup) {
          window.__HP_LIVE_SETUPS.push(msg.setup);
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({ sessionResumptionUpdate: { newHandle: 'h-' + (window.__HP_LIVE_SETUPS.length) } }) });
            } catch (e) {}
          }, 0);
        }
        if (msg.clientContent) {
          const said = JSON.stringify(msg.clientContent);
          if (/câu chào/.test(said)) window.__HP_GREET_SENDS = (window.__HP_GREET_SENDS || 0) + 1;
          if (window.__HP_LONG_REPLY) return;
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: 'Dạ, em nghe anh.' },
                  modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: opt.pcm } }] },
                  turnComplete: true
                }
              }) });
            } catch (e) {}
          }, 20);
        }
      }
      close() {
        if (this.readyState !== 3) window.__HP_WS_LIVE = Math.max(0, (window.__HP_WS_LIVE || 1) - 1);
        this.readyState = 3;
        try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {}
      }
    }
    window.WebSocket = FakeWS;
    const FakeAC = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; window.__HP_LAST_CTX = this; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() {
          const ms = Math.max(30, Math.round(((src.buffer && src.buffer.duration) || 0.08) * 1000));
          setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, ms);
        }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() {
        return { fftSize: 512, getByteTimeDomainData(a) {
          const lv = Math.max(0, Math.min(1, +window.__HP_TEST_MIC_LEVEL || 0));
          if (a) a.fill(128 + Math.round(lv * 80));
        }, connect() {}, disconnect() {} };
      }
      createScriptProcessor() {
        const proc = { connect() {}, disconnect() {}, onaudioprocess: null };
        proc._timer = setInterval(() => {
          if (!proc.onaudioprocess) return;
          const data = new Float32Array(4096);
          const lv = +window.__HP_TEST_MIC_LEVEL || 0;
          for (let i = 0; i < data.length; i++) data[i] = lv;
          proc.onaudioprocess({ inputBuffer: { getChannelData() { return data; } } });
        }, 40);
        const orig = proc.disconnect;
        proc.disconnect = function () { clearInterval(proc._timer); if (orig) orig.call(proc); };
        return proc;
      }
    };
    window.AudioContext = FakeAC;
    window.webkitAudioContext = FakeAC;
    navigator.mediaDevices.getUserMedia = async () => ({
      getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true }],
      getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true }]
    });
  }, { pcm: PCM });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test', expireTime: new Date(Date.now() + 1800000).toISOString() }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.KV_VOICE_SESSION && window.HPLive && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

test('orb follows mic, long reply stays gated, goAway resumes, logs upload', async ({ page, browserName }) => {
  test.setTimeout(120000);
  await boot(page);
  await page.evaluate(() => window.KV_VOICE_SESSION.open());
  await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });

  const setup = await page.evaluate(() => (window.__HP_LIVE_SETUPS || [])[0] || {});
  const vad = setup.realtimeInputConfig.automaticActivityDetection;
  expect(vad.endOfSpeechSensitivity).toBe('END_SENSITIVITY_LOW');
  expect(vad.silenceDurationMs).toBeGreaterThanOrEqual(900);
  expect(vad.silenceDurationMs).toBeLessThanOrEqual(1100);
  expect(vad.prefixPaddingMs).toBe(300);
  expect(setup.contextWindowCompression.slidingWindow).toBeTruthy();
  expect(setup.sessionResumption).toBeTruthy();
  expect(JSON.stringify(setup)).not.toMatch(/maxOutputTokens/);

  await page.evaluate(() => { window.__HP_TEST_MIC_LEVEL = 0.01; });
  await page.waitForTimeout(400);
  const quiet = await page.evaluate(() => HPLive.levels().mic);
  await page.evaluate(() => { window.__HP_TEST_MIC_LEVEL = 0.22; });
  await page.waitForTimeout(400);
  const loud = await page.evaluate(() => HPLive.levels().mic);
  expect(loud).toBeGreaterThan(quiet + 0.03);
  await page.waitForFunction(() => {
    const c = document.getElementById('kv-jarvis-canvas');
    return c && +c.dataset.amp > 20;
  }, null, { timeout: 4000 });

  await page.evaluate(() => { window.__HP_TEST_MIC_LEVEL = 0.02; window.__HP_LONG_REPLY = true; });
  await page.evaluate((pcm) => {
    const ws = window.__HP_LIVE_WS;
    const t0 = Date.now();
    window.__HP_REPLY_OPEN = 0;
    const tick = () => {
      if (!ws || ws.readyState !== 1) return;
      if (Date.now() - t0 > 40000) {
        ws.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
        window.__HP_LONG_DONE = true;
        return;
      }
      ws.onmessage({ data: JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm } }] } } }) });
      if (!HPLive.micBlocked()) window.__HP_REPLY_OPEN++;
      setTimeout(tick, 280);
    };
    tick();
  }, pcmB64(180));
  await page.waitForFunction(() => window.__HP_LONG_DONE, null, { timeout: 50000 });
  expect(await page.evaluate(() => window.__HP_REPLY_OPEN || 0)).toBe(0);
  await page.waitForFunction(() => HPLive.levels().blocked === false, null, { timeout: 3000 });

  await page.evaluate((pcm) => {
    window.__HP_LONG_REPLY = true;
    const ws = window.__HP_LIVE_WS;
    ws.onmessage({ data: JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm } }] } } }) });
  }, pcmB64(800));
  await page.waitForFunction(() => HPLive.playing(), null, { timeout: 3000 });
  await page.evaluate(() => window.KV_VOICE_SESSION.tapOrb());
  await page.waitForFunction(() => !HPLive.playing(), null, { timeout: 3000 });

  const greetsBefore = await page.evaluate(() => window.__HP_GREET_SENDS || 0);
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => {
      const ws = window.__HP_LIVE_WS;
      ws.onmessage({ data: JSON.stringify({ goAway: { timeLeft: '10s' } }) });
    });
    await page.waitForFunction((n) => window.HPLive.ready() && (window.__HP_LIVE_SETUPS || []).length >= n, i + 2, { timeout: 8000 });
  }
  expect(await page.evaluate(() => window.__HP_GREET_SENDS || 0)).toBe(greetsBefore);
  expect(await page.evaluate(() => (window.__HP_LIVE_SETUPS || []).length)).toBeGreaterThanOrEqual(5);

  await page.evaluate(() => HPLive.uploadLogs());
  await page.waitForFunction(() => window.__HP_PI_LOG_UPLOAD && window.__HP_PI_LOG_UPLOAD.events && window.__HP_PI_LOG_UPLOAD.events.length > 0, null, { timeout: 5000 });
  const uploaded = await page.evaluate(async () => {
    const uid = window.__HP.S.me;
    const snap = await window.__HP.S.db.collection('pi_logs').doc(uid).get();
    return snap.exists ? snap.data() : window.__HP_PI_LOG_UPLOAD;
  });
  expect(uploaded.events.length).toBeGreaterThan(0);
  expect(uploaded.events.length).toBeLessThanOrEqual(500);
  expect(JSON.stringify(uploaded)).not.toMatch(/auth_tokens\/test/);
});
