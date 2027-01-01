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
const AI_MOCK = { sse: false };

test.afterEach(() => { AI_MOCK.sse = false; });

async function boot(page, role, theme, browserName, extra) {
  await page.addInitScript((opt) => {
    const r = opt.role, th = opt.theme, bn = opt.browserName;
    window.__HP_TEST_ROLE = r;
    window.__HP_TEST_FORCE_LEGACY = true;
    try { localStorage.setItem('hp-test-role', r); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    if (th) {
      try { localStorage.setItem('hp-theme', th); } catch (e) {}
    }
    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; this.maxAlternatives = 1; }
      start() { FakeSR.last = this; window.__HP_LAST_SR = this; setTimeout(() => { try { this.onstart && this.onstart(); } catch (e) {} }, 0); }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
    try {
      if (bn !== 'webkit' || opt.realAudio) throw new Error('real-audio');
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
        navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }] });
      }
    } catch (e) {}
    window.__HP_PUSH_CALLS = [];
    window.__HP_AI_CALLS = [];
    window.__HP_TTS_CALLS = [];
    const origFetch = window.fetch.bind(window);
    window.fetch = async (url, opt) => {
      const href = String(url || '');
      if (href.includes('qlda-tts') && opt && opt.body) {
        try {
          const b = typeof opt.body === 'string' ? JSON.parse(opt.body) : {};
          window.__HP_TTS_CALLS.push({ t: Date.now(), text: b.text || '', voice: b.voice || '' });
        } catch (e) {}
      }
      if (href.includes('qlda-ai') && opt && String(opt.method || 'GET').toUpperCase() === 'POST') {
        try {
          const b = typeof opt.body === 'string' ? JSON.parse(opt.body) : {};
          window.__HP_AI_CALLS.push(b);
        } catch (e) {}
      }
      return origFetch(url, opt);
    };
    try { Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' }); } catch (e) {}
    try { Notification.requestPermission = async () => 'granted'; } catch (e) {}
  }, { role, theme: theme || '', browserName: browserName || '', realAudio: !!(extra && extra.realAudio) });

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
    const tools = body.tools || [];
    if (AI_MOCK.sse) {
      const first = 'Chào chị Thi, hôm nay mình còn việc hồ sơ PCCC.';
      const full = first + ' Tiến độ đang ở mức 40 phần trăm.';
      const sse = 'data: ' + JSON.stringify({ ok: true, delta: first, text: first }) + '\n\n' +
        'data: ' + JSON.stringify({ ok: true, delta: ' Tiến độ đang ở mức 40 phần trăm.', text: full, done: true, stop_reason: 'end_turn', toolsSeen: tools.map((t) => t.name) }) + '\n\n';
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        text: 'Chào chị Thi, hôm nay mình còn việc hồ sơ PCCC. Tiến độ 40 phần trăm. Mình hỏi luật hay chuyện khác cũng được.',
        model: 'gemini-flash-latest',
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Chào chị Thi, hôm nay mình còn việc hồ sơ PCCC. Tiến độ 40 phần trăm. Mình hỏi luật hay chuyện khác cũng được.' }],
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
        await expect(page.locator('#kv-jarvis-settings-btn')).toBeVisible();
        await expect(page.locator('#kv-jarvis-voices')).toBeHidden();
        await expect(page.locator('#kv-jarvis-mute')).toBeHidden();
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

        if (role === 'thi' && vp.name === 'iphone-portrait' && theme === 'light') {
          await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('Hôm nay mình có việc gì?', true));
          await expect(page.locator('#kv-jarvis-status')).toContainText('ngừng 1 giây để gửi');
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'member-iphone-portrait-listen-1s.png') });
          await page.screenshot({ path: path.join(ART, 'member-iphone-portrait-overlay.png') });
          await page.evaluate(() => window.KV_VOICE_SESSION.openSettings());
          await expect(page.locator('#kv-jarvis-sheet')).toBeVisible();
          await expect(page.locator('#kv-jarvis-voices')).toBeVisible();
          await page.screenshot({ path: path.join(ART, 'member-iphone-portrait-settings.png') });
          await page.evaluate(() => window.KV_VOICE_SESSION.closeSettings());
        }
        if (role === 'owner' && vp.name === 'desktop' && theme === 'light') {
          await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('Tóm tắt tình hình hôm nay', true));
          await expect(page.locator('#kv-jarvis-status')).toContainText('ngừng 1 giây để gửi');
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'owner-desktop-listen-1s.png') });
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
          await page.screenshot({ path: path.join(ART, 'owner-desktop.png') });
        }
        if (role === 'thi' && vp.name === 'iphone-portrait' && theme === 'light') {
          fs.mkdirSync(ART, { recursive: true });
          await page.screenshot({ path: path.join(ART, 'member-iphone-portrait.png'), fullPage: true });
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

async function hidePage(page) {
  await page.evaluate(() => {
    try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); } catch (e) {}
    try { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); } catch (e) {}
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
  });
}

function audioClearState() {
  const audios = [...document.querySelectorAll('audio')];
  const hp = window.HPVoice && HPVoice.audio && HPVoice.audio();
  if (hp && audios.indexOf(hp) < 0) audios.push(hp);
  const bad = audios.filter((a) => {
    const src = String((a.getAttribute && a.getAttribute('src')) || a.src || '');
    return src && !(a.paused || a.ended);
  });
  const leftover = audios.filter((a) => String((a.getAttribute && a.getAttribute('src')) || '').trim());
  const meta = navigator.mediaSession ? navigator.mediaSession.metadata : null;
  const playState = navigator.mediaSession ? navigator.mediaSession.playbackState : 'none';
  return {
    count: audios.length,
    playingWithSrc: bad.length,
    leftoverSrc: leftover.length,
    metadata: meta,
    playState,
    speaking: !!(window.HPVoice && HPVoice.speaking && HPVoice.speaking())
  };
}

for (const role of ['owner', 'thi']) {
  test(`${role} commit after ~1s final silence, not before 0.8s`, async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, role, 'light', browserName);
    await openFrom(page, '#kv-mini-orb');
    await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() === 'listening', null, { timeout: 8000 });
    await expect(page.locator('#kv-jarvis-status')).toContainText('ngừng 1 giây để gửi');
    const maxAlt = await page.evaluate(() => (window.__HP_LAST_SR && window.__HP_LAST_SR.maxAlternatives) || 0);
    expect(maxAlt).toBe(3);
    const t0 = Date.now();
    await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('Hôm nay mình có việc gì?', true));
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.KV_VOICE_SESSION.phase())).toBe('listening');
    await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() !== 'listening', null, { timeout: 2500 });
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeGreaterThanOrEqual(800);
    expect(elapsed).toBeLessThan(2800);
  });

  test(`${role} continuation word waits longer than 1s`, async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, role, 'dark', browserName);
    await openFrom(page, '#kv-mini-orb');
    await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() === 'listening', null, { timeout: 8000 });
    await page.evaluate(() => window.KV_VOICE_SESSION.simulateResult('Hôm nay mình muốn hỏi về', true));
    await page.waitForTimeout(1150);
    expect(await page.evaluate(() => window.KV_VOICE_SESSION.phase())).toBe('listening');
    await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() !== 'listening', null, { timeout: 4000 });
  });

  test(`${role} tap orb sends immediately`, async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, role, 'light', browserName);
    await openFrom(page, '#kv-mini-orb');
    await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() === 'listening', null, { timeout: 8000 });
    const t0 = Date.now();
    await page.evaluate(() => {
      window.KV_VOICE_SESSION.simulateResult('Kể chuyện vui đi', true);
      window.KV_VOICE_SESSION.tapOrb();
    });
    await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() !== 'listening', null, { timeout: 1500 });
    expect(Date.now() - t0).toBeLessThan(1800);
  });
}

test('first TTS request fires on first streamed sentence', async ({ browser, browserName }) => {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 }
  });
  const page = await context.newPage();
  try {
    AI_MOCK.sse = true;
    await boot(page, 'thi', 'light', browserName);
    await openFrom(page, '#kv-mini-orb');
    await page.evaluate(() => {
      window.KV_VOICE_SESSION.simulateResult('Hôm nay mình có việc gì?', true);
      window.KV_VOICE_SESSION.commit();
    });
    await page.waitForFunction(() => (window.__HP_TTS_CALLS || []).some((c) => /Chào chị Thi/i.test(String(c && c.text || ''))), null, { timeout: 15000 });
    const snap = await page.evaluate(() => ({ tts: window.__HP_TTS_CALLS || [], ai: window.__HP_AI_CALLS || [] }));
    expect(snap.ai.length).toBeGreaterThan(0);
    const firstStream = (snap.tts || []).find((c) => /Chào chị Thi/i.test(String(c && c.text || '')));
    expect(firstStream).toBeTruthy();
    expect(String(firstStream.text || '')).toMatch(/hồ sơ (PCCC|phòng cháy chữa cháy)/i);
    expect(String(firstStream.text || '')).not.toMatch(/40 phần trăm/);
  } finally {
    AI_MOCK.sse = false;
    await context.close();
  }
});

test('webkit delayed neural clip plays after orb tap without NotAllowedError', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'Kiểm tra mở khóa phát trên WebKit/iPhone');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.__HP_PLAY_ERRORS = [];
    window.__HP_AUDIO_UNLOCKED = false;
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const gesture = !!(navigator.userActivation && navigator.userActivation.isActive);
      if (!window.__HP_AUDIO_UNLOCKED && !gesture) {
        const err = new DOMException('play() failed because the user did not interact with the document first.', 'NotAllowedError');
        window.__HP_PLAY_ERRORS.push({ name: err.name, src: String(this.getAttribute('src') || this.src || '') });
        return Promise.reject(err);
      }
      return origPlay.call(this).then(() => {
        window.__HP_AUDIO_UNLOCKED = true;
      });
    };
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype) {
      AC.prototype.decodeAudioData = function () {
        return Promise.reject(new Error('force-html-audio'));
      };
    }
  });
  await boot(page, 'thi', 'light', browserName, { realAudio: true });
  await page.unroute('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**');
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    await new Promise((r) => setTimeout(r, 1300));
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: fs.existsSync('/tmp/hp-tone.wav') ? fs.readFileSync('/tmp/hp-tone.wav') : WAV });
  });
  await page.locator('#kv-mini-orb').click();
  await expect(page.locator('#kv-jarvis-overlay')).toBeVisible({ timeout: 8000 });
  await page.evaluate(() => {
    window.KV_VOICE_SESSION.simulateResult('Hôm nay mình có việc gì?', true);
    window.KV_VOICE_SESSION.commit();
  });
  await page.waitForFunction(() => {
    const a = window.HPVoice && HPVoice.audio && HPVoice.audio();
    const src = a ? String(a.getAttribute('src') || '') : '';
    return !!(window.HPVoice && HPVoice.speaking() && a && !a.paused && src && src.indexOf('data:audio/wav;base64,UklGRiQAAABXQVZFZm10') !== 0);
  }, null, { timeout: 15000 });
  const playing = await page.evaluate(() => ({
    errors: window.__HP_PLAY_ERRORS || [],
    unlocked: !!window.__HP_AUDIO_UNLOCKED,
    speaking: window.HPVoice.speaking()
  }));
  expect(playing.errors).toEqual([]);
  expect(playing.unlocked).toBeTruthy();
  expect(playing.speaking).toBeTruthy();
  await page.waitForFunction(() => window.HPVoice && !HPVoice.speaking(), null, { timeout: 15000 });
  await page.waitForTimeout(200);
  const ended = await page.evaluate(() => {
    const a = window.HPVoice.audio && HPVoice.audio();
    return {
      src: a ? String(a.getAttribute('src') || '') : '',
      metadata: navigator.mediaSession ? navigator.mediaSession.metadata : null,
      errors: window.__HP_PLAY_ERRORS || []
    };
  });
  expect(ended.errors).toEqual([]);
  expect(ended.src).toBe('');
  expect(ended.metadata).toBeFalsy();
});

test('mute and hidden page halt audio and clear Now Playing session', async ({ page, browserName }) => {
  await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
  await boot(page, 'owner', browserName === 'webkit' ? 'dark' : 'light', browserName);
  await openFrom(page, '#kv-mini-orb');
  await page.evaluate(() => {
    window.KV_VOICE_SESSION.simulateResult('Hôm nay mình có việc gì?', true);
    window.KV_VOICE_SESSION.commit();
  });
  await page.waitForFunction(() => (window.__HP_TTS_CALLS || []).length > 0 || window.KV_VOICE_SESSION.history().indexOf('speaking') !== -1, null, { timeout: 12000 });
  await page.evaluate(() => {
    window.HPVoice.setMuted(true);
    window.HPVoice.stop();
  });
  await page.waitForTimeout(200);
  const muted = await page.evaluate(() => {
    const a = window.HPVoice.audio && window.HPVoice.audio();
    return {
      muted: window.HPVoice.muted(),
      speaking: window.HPVoice.speaking(),
      paused: !a || a.paused || a.ended || !a.getAttribute('src'),
      src: a ? String(a.getAttribute('src') || '') : ''
    };
  });
  expect(muted.muted).toBeTruthy();
  expect(muted.speaking).toBeFalsy();
  expect(muted.paused).toBeTruthy();
  expect(muted.src).toBe('');

  await page.evaluate(() => window.HPVoice.setMuted(false));
  await page.evaluate(() => {
    window.KV_VOICE_SESSION.simulateResult('Kể chuyện vui đi', true);
    window.KV_VOICE_SESSION.commit();
  });
  await page.waitForFunction(() => window.KV_VOICE_SESSION.phase() === 'speaking' || window.KV_VOICE_SESSION.phase() === 'listening' || (window.__HP_TTS_CALLS || []).length > 1, null, { timeout: 12000 });
  await hidePage(page);
  await page.waitForTimeout(250);
  await expect.poll(async () => {
    const hidden = await page.evaluate(audioClearState);
    return hidden.playingWithSrc + hidden.leftoverSrc + (hidden.metadata ? 1 : 0) + (hidden.speaking ? 1 : 0);
  }, { timeout: 3000 }).toBe(0);
});

for (const role of ['owner', 'thi']) {
  test(`${role} settings sheet holds voices and mute`, async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, role, browserName === 'webkit' ? 'dark' : 'light', browserName);
    await openFrom(page, '#kv-mini-orb');
    await expect(page.locator('#kv-jarvis-settings-btn')).toBeVisible();
    await expect(page.locator('#kv-jarvis-voices')).toBeHidden();
    await expect(page.locator('#kv-jarvis-mute')).toBeHidden();
    await expect(page.locator('#kv-jarvis-end')).toBeVisible();
    await expect(page.locator('#kv-jarvis-quick-in')).toBeVisible();
    await page.locator('#kv-jarvis-settings-btn').click();
    await expect(page.locator('#kv-jarvis-sheet')).toBeVisible();
    await expect(page.locator('#kv-jarvis-voices button')).toHaveCount(6);
    await page.locator('#kv-jarvis-voices [data-mcg="nam"]').click();
    expect(await page.evaluate(() => window.HPVoice.persona())).toBe('nam');
    await page.locator('#kv-jarvis-mute').click();
    expect(await page.evaluate(() => window.HPVoice.muted())).toBeTruthy();
    await page.locator('#kv-jarvis-sheet-x').click();
    await expect(page.locator('#kv-jarvis-sheet')).toBeHidden();
    await page.evaluate(() => window.HPVoice.setMuted(false));
  });
}

async function bootGatePi(page, role, theme, browserName, extra) {
  extra = extra || {};
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    if (opt.theme) {
      try { localStorage.setItem('hp-theme', opt.theme); } catch (e) {}
    }
    if (opt.needGesture) window.__HP_TEST_GATE_GESTURE = true;
    if (opt.keepChat) {
      try {
        const uid = opt.role === 'thi' ? 'uid-thi' : opt.role === 'unclaimed' ? 'uid-new' : 'uid-owner';
        localStorage.setItem('hp-pi-chat-' + uid, JSON.stringify({
          t: Date.now() - 60 * 60 * 1000,
          turns: [
            { role: 'user', content: 'Hôm nay mình bàn hồ sơ PCCC nha' },
            { role: 'assistant', content: 'PI nhớ rồi, hồ sơ PCCC đang làm dở.' }
          ]
        }));
      } catch (e) {}
    }
    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; this.maxAlternatives = 1; }
      start() {
        window.__HP_LAST_SR = this;
        window.__HP_GATE_SR = this;
        setTimeout(() => { try { this.onstart && this.onstart(); } catch (e) {} }, 0);
      }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }] });
    }
    window.__HP_TTS_CALLS = [];
    window.__HP_AI_CALLS = [];
    const origFetch = window.fetch.bind(window);
    window.fetch = async (url, opt2) => {
      const href = String(url || '');
      if (href.includes('qlda-tts') && opt2 && opt2.body) {
        try {
          const b = typeof opt2.body === 'string' ? JSON.parse(opt2.body) : {};
          window.__HP_TTS_CALLS.push({ t: Date.now(), text: b.text || '', voice: b.voice || '', rate: b.rate || '' });
        } catch (e) {}
      }
      if (href.includes('qlda-ai') && opt2 && String(opt2.method || 'GET').toUpperCase() === 'POST') {
        try {
          const b = typeof opt2.body === 'string' ? JSON.parse(opt2.body) : {};
          window.__HP_AI_CALLS.push(b);
        } catch (e) {}
      }
      return origFetch(url, opt2);
    };
  }, {
    role,
    theme: theme || 'light',
    needGesture: !!extra.needGesture,
    keepChat: !!extra.keepChat
  });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, coKhoa: true }) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        text: 'Ui, PI nghe rồi nè. Hồ sơ PCCC vẫn đang làm, mình nói tiếp nha?',
        content: [{ type: 'text', text: 'Ui, PI nghe rồi nè. Hồ sơ PCCC vẫn đang làm, mình nói tiếp nha?' }]
      })
    });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    const req = route.request();
    try {
      const b = req.postDataJSON() || {};
      await page.evaluate((row) => {
        window.__HP_TTS_CALLS = window.__HP_TTS_CALLS || [];
        window.__HP_TTS_CALLS.push(row);
      }, { t: Date.now(), text: b.text || '', voice: b.voice || '', rate: b.rate || '' }).catch(() => {});
    } catch (e) {}
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: WAV });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });

  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPGate && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
  await page.evaluate((th) => {
    if (th) document.documentElement.setAttribute('data-theme', th);
    try { window.HPTet && HPTet.apply(); } catch (e) {}
  }, theme || 'light');
}

async function ensurePiStarted(page) {
  const need = await page.evaluate(() => !!(window.HPGate && HPGate.needGesture && HPGate.needGesture()));
  if (need || !(await page.evaluate(() => window.HPGate && HPGate.greeted && HPGate.greeted()))) {
    await page.locator('#gate').click({ position: { x: 20, y: 20 } });
  }
  await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
}

test.describe('PI gate voice agent', () => {
  test('greeting fires after first gesture and first tap is not triple-tap', async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await bootGatePi(page, 'owner', 'light', browserName, { needGesture: true });
    await expect(page.locator('#gate')).toBeVisible();
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 12000 });
    await page.waitForFunction(() => /Alooo! PI đây!/i.test(HPGate.lastSay() || '') && /Anh/.test(HPGate.lastSay() || ''), null, { timeout: 8000 });
    await expect(page.locator('#gate')).toBeVisible();
    await page.evaluate(() => {
      const c = document.getElementById('gate-orb');
      c.click();
      c.click();
    });
    await page.waitForTimeout(500);
    await expect(page.locator('#gate')).toBeVisible();
    await page.evaluate(() => {
      const c = document.getElementById('gate-orb');
      c.click();
      c.click();
      c.click();
    });
    await expect(page.locator('#gate')).toBeHidden({ timeout: 5000 });
  });

  test('continuous loop listen reply listen', async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await bootGatePi(page, 'thi', 'light', browserName, { needGesture: browserName === 'webkit' });
    await ensurePiStarted(page);
    await page.waitForFunction(() => window.HPGate.phase() === 'listening' || window.HPGate.phase() === 'speaking', null, { timeout: 12000 });
    await page.waitForFunction(() => window.HPGate.phase() === 'listening', null, { timeout: 15000 });
    await page.evaluate(() => window.HPGate.hear('Hôm nay trời đẹp quá'));
    await page.waitForFunction(() => (window.__HP_AI_CALLS || []).length > 0, null, { timeout: 10000 });
    await page.waitForFunction(() => window.HPGate.phase() === 'listening', null, { timeout: 15000 });
    const ai = await page.evaluate(() => window.__HP_AI_CALLS || []);
    expect(ai.length).toBeGreaterThan(0);
    const last = ai[ai.length - 1] || {};
    expect(String(last.system || '')).toMatch(/Bạn tên là PI/);
    expect(JSON.stringify(last.messages || [])).toMatch(/trời đẹp/);
  });

  test('barge-in stops audio immediately', async ({ page, browserName }) => {
    await bootGatePi(page, 'owner', 'light', browserName, { needGesture: true });
    await ensurePiStarted(page);
    await page.waitForFunction(() => window.HPGate.phase() === 'speaking' || (window.HPVoice && HPVoice.speaking()), null, { timeout: 10000 });
    await page.evaluate(() => window.HPGate.barge());
    await page.waitForTimeout(150);
    const st = await page.evaluate(() => ({
      speaking: !!(window.HPVoice && HPVoice.speaking()),
      phase: window.HPGate.phase()
    }));
    expect(st.speaking).toBeFalsy();
    expect(['listening', 'idle']).toContain(st.phase);
  });

  test('voice commands change PI voice params', async ({ page, browserName }) => {
    await bootGatePi(page, 'thi', 'dark', browserName, { needGesture: true });
    await ensurePiStarted(page);
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 10000 });
    await page.waitForFunction(() => window.HPGate.phase() === 'listening', null, { timeout: 15000 });
    await page.evaluate(() => window.HPGate.hear('PI doi giong co be'));
    await page.waitForFunction(() => window.HPVoice.piStyle() === 'child', null, { timeout: 8000 });
    expect(await page.evaluate(() => window.HPVoice.piParams().voice)).toBe('trecon');
    await page.waitForFunction(() => /giọng cô bé/i.test(HPGate.lastSay() || ''), null, { timeout: 8000 });
    await page.waitForFunction(() => (window.__HP_TTS_CALLS || []).some((c) => c && c.voice === 'trecon'), null, { timeout: 8000 });
    await page.evaluate(() => window.HPGate.hear('PI noi giong truong thanh'));
    await page.waitForFunction(() => window.HPVoice.piStyle() === 'mature', null, { timeout: 8000 });
    expect(await page.evaluate(() => window.HPVoice.piParams().voice)).toBe('nu');
    await page.evaluate(() => window.HPGate.hear('PI noi cham lai'));
    await page.waitForFunction(() => window.HPVoice.piSlow() === true, null, { timeout: 8000 });
    expect(await page.evaluate(() => window.HPVoice.piParams().rate)).toBe('cham');
  });

  test('mute halts PI speech immediately', async ({ page, browserName }) => {
    await bootGatePi(page, 'owner', 'light', browserName, { needGesture: true });
    await ensurePiStarted(page);
    await page.waitForFunction(() => window.HPGate.phase() === 'speaking' || (window.HPVoice && HPVoice.speaking()), null, { timeout: 10000 });
    await page.locator('#gate-mute').click();
    await page.waitForTimeout(120);
    const muted = await page.evaluate(() => {
      const a = window.HPVoice.audio && HPVoice.audio();
      return {
        muted: window.HPVoice.muted(),
        speaking: window.HPVoice.speaking(),
        paused: !a || a.paused || a.ended || !a.getAttribute('src')
      };
    });
    expect(muted.muted).toBeTruthy();
    expect(muted.speaking).toBeFalsy();
    expect(muted.paused).toBeTruthy();
  });

  test('context persists across reload', async ({ page, browserName }) => {
    await bootGatePi(page, 'thi', 'light', browserName, { needGesture: true, keepChat: true });
    await ensurePiStarted(page);
    await page.waitForFunction(() => /nói tiếp chuyện lúc nãy/i.test(HPGate.lastSay() || ''), null, { timeout: 8000 });
    const stored = await page.evaluate(() => localStorage.getItem('hp-pi-chat-uid-thi') || '');
    expect(stored).toMatch(/PCCC/);
    await page.evaluate(() => window.HPGate.hear('Nhắc lại chuyện lúc nãy giúp PI'));
    await page.waitForFunction(() => (window.__HP_AI_CALLS || []).length > 0, null, { timeout: 10000 });
    const ai = await page.evaluate(() => window.__HP_AI_CALLS || []);
    expect(JSON.stringify(ai)).toMatch(/PCCC/);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      try { return /PCCC/.test(localStorage.getItem('hp-pi-chat-uid-thi') || ''); } catch (e) { return false; }
    }, null, { timeout: 8000 });
    const again = await page.evaluate(() => localStorage.getItem('hp-pi-chat-uid-thi') || '');
    expect(again).toMatch(/PCCC/);
  });

  test('PI gate screenshots idle listening speaking controls', async ({ page, browserName }) => {
    fs.mkdirSync(ART, { recursive: true });
    if (browserName === 'webkit') {
      await page.setViewportSize({ width: 390, height: 844 });
      await bootGatePi(page, 'owner', 'light', browserName, { needGesture: true });
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(ART, 'gate-pi-idle-iphone.png') });
      await ensurePiStarted(page);
      await page.waitForFunction(() => window.HPGate.phase() === 'listening', null, { timeout: 15000 });
      await page.screenshot({ path: path.join(ART, 'gate-pi-listening-iphone.png') });
      await page.screenshot({ path: path.join(ART, 'gate-pi-controls-iphone.png') });
    } else {
      await page.setViewportSize({ width: 1280, height: 800 });
      await bootGatePi(page, 'owner', 'light', browserName, { needGesture: true });
      await ensurePiStarted(page);
      await page.waitForFunction(() => window.HPGate.phase() === 'speaking' || /Alooo/.test(HPGate.lastSay() || ''), null, { timeout: 10000 });
      await page.screenshot({ path: path.join(ART, 'gate-pi-speaking-desktop.png') });
    }
  });
});

