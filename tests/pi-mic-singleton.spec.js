const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';
test.use({ serviceWorkers: 'block' });

function pcmB64() {
  const n = 960;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 4000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64();

async function boot(page, gate) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = 'owner';
    window.__HP_TEST_MIC_LEVEL = 0.01;
    window.__HP_GUM_CALLS = 0;
    window.__HP_VIS_LISTENERS = 0;
    const origAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (type === 'visibilitychange' || type === 'pagehide') window.__HP_VIS_LISTENERS++;
      return origAdd.call(this, type, fn, opts);
    };
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    if (opt.gate) {
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '1'); } catch (e2) {}
    } else {
      try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '0'); } catch (e2) {}
    }
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    let prevTrack = null;
    function makeTrack() {
      const tr = { kind: 'audio', readyState: 'live', enabled: true, muted: false, onmute: null, onunmute: null, onended: null, stop() { this.readyState = 'ended'; if (this.onended) this.onended(); } };
      return tr;
    }
    const gum = async () => {
      window.__HP_GUM_CALLS++;
      if (prevTrack && prevTrack.readyState === 'live') {
        prevTrack.muted = true;
        if (prevTrack.onmute) prevTrack.onmute();
        prevTrack.readyState = 'ended';
        if (prevTrack.onended) prevTrack.onended();
      }
      prevTrack = makeTrack();
      const track = prevTrack;
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    };
    window.__HP_TEST_GUM = gum;
    navigator.mediaDevices.getUserMedia = gum;
    class FakeWS {
      constructor() {
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        setTimeout(() => { this.readyState = 1; try { this.onopen && this.onopen({}); } catch (e) {} }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = {}; }
        if (msg.setup) setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {} }, 0);
        if (msg.clientContent) {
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
      close() { this.readyState = 3; try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {} }
    }
    window.WebSocket = FakeWS;
    const FakeAC = class {
      constructor() {
        if (window.__HP_CTX_COUNT) window.__HP_CTX_COUNT++;
        else window.__HP_CTX_COUNT = 1;
        this.state = 'running';
        this.currentTime = 0;
        this.sampleRate = 48000;
        this.destination = {};
        window.__HP_LAST_CTX = this;
      }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 40); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() {
        return { fftSize: 512, frequencyBinCount: 256, getByteTimeDomainData(a) {
          const lv = Math.max(0, Math.min(1, +window.__HP_TEST_MIC_LEVEL || 0));
          if (a) a.fill(128 + Math.round(lv * 90));
        }, getByteFrequencyData(a) { if (a) a.fill(8); }, connect() {}, disconnect() {} };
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
        return proc;
      }
      createOscillator() { return { frequency: { value: 20 }, connect() { return this; }, disconnect() {}, start() {}, stop() {} }; }
    };
    window.AudioContext = FakeAC;
    window.webkitAudioContext = FakeAC;
  }, { gate: !!gate, pcm: PCM });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/**', async (route) => {
    if (route.request().url().includes('qlda-live-token')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test' }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPLive && window.KV_VOICE_SESSION && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

test('one mic across gate, app, background, resume, and fallback', async ({ page }) => {
  test.setTimeout(90000);
  await boot(page, true);
  await page.waitForFunction(() => window.HPLive && HPLive.active && HPLive.active(), null, { timeout: 15000 });
  await page.waitForTimeout(1100);
  await page.evaluate(() => { window.__HP_TEST_MIC_LEVEL = 0.02; });
  await page.waitForTimeout(300);
  const quiet = await page.evaluate(() => HPLive.levels().mic);
  await page.evaluate(() => { window.__HP_TEST_MIC_LEVEL = 0.28; });
  await page.waitForTimeout(400);
  const loud = await page.evaluate(() => HPLive.levels().mic);
  expect(loud).toBeGreaterThan(quiet + 0.02);
  await page.waitForFunction(() => {
    const c = document.getElementById('gate-orb');
    return c && +c.dataset.amp > 15;
  }, null, { timeout: 4000 });

  await page.evaluate(() => window.HPGate.hear('OK'));
  await page.waitForFunction(() => document.getElementById('gate') && document.getElementById('gate').hidden, null, { timeout: 8000 });
  await page.evaluate(() => window.KV_VOICE_SESSION.open());
  await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
  await page.evaluate(() => { window.__HP_TEST_MIC_LEVEL = 0.3; });
  await page.waitForFunction(() => {
    const c = document.getElementById('kv-jarvis-canvas');
    return c && +c.dataset.amp > 15;
  }, null, { timeout: 4000 });

  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => window.HPLive.active() && HPLive.ready(), null, { timeout: 8000 });
  }

  const gumAfter = await page.evaluate(() => window.__HP_GUM_CALLS || 0);
  expect(gumAfter).toBe(1);
  const log = await page.evaluate(() => (HPLive.log() || []).map((e) => e.type + ':' + (typeof e.detail === 'string' ? e.detail : JSON.stringify(e.detail))).join('\n'));
  expect(log).not.toMatch(/mic-track:mute|mic-track:ended|mic-rms-0/);
  expect(await page.evaluate(() => HPLive.audioContext() && HPLive.audioContext().sampleRate)).toBe(48000);

  const listeners = await page.evaluate(() => window.__HP_VIS_LISTENERS || 0);
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => { window.KV_VOICE_SESSION.close(); window.KV_VOICE_SESSION.open(); });
    await page.waitForTimeout(80);
  }
  expect(await page.evaluate(() => window.__HP_VIS_LISTENERS || 0)).toBe(listeners);
  expect(await page.evaluate(() => window.__HP_GUM_CALLS || 0)).toBe(1);
});
