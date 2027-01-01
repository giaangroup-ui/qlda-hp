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

async function boot(page, role) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_LIVE_SETUPS = [];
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
        if (msg.setup) {
          window.__HP_LIVE_SETUPS.push(msg.setup);
          setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {} }, 0);
        }
        if (msg.clientContent) {
          const said = JSON.stringify(msg.clientContent);
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  modelTurn: { parts: [{ thought: true, text: 'Để PI kiểm tra tiến độ của các gói công việc chính' }] },
                  outputTranscription: { text: /Alo/.test(said) ? 'Alo, PI đây! Anh nói đi, em đang nghe nè.' : 'Em thấy dự án Hợp Phát đang 62 phần trăm.' },
                  turnComplete: true
                }
              }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: opt.pcm } }] } }
              }) });
            } catch (e) {}
          }, 20);
        }
        if (msg.realtimeInput && msg.realtimeInput.text) {
          const q = String(msg.realtimeInput.text);
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: { inputTranscription: { text: q } }
              }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  modelTurn: { parts: [{ thought: true, text: 'PI tìm thấy một số thông tin liên quan đến dự án Hợp Phát' }] },
                  outputTranscription: { text: 'Em thấy Hợp Phát đang 62 phần trăm, còn 1 việc trễ.' },
                  turnComplete: true
                }
              }) });
            } catch (e) {}
          }, 30);
        }
      }
      close() { this.readyState = 3; try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {} }
    }
    window.WebSocket = FakeWS;
    const FakeAC = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; this.audioWorklet = null; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 180); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, getByteTimeDomainData(a) { if (a) a.fill(132); }, connect() {}, disconnect() {} }; }
      createScriptProcessor() {
        const proc = { connect() {}, disconnect() {}, onaudioprocess: null };
        proc._timer = setInterval(() => {
          if (!proc.onaudioprocess) return;
          const data = new Float32Array(4096);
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
      navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }] });
    }
  }, { role, pcm: PCM });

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
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.KV_VOICE_SESSION && window.HPLive && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

async function seed(page) {
  await page.evaluate(() => {
    const S = window.__HP.S;
    S.pj.set('pj-hp', { ten: 'Dự án Hợp Phát', trangThai: 'Đang làm', thamGia: ['gia-an'], chuTri: 'gia-an', goi: { kt: { st: 'lam', pct: 62, han: '2026-12-20', nguoi: 'gia-an' } } });
    S.tk.set('t-late', { nguoi: 'chau-thi-thi', noiDung: 'Nộp hồ sơ Hợp Phát', duAn: 'pj-hp', han: '2026-12-20', xong: false, pct: 40, tao: Date.now() });
  });
}

for (const theme of ['light', 'dark']) {
  test('in-app voice transcript and thoughts ' + theme, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'owner');
    await page.evaluate((th) => { document.documentElement.setAttribute('data-theme', th); }, theme);
    await seed(page);
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 12000 });
    await expect(page.locator('#kv-jarvis-name')).toHaveText('PI');
    const setup = await page.evaluate(() => (window.__HP_LIVE_SETUPS || [])[0] || {});
    expect(setup.generationConfig.thinkingConfig.thinkingBudget).toBe(0);
    await page.waitForFunction(() => /em đang nghe|PI đây/i.test(document.getElementById('kv-jarvis-chat').innerText), null, { timeout: 8000 });
    await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('tiến độ dự án Hợp Phát', true));
    await page.waitForFunction(() => /Hợp Phát/.test(document.getElementById('kv-jarvis-chat').innerText) && /62/.test(document.getElementById('kv-jarvis-chat').innerText), null, { timeout: 8000 });
    const blob = await page.evaluate(() => document.getElementById('kv-jarvis-overlay').innerText);
    expect(blob).not.toMatch(/Để PI kiểm tra|PI tìm thấy|cần một chút thời gian/);
    expect(await page.locator('#kv-jarvis-caption').innerText()).toBe('');
    const timed = await page.evaluate(() => {
      const t0 = performance.now();
      const r = window.__HP.kvVoiceLookup('tiến độ dự án Hợp Phát');
      return { ms: performance.now() - t0, r };
    });
    expect(timed.ms).toBeLessThan(300);
    expect(JSON.stringify(timed.r)).toMatch(/Hợp Phát/);
    expect(timed.r.duAn.some((p) => p.tienDo === 62 || p.tre >= 1)).toBeTruthy();
    await page.waitForFunction(() => {
      const st = document.getElementById('kv-jarvis-status').innerText;
      return /Đang nghe|Đang nói|Đang suy nghĩ/.test(st);
    }, null, { timeout: 8000 });
    const status = await page.locator('#kv-jarvis-status').innerText();
    const speaking = await page.evaluate(() => !!(window.HPLive && HPLive.playing && HPLive.playing()));
    if (speaking) expect(status).toMatch(/Đang nói/);
    expect(status).toMatch(/Đang nghe|Đang nói|Đang suy nghĩ|Đang kết nối|Tạm dừng/);
    fs.mkdirSync(ART, { recursive: true });
    await page.screenshot({ path: path.join(ART, 'inapp-voice-' + theme + '-' + browserName + '.png') });
  });
}
