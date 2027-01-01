const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function pcmB64() {
  const n = 960;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 4000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64();

async function bootInApp(page, role, extra) {
  extra = extra || {};
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    try { if (opt.role !== 'owner') localStorage.setItem('hp-pi-live-beta', '1'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_LIVE_SENT = [];
    window.__HP_LIVE_SETUPS = [];
    window.__HP_LIVE_PLAYED = 0;
    window.__HP_NOSLEEP_PLAYED = 0;
    if (opt.forceNoSleep) window.__HP_TEST_FORCE_NOSLEEP = true;
    class FakeWS {
      constructor(url) {
        this.url = String(url || '');
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        setTimeout(() => { this.readyState = 1; try { this.onopen && this.onopen({}); } catch (e) {} }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = {}; }
        window.__HP_LIVE_SENT.push(msg);
        if (msg.setup) {
          window.__HP_LIVE_SETUPS.push(msg.setup);
          setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {} }, 0);
        }
        if (msg.clientContent) {
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: 'PI nghe rồi nè.' },
                  modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: opt.pcm } }] }
                }
              }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
            } catch (e) {}
          }, 20);
        }
      }
      close() { this.readyState = 3; try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {} }
    }
    if (!opt.failLive) window.WebSocket = FakeWS;
    const FakeAC = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; this.audioWorklet = null; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { window.__HP_LIVE_PLAYED = (window.__HP_LIVE_PLAYED || 0) + 1; setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 200); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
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
      navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }] });
    }
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__HP_NOSLEEP_PLAYED = (window.__HP_NOSLEEP_PLAYED || 0) + 1;
      try { return origPlay.apply(this, arguments); } catch (e) { return Promise.resolve(); }
    };
  }, { role, pcm: PCM, failLive: !!extra.failLive, forceNoSleep: !!extra.forceNoSleep });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    if (extra.failLive) {
      await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'token' }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test', expireTime: new Date(Date.now() + 1800000).toISOString() }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, text: 'PI nghe rồi.', content: [{ type: 'text', text: 'PI nghe rồi.' }] }) });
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
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.KV_VOICE_SESSION && window.HPLive && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

test.describe('in-app PI Live', () => {
  test('orb conversation uses Live and voice commands switch setup', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootInApp(page, 'owner');
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    const setup = await page.evaluate(() => (window.__HP_LIVE_SETUPS || [])[0] || {});
    expect(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Aoede');
    const tools = JSON.stringify(setup.tools || []);
    expect(tools).toMatch(/giao_viec|tra_cuu_luat|doi_giong/);
    await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('đổi giọng em bé', true));
    await page.waitForFunction(() => (window.__HP_LIVE_SETUPS || []).some((s) => s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Leda'), null, { timeout: 8000 });
    await page.waitForTimeout(5100);
    await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('giọng nam số 3', true));
    await page.waitForFunction(() => (window.__HP_LIVE_SETUPS || []).some((s) => s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Charon'), null, { timeout: 8000 });
    expect(await page.evaluate(() => window.HPVoice.persona())).toBe('nam');
    await page.waitForTimeout(5100);
    await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('giọng cũ', true));
    await page.waitForFunction(() => {
      const s = window.__HP_LIVE_SETUPS || [];
      return s.length && s[s.length - 1].generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Aoede';
    }, null, { timeout: 8000 });
  });

  test('Live fail falls back to old in-app engine', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootInApp(page, 'thi', { failLive: true });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.active() && !(window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live()), null, { timeout: 10000 });
    await expect(page.locator('#kv-jarvis-overlay')).toBeVisible();
  });

  test('NoSleep fallback starts on first gesture in WebKit', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await bootInApp(page, 'owner', { forceNoSleep: true });
    await page.locator('#kv-mini-orb').click({ timeout: 8000 }).catch(async () => {
      await page.evaluate(() => window.KV_VOICE_SESSION.launch());
    });
    await page.waitForFunction(() => (window.__HP_NOSLEEP_PLAYED || 0) > 0 || window.__HP_NOSLEEP, null, { timeout: 8000 });
    expect(await page.evaluate(() => !!(window.__HP_NOSLEEP || (window.__HP_NOSLEEP_PLAYED || 0) > 0))).toBeTruthy();
  });

  test('screenshots in-app orb conversation', async ({ page, browserName }) => {
    fs.mkdirSync(ART, { recursive: true });
    if (browserName === 'webkit') {
      await page.setViewportSize({ width: 390, height: 844 });
      await bootInApp(page, 'owner');
      await page.evaluate(() => window.KV_VOICE_SESSION.open());
      await page.waitForFunction(() => window.KV_VOICE_SESSION.active(), null, { timeout: 10000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(ART, 'inapp-live-iphone.png') });
    } else {
      await page.setViewportSize({ width: 1280, height: 800 });
      await bootInApp(page, 'owner');
      await page.evaluate(() => window.KV_VOICE_SESSION.open());
      await page.waitForFunction(() => window.KV_VOICE_SESSION.active(), null, { timeout: 10000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(ART, 'inapp-live-desktop.png') });
    }
  });
});
