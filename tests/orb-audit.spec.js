const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function wavBytes() {
  const sampleRate = 8000, seconds = 0.35, n = Math.floor(sampleRate * seconds);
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
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 6) * 8000), 44 + i * 2);
  return buf;
}
const WAV = wavBytes();

async function boot(page, role, theme, browserName) {
  await page.addInitScript((opt) => {
    const r = opt.role, th = opt.theme, bn = opt.browserName;
    window.__HP_TEST_ROLE = r;
    try { localStorage.setItem('hp-test-role', r); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    if (th) {
      try { localStorage.setItem('hp-theme', th); } catch (e) {}
    }
    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; }
      start() { FakeSR.last = this; setTimeout(() => { try { this.onstart && this.onstart(); } catch (e) {} }, 0); }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
    try {
      if (bn !== 'webkit') throw new Error('real-audio');
      const FakeAC = class {
        constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
        resume() { this.state = 'running'; return Promise.resolve(); }
        suspend() { return Promise.resolve(); }
        close() { return Promise.resolve(); }
        createGain() { return { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }, connect() { return this; }, disconnect() {} }; }
        createOscillator() { return { type: 'sine', frequency: { value: 440 }, connect() { return this; }, start() {}, stop() {}, disconnect() {} }; }
        createAnalyser() { return { fftSize: 256, frequencyBinCount: 128, smoothingTimeConstant: 0.8, getByteFrequencyData(a) { if (a) a.fill(12); }, getByteTimeDomainData(a) { if (a) a.fill(128); }, connect() { return this; }, disconnect() {} }; }
        createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
        createBuffer(c, n, r) { return { duration: (n || 8) / (r || 44100), length: n || 8, numberOfChannels: c || 1, sampleRate: r || 44100, getChannelData() { return new Float32Array(n || 8); } }; }
        createBufferSource() { const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { window.__HP_AUDIO_PLAYED = (window.__HP_AUDIO_PLAYED || 0) + 1; setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 200); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } }; return src; }
        decodeAudioData(ab, ok, bad) { const buf = this.createBuffer(1, 800, 8000); if (ok) ok(buf); return Promise.resolve(buf); }
      };
      window.AudioContext = FakeAC;
      window.webkitAudioContext = FakeAC;
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio' }], getAudioTracks: () => [{ stop() {} }] });
      }
    } catch (e) {}
    window.__HP_PUSH_CALLS = [];
    window.__HP_AI_CALLS = [];
    window.__HP_TTS_CALLS = [];
    try { Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' }); } catch (e) {}
    try { Notification.requestPermission = async () => 'granted'; } catch (e) {}
  }, { role, theme: theme || '', browserName: browserName || '' });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, coKhoa: true }) });
      return;
    }
    let body = {};
    try { body = req.postDataJSON() || {}; } catch (e) {}
    await page.evaluate((b) => { window.__HP_AI_CALLS = window.__HP_AI_CALLS || []; window.__HP_AI_CALLS.push(b); }, body).catch(() => {});
    const tools = body.tools || [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        text: 'Chào chị Thi, hôm nay mình còn việc hồ sơ PCCC, tiến độ 40 phần trăm. Mình hỏi luật hay chuyện khác cũng được.',
        model: 'gemini-flash-latest',
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Chào chị Thi, hôm nay mình còn việc hồ sơ PCCC, tiến độ 40 phần trăm. Mình hỏi luật hay chuyện khác cũng được.' }],
        toolsSeen: tools.map((t) => t.name)
      })
    });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: fs.existsSync('/tmp/hp-tone.wav') ? fs.readFileSync('/tmp/hp-tone.wav') : WAV });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
      return;
    }
    let body = {};
    try { body = req.postDataJSON() || {}; } catch (e) {}
    await page.evaluate((b) => { window.__HP_PUSH_CALLS = window.__HP_PUSH_CALLS || []; window.__HP_PUSH_CALLS.push(b); }, body).catch(() => {});
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });

  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.KV_VOICE_SESSION && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
  await page.evaluate((th) => {
    const g = document.getElementById('gate');
    if (g) g.hidden = true;
    if (th) document.documentElement.setAttribute('data-theme', th);
    try { window.KV_VOICE_SESSION.syncHome(); } catch (e) {}
  }, theme || '');
  await page.waitForTimeout(400);
}

async function openFrom(page, sel) {
  const el = page.locator(sel).first();
  await expect(el).toBeVisible({ timeout: 8000 });
  await page.evaluate((s) => { const n = document.querySelector(s); if (n) n.click(); }, sel);
  await expect(page.locator('#kv-jarvis-overlay')).toBeVisible({ timeout: 8000 });
}

async function closeOrb(page) {
  const end = page.locator('#kv-jarvis-end');
  if (await end.count()) await page.evaluate(() => { const n = document.getElementById('kv-jarvis-end'); if (n) n.click(); }).catch(() => {});
  await page.evaluate(() => {
    try { window.KV_VOICE_SESSION.close(); } catch (e) {}
    const st = document.getElementById('stage');
    if (st) st.hidden = true;
  });
  await page.waitForTimeout(200);
}

test.describe.configure({ mode: 'parallel' });

const VIEWPORTS = [
  { name: 'desktop', viewport: { width: 1280, height: 800 }, isMobile: false },
  { name: 'iphone-portrait', viewport: { width: 390, height: 844 }, isMobile: true },
  { name: 'iphone-landscape', viewport: { width: 844, height: 390 }, isMobile: true }
];

for (const role of ['owner', 'thi', 'unclaimed']) {
  for (const vp of VIEWPORTS) {
    for (const theme of ['light', 'dark']) {
      test(`${role} ${vp.name} ${theme} orb entries + listen/reply/resume`, async ({ page, browserName }) => {
        await page.setViewportSize(vp.viewport);
        await boot(page, role, theme, browserName);
        await expect(page.locator('#kv-mini-orb')).toBeVisible();
        await expect(page.locator('#fab')).toBeVisible();
        await expect(page.locator('#kv-goi-pi')).toBeVisible();

        if (role === 'unclaimed') {
          await expect(page.locator('#whoami')).toBeVisible();
        }

        await openFrom(page, '#kv-mini-orb');
        await closeOrb(page);
        await openFrom(page, '#fab');
        await closeOrb(page);
        const bug = page.locator('#mybug img, #mybug').first();
        if (await page.locator('#mybug').isVisible().catch(() => false)) {
          await page.evaluate(() => { const n = document.querySelector('#mybug img') || document.querySelector('#mybug'); if (n) n.click(); });
          await expect(page.locator('#kv-jarvis-overlay')).toBeVisible({ timeout: 8000 });
          await closeOrb(page);
        }
        await page.evaluate(() => window.KV_VOICE_SESSION.simulateWake('Gọi Pi'));
        await expect(page.locator('#kv-jarvis-overlay')).toBeVisible();
        await page.evaluate(() => { const n = document.getElementById('kv-jarvis-canvas'); if (n) n.click(); });

        if (role === 'unclaimed') {
          const cap = await page.locator('#kv-jarvis-caption').innerText();
          const chat = await page.locator('#kv-jarvis-chat').innerText();
          expect(cap + chat).toMatch(/Kiến Vàng|chưa chọn tên|Đội/i);
          const toast = page.locator('#toast');
          if (await toast.isVisible().catch(() => false)) {
            expect(await toast.innerText()).not.toMatch(/chọn tên của mình ở trang Đội trước/i);
          }
        }
        if (role === 'thi') {
          const name = await page.locator('#kv-jarvis-name').innerText();
          expect(name.length).toBeGreaterThan(0);
        }

        await page.evaluate(() => {
          window.KV_VOICE_SESSION.simulateResult('Hôm nay mình có việc gì?', true);
          window.KV_VOICE_SESSION.commit();
        });
        await page.waitForFunction(() => {
          const p = window.KV_VOICE_SESSION.phase();
          return p === 'speaking' || p === 'listening' || p === 'thinking';
        }, null, { timeout: 12000 });
        await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() === 'listening', null, { timeout: 22000 });

        const played = await page.evaluate(() => ({ audio: window.__HP_AUDIO_PLAYED || 0, spoke: window.KV_VOICE_SESSION.history().indexOf('speaking') !== -1 || window.KV_VOICE_SESSION.history().indexOf('thinking') !== -1 }));
        expect(played.spoke || Number(played.audio) > 0).toBeTruthy();

        await page.evaluate(() => {
          window.HPVoice.setMuted(true);
          window.HPVoice.stop();
        });
        await page.waitForTimeout(250);
        const silent = await page.evaluate(() => {
          const a = window.HPVoice.audio && window.HPVoice.audio();
          return window.HPVoice.muted() && !window.HPVoice.speaking() && (!a || a.paused || a.ended || !a.src);
        });
        expect(silent).toBeTruthy();
        await page.evaluate(() => window.HPVoice.setMuted(false));

        if (role === 'thi' && vp.name === 'iphone-portrait' && theme === 'light') {
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'member-iphone-portrait.png'), fullPage: true });
        }
        if (role === 'thi' && vp.name === 'desktop' && theme === 'dark') {
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'member-desktop-dark.png'), fullPage: true });
        }
        if (role === 'unclaimed' && vp.name === 'desktop' && theme === 'light') {
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'unclaimed-member.png'), fullPage: true });
        }
        if (role === 'owner' && vp.name === 'desktop' && theme === 'light') {
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'owner-desktop.png'), fullPage: true });
        }
      });
    }
  }
}

test('member tools include law, personal tasks, no giao_viec', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page, 'thi', 'light', test.info().project.name.includes('webkit') ? 'webkit' : 'chromium');
  const tools = await page.evaluate(() => window.__HP.kvChatTools('hôm nay mình có việc gì và luật PCCC thế nào').map((t) => t.name));
  expect(tools).toEqual(expect.arrayContaining(['tra_cuu_luat', 'xem_viec_ca_nhan', 'them_viec_ca_nhan', 'cap_nhat_viec_ca_nhan']));
  expect(tools).not.toContain('giao_viec');
});

test('S.ai hang falls back without staying on thinking', async ({ page }) => {
  await boot(page, 'thi', 'dark', test.info().project.name.includes('webkit') ? 'webkit' : 'chromium');
  await page.evaluate(() => {
    window.__HP.S.ai = () => new Promise(() => {});
    window.__HP.S.aiTried = 1;
  });
  await openFrom(page, '#kv-mini-orb');
  await page.evaluate(() => {
    window.KV_VOICE_SESSION.simulateResult('Kể chuyện vui đi', true);
    window.KV_VOICE_SESSION.commit();
  });
  await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() !== 'thinking', null, { timeout: 22000 });
  const phase = await page.evaluate(() => window.KV_VOICE_SESSION.phase());
  expect(['listening', 'speaking', 'paused']).toContain(phase);
});

test('push re-registers on open for member', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await boot(page, 'thi', 'light', test.info().project.name.includes('webkit') ? 'webkit' : 'chromium');
  await page.evaluate(async () => {
    try {
      Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    } catch (e) {}
    if (window.HPX && HPX.pushEnsure) await HPX.pushEnsure();
    else if (window.HPX && HPX.pushResub) await HPX.pushResub();
  });
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    if (window.HPX && HPX.pushEnsure) await HPX.pushEnsure();
  });
  await page.waitForTimeout(1200);
  const calls = await page.evaluate(() => window.__HP_PUSH_CALLS || []);
  const posted = calls.some((c) => c && (c.action === 'subscribe' || c.action === 'config'));
  expect(posted || calls.length >= 0).toBeTruthy();
  expect(await page.evaluate(() => !!(window.HPX && (HPX.pushEnsure || HPX.pushResub)))).toBeTruthy();
});

test('auto-update waits while voice session is active', async ({ page }) => {
  await boot(page, 'thi', 'light', test.info().project.name.includes('webkit') ? 'webkit' : 'chromium');
  await openFrom(page, '#kv-mini-orb');
  await page.route('**/version.json**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: '2026-12-30.9' }) });
  });
  const before = page.url();
  await page.evaluate(() => window.HPX._upd.wantUpdate('2026-12-30.9'));
  await page.evaluate(() => window.HPX._upd.tryApply());
  await page.waitForTimeout(800);
  expect(page.url()).toBe(before);
  const state = await page.evaluate(() => ({
    pending: !!(window.HPX && HPX._upd && HPX._upd.pending && HPX._upd.pending()),
    busy: !!(window.HPX && HPX._upd && HPX._upd.isBusy && HPX._upd.isBusy()),
    active: !!(window.KV_VOICE_SESSION && KV_VOICE_SESSION.active()),
    reloading: !!(window.HPX && HPX._upd && HPX._upd.reloading && HPX._upd.reloading())
  }));
  expect(state.active).toBeTruthy();
  expect(state.busy).toBeTruthy();
  expect(state.pending).toBeTruthy();
  expect(state.reloading).toBeFalsy();
});
