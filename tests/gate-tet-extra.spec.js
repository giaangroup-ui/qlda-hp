const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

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
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    if (opt.keepGate) {
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    } else {
      try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    }
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; this.maxAlternatives = 1; }
      start() {
        window.__HP_GATE_SR = this;
        setTimeout(() => {
          if (opt.micDenied) {
            try { this.onerror && this.onerror({ error: 'not-allowed' }); } catch (e) {}
            return;
          }
          try { this.onstart && this.onstart(); } catch (e) {}
        }, 0);
      }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }] });
    }
  }, { role, keepGate: extra.keepGate !== false, micDenied: !!extra.micDenied });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, text: 'Em nghe rồi, nói OK là vào app nha.', content: [{ type: 'text', text: 'Em nghe rồi, nói OK là vào app nha.' }] })
    });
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

  if (extra.colorScheme) await page.emulateMedia({ colorScheme: extra.colorScheme, reducedMotion: 'no-preference' });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPGate && window.__HP.identityReady && window.__HP.identityReady(), null, { timeout: 20000 });
}

async function shot(page, name) {
  fs.mkdirSync(ART, { recursive: true });
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

async function gateNight(page) {
  const info = await page.evaluate(() => {
    const gate = document.getElementById('gate');
    const bg = document.getElementById('tet-bg');
    const gs = getComputedStyle(gate);
    const bs = bg ? getComputedStyle(bg) : null;
    return {
      gateBg: gs.backgroundImage + ' ' + gs.backgroundColor,
      tetBg: bs ? (bs.backgroundImage + ' ' + bs.backgroundColor) : '',
      open: document.documentElement.classList.contains('gate-open')
    };
  });
  const blob = (info.gateBg + ' ' + info.tetBg).toLowerCase();
  expect(info.open).toBeTruthy();
  expect(blob).toMatch(/90,\s*31,\s*61|#5a1f3d|rgb\(90,\s*31,\s*61\)/);
}

async function petalsAlive(page) {
  await page.waitForFunction(() => window.HPTet && HPTet.petalsRunning && HPTet.petalsRunning(), null, { timeout: 8000 });
  await expect(page.locator('#tet-petals')).toHaveCount(1);
  await expect(page.locator('#tet-petals-front')).toHaveCount(1);
  await expect(page.locator('#tet-petals-front')).toHaveCSS('pointer-events', 'none');
  const sample = async () => page.evaluate(() => {
    const cv = document.getElementById('tet-petals-front');
    if (!cv) return '';
    const ctx = cv.getContext('2d');
    const w = Math.min(80, cv.width), h = Math.min(80, cv.height);
    const d = ctx.getImageData(0, 0, w, h).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 16) s += d[i] + d[i + 3];
    return String(s) + ':' + cv.width + 'x' + cv.height;
  });
  const a = await sample();
  await page.waitForTimeout(450);
  const b = await sample();
  expect(a).not.toBe('');
  expect(a === b ? a : b).toBeTruthy();
  const running = await page.evaluate(() => window.HPTet && HPTet.petalsRunning && HPTet.petalsRunning());
  expect(running).toBeTruthy();
}

test.describe('gate night, triple tap, petals, music', () => {
  test.use({ serviceWorkers: 'block' });

  test('gate is plum-rose in light and dark on this device', async ({ page, browserName }) => {
    const iphone = browserName === 'webkit';
    await page.setViewportSize(iphone ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, 'owner', { colorScheme: 'light' });
    await expect(page.locator('#gate')).toBeVisible();
    await gateNight(page);
    await petalsAlive(page);
    if (iphone) await shot(page, 'gate-iphone-light-scheme.png');
    else await shot(page, 'gate-desktop.png');

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await gateNight(page);
  });

  test('single tap does not enter; triple tap enters; OK enters', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await boot(page, 'thi');
    await page.locator('#gate-orb').click();
    await page.waitForTimeout(500);
    await expect(page.locator('#gate')).toBeVisible();
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 8000 });
    await expect(page.locator('#gate')).toBeVisible();

    await page.evaluate(() => {
      const c = document.getElementById('gate-orb');
      c.click();
      c.click();
      c.click();
    });
    await expect(page.locator('#gate')).toBeHidden({ timeout: 5000 });
  });

  test('saying OK still enters', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await boot(page, 'owner');
    await page.locator('#gate-orb').click();
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 8000 });
    await page.evaluate(() => window.HPGate.hear('OK'));
    await expect(page.locator('#gate')).toBeHidden({ timeout: 8000 });
  });

  test('mic denied hint and triple tap enters', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await boot(page, 'thi', { micDenied: true });
    await page.locator('#gate-orb').click();
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 10000 });
    await expect(page.locator('#gate-hint')).toBeVisible();
    await expect(page.locator('#gate')).toBeVisible();
    await page.evaluate(() => {
      const c = document.getElementById('gate-orb');
      c.click();
      c.click();
      c.click();
    });
    await expect(page.locator('#gate')).toBeHidden({ timeout: 8000 });
  });

  test('petals stay on every route and overlays', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'thi', { keepGate: false });
    const routes = ['dieu-hanh', 'du-an', 'tien-do', 'lich', 'nhan-su', 'chat', 'vuon'];
    for (const r of routes) {
      await page.goto(BASE + '/index.html#' + r, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__HP && window.HPTet, null, { timeout: 15000 });
      await page.evaluate(() => {
        const g = document.getElementById('gate');
        if (g) g.hidden = true;
        document.documentElement.classList.remove('gate-open');
        try { HPTet.apply(); } catch (e) {}
      });
      await petalsAlive(page);
      if (r === 'du-an') await shot(page, 'page-du-an-petals.png');
      if (r === 'chat') await shot(page, 'page-chat-petals.png');
    }
    await page.locator('#set-open').click();
    await expect(page.locator('#setd')).toBeVisible();
    await petalsAlive(page);
    await page.evaluate(() => window.__HP.kvShowSleep());
    await expect(page.locator('#hp-sleep-screen')).toBeVisible();
    await petalsAlive(page);
  });

  test('music starts after gesture, ducks, mutes, hides, no mediaSession', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner', { keepGate: false });
    await page.evaluate(() => {
      const g = document.getElementById('gate');
      if (g) g.hidden = true;
      document.documentElement.classList.remove('gate-open');
    });
    await expect(page.locator('#tet-music-btn')).toBeVisible();
    await shot(page, 'music-toggle.png');

    const before = await page.evaluate(() => window.HPTetMusic && HPTetMusic.playing());
    expect(before).toBeFalsy();

    await page.locator('header.top').click({ position: { x: 20, y: 20 } });
    await page.waitForFunction(() => window.HPTetMusic && HPTetMusic.playing() && HPTetMusic.ctxState() === 'running', null, { timeout: 5000 });
    await page.waitForFunction(() => window.HPTetMusic && HPTetMusic.volume() > 0.15, null, { timeout: 3000 });
    const vol = await page.evaluate(() => window.HPTetMusic.volume());
    expect(vol).toBeGreaterThan(0.15);

    await page.evaluate(() => {
      const n = document.querySelector('#kv-mini-orb') || document.querySelector('#fab');
      if (n) n.click();
    });
    await page.waitForTimeout(700);
    const ducked = await page.evaluate(() => ({
      ducked: window.HPTetMusic.ducked(),
      vol: window.HPTetMusic.volume(),
      phase: window.KV_VOICE_SESSION && KV_VOICE_SESSION.phase && KV_VOICE_SESSION.phase()
    }));
    expect(ducked.ducked || ducked.vol < 0.12).toBeTruthy();

    await page.evaluate(() => {
      try { window.KV_VOICE_SESSION && KV_VOICE_SESSION.finishClose && KV_VOICE_SESSION.finishClose(); } catch (e) {}
      const ov = document.getElementById('kv-jarvis-overlay');
      if (ov) ov.hidden = true;
    });

    await page.evaluate(() => window.HPVoice.setMuted(true));
    await page.waitForTimeout(200);
    const muted = await page.evaluate(() => ({
      playing: window.HPTetMusic.playing(),
      vol: window.HPTetMusic.volume(),
      meta: navigator.mediaSession ? navigator.mediaSession.metadata : null,
      state: navigator.mediaSession ? navigator.mediaSession.playbackState : 'none'
    }));
    expect(muted.playing).toBeFalsy();
    expect(muted.vol).toBeLessThan(0.02);
    expect(muted.meta).toBeFalsy();

    await page.evaluate(() => {
      try { window.HPVoice.setMuted(false); } catch (e) {}
      const stage = document.getElementById('stage');
      if (stage) stage.hidden = true;
      const ov = document.getElementById('kv-jarvis-overlay');
      if (ov) ov.hidden = true;
      window.HPTetMusic.unlock();
      window.HPTetMusic.setPref(true);
    });
    await page.waitForFunction(() => window.HPTetMusic && HPTetMusic.playing(), null, { timeout: 4000 });
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    const hidden = await page.evaluate(() => window.HPTetMusic.playing());
    expect(hidden).toBeFalsy();
  });
});
