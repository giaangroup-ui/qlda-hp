const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';
const ART = '/opt/cursor/artifacts';
test.use({ serviceWorkers: 'block' });

function pcmB64() {
  const n = 2400;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 5000), i * 2);
  return buf.toString('base64');
}

async function boot(page, theme) {
  await page.addInitScript((th) => {
    window.__HP_TEST_ROLE = 'owner';
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e2) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    try { localStorage.setItem('hp-theme', th); } catch (e3) {}
    class FakeWS {
      constructor() {
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        setTimeout(() => { this.readyState = 1; try { this.onopen && this.onopen({}); } catch (e) {} }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = {}; }
        if (msg.setup) {
          setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {} }, 10);
        }
      }
      close() { this.readyState = 3; }
    }
    window.WebSocket = FakeWS;
    const FakeAC = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() {
          setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 800);
        }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, getByteTimeDomainData(a) { if (a) a.fill(128); }, connect() {}, disconnect() {} }; }
      createScriptProcessor() { return { connect() {}, disconnect() {}, onaudioprocess: null }; }
    };
    window.AudioContext = FakeAC;
    window.webkitAudioContext = FakeAC;
    const stream = () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live', enabled: true }] });
    window.__HP_TEST_GUM = async () => stream();
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM;
  }, theme);
  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test', ok: true, items: [] }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate((th) => { document.documentElement.setAttribute('data-theme', th); }, theme);
  await page.waitForFunction(() => window.KV_VOICE_SESSION && window.HPLive && window.__HP && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

for (const theme of ['dark', 'light']) {
  test(`future orb ${theme}`, async ({ page, browserName }) => {
    test.setTimeout(90000);
    fs.mkdirSync(ART, { recursive: true });
    await boot(page, theme);
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.HPLive && HPLive.active && HPLive.active(), null, { timeout: 15000 });
    await page.waitForTimeout(500);

    const canvas = page.locator('#kv-jarvis-canvas');
    const tag = browserName === 'webkit' && theme === 'dark' ? '' : `-${browserName}-${theme}`;

    async function shot(name) {
      await page.waitForTimeout(280);
      await canvas.screenshot({ path: path.join(ART, `orb-future-${name}${tag}.png`) });
    }

    await page.evaluate(() => KV_VOICE_SESSION.setEmotion('vui_ve', 'test'));
    await shot('neutral');
    await shot('listening');

    await page.evaluate((pcm) => {
      window.__HP_LIVE_WS.onmessage({ data: JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm } }] } } }) });
    }, pcmB64());
    await page.waitForFunction(() => HPLive.playing(), null, { timeout: 4000 });
    await shot('speaking');

    await page.evaluate(() => KV_VOICE_SESSION.setEmotion('tuc_gian', 'test'));
    await shot('angry');
    const hue = await page.evaluate(() => {
      const c = document.getElementById('kv-jarvis-canvas');
      const img = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let red = 0, lit = 0;
      for (let i = 0; i < img.length; i += 16) {
        const r = img[i], g = img[i + 1], b = img[i + 2], a = img[i + 3];
        if (a < 40 || r + g + b < 40) continue;
        lit++;
        if (r > g + 18 && r > b + 18) red++;
      }
      return lit ? red / lit : 0;
    });
    expect(hue).toBeGreaterThan(0.45);

    await page.evaluate(() => KV_VOICE_SESSION.setEmotion('cuoi_lon', 'test'));
    await shot('happy');

    const perf = await page.evaluate(async () => {
      const samples = [];
      let last = performance.now();
      await new Promise((resolve) => {
        function tick(now) {
          samples.push(now - last);
          last = now;
          if (samples.length >= 40) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      return {
        avgMs: Math.round(avg * 10) / 10,
        fps: Math.round(1000 / avg),
        paintMs: Math.round((KV_VOICE_SESSION.frameMs() || 0) * 10) / 10,
        detail: KV_VOICE_SESSION.detail()
      };
    });
    console.log('ORB_PERF', browserName, theme, JSON.stringify(perf));
    expect(perf.detail).toBeGreaterThanOrEqual(0.5);
    expect(perf.detail).toBeLessThanOrEqual(1);
    fs.writeFileSync(path.join(ART, `orb-future-fps-${browserName}-${theme}.json`), JSON.stringify(perf));
  });
}
