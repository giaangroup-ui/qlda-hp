const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function pcmB64() {
  const n = 960;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 5000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64();

async function boot(page) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = 'owner';
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_LIVE_SETUPS = [];
    window.__HP_LIVE_SENT = [];
    window.__HP_WS_LIVE = 0;
    window.__HP_WAKE_REQ = 0;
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
              this.onmessage && this.onmessage({ data: JSON.stringify({ sessionResumptionUpdate: { newHandle: 'handle-1' } }) });
            } catch (e) {}
          }, 0);
        }
        if (msg.clientContent) {
          const said = JSON.stringify(msg.clientContent);
          const reply = /nói tiếp/.test(said) ? 'Em đây, mình nói tiếp nhé.' : 'Alo, em đây.';
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: reply },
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
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; this.audioWorklet = null; window.__HP_LAST_CTX = this; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 120); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, getByteTimeDomainData(a) { if (a) a.fill(140); }, connect() {}, disconnect() {} }; }
      createScriptProcessor() {
        const proc = { connect() {}, disconnect() {}, onaudioprocess: null };
        proc._timer = setInterval(() => {
          if (!proc.onaudioprocess) return;
          const data = new Float32Array(4096);
          for (let i = 0; i < data.length; i++) data[i] = 0.05;
          proc.onaudioprocess({ inputBuffer: { getChannelData() { return data; } } });
        }, 40);
        const orig = proc.disconnect;
        proc.disconnect = function () { clearInterval(proc._timer); orig.call(proc); };
        return proc;
      }
    };
    window.AudioContext = FakeAC;
    window.webkitAudioContext = FakeAC;
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true, muted: false }],
        getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true, muted: false }]
      });
    }
    const lock = {
      request: async () => {
        window.__HP_WAKE_REQ = (window.__HP_WAKE_REQ || 0) + 1;
        window.__HP_WAKELOCK = true;
        return { release: async () => { window.__HP_WAKELOCK = false; }, addEventListener() {} };
      }
    };
    try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: lock }); }
    catch (e) { navigator.wakeLock = lock; }
  }, { pcm: PCM });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test', expireTime: new Date(Date.now() + 1800000).toISOString() }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, text: 'ok' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(64) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.KV_VOICE_SESSION && window.HPLive && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

test('wake lock, nosleep video, and one resume after 30s hidden', async ({ page }) => {
  test.setTimeout(90000);
  await boot(page);
  await page.evaluate(() => window.KV_VOICE_SESSION.open());
  await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
  await page.waitForFunction(() => (window.__HP_WAKE_REQ || 0) > 0, null, { timeout: 5000 });
  await page.waitForFunction(() => {
    const v = document.getElementById('hp-nosleep-video');
    return !!(v && !v.paused && v.muted);
  }, null, { timeout: 8000 });
  const video = await page.evaluate(() => {
    const v = document.getElementById('hp-nosleep-video');
    return { paused: v.paused, muted: v.muted, src: v.currentSrc || v.src, tracks: v.videoWidth };
  });
  expect(video.paused).toBeFalsy();
  expect(video.muted).toBeTruthy();
  expect(video.src).toMatch(/nosleep\.mp4/);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
  });
  await page.waitForTimeout(30000);
  await page.evaluate(() => {
    if (window.__HP_LAST_CTX) window.__HP_LAST_CTX.state = 'suspended';
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => window.HPLive.active() && HPLive.ready(), null, { timeout: 5000 });
  await page.waitForFunction(() => (window.HPLive.levels && HPLive.levels().mic) > 0, null, { timeout: 5000 });
  const after = await page.evaluate(() => {
    const sent = window.__HP_LIVE_SENT || [];
    const resume = sent.filter((m) => JSON.stringify(m).includes('mình nói tiếp'));
    const greet = sent.filter((m) => JSON.stringify(m).includes('Hãy nói đúng câu chào'));
    return {
      liveWs: window.__HP_WS_LIVE || 0,
      resume: resume.length,
      greet: greet.length,
      mic: HPLive.levels().mic,
      active: HPLive.active()
    };
  });
  expect(after.active).toBeTruthy();
  expect(after.liveWs).toBe(1);
  expect(after.resume).toBe(1);
  expect(after.greet).toBe(1);
  expect(after.mic).toBeGreaterThan(0);

  await page.evaluate(() => window.KV_VOICE_SESSION.close());
  await page.waitForFunction(() => !window.HPLive.active(), null, { timeout: 5000 });
  await page.waitForFunction(() => {
    const v = document.getElementById('hp-nosleep-video');
    return !window.__HP_WAKELOCK && (!v || v.paused);
  }, null, { timeout: 5000 });
});
