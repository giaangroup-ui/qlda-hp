const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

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
    if (opt.theme) {
      try { localStorage.setItem('hp-theme', opt.theme); } catch (e) {}
    }
    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; this.maxAlternatives = 1; }
      start() { setTimeout(() => { try { this.onstart && this.onstart(); } catch (e) {} }, 0); }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
  }, { role, keepGate: extra.keepGate !== false, theme: extra.theme || '' });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, text: 'Chào bạn.', content: [{ type: 'text', text: 'Chào bạn.' }] })
    });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(44) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });

  await page.emulateMedia({
    reducedMotion: extra.reducedMotion ? 'reduce' : 'no-preference',
    colorScheme: extra.theme === 'dark' ? 'dark' : 'light'
  });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPTet && window.HPGate, null, { timeout: 20000 });
}

async function shot(page, name) {
  fs.mkdirSync(ART, { recursive: true });
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

async function canvasAlive(page, id) {
  const sample = async () => page.evaluate((cid) => {
    const cv = document.getElementById(cid);
    if (!cv) return '';
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    const d = ctx.getImageData(0, 0, w, h).data;
    let s = 0, a = 0;
    for (let i = 0; i < d.length; i += 32) { s += d[i] + d[i + 1] + d[i + 3]; a += d[i + 3]; }
    return String(s) + ':' + a + ':' + cv.width + 'x' + cv.height;
  }, id);
  const a = await sample();
  await page.waitForTimeout(420);
  const b = await sample();
  expect(a).not.toBe('');
  expect(a.split(':')[1] !== '0' || b.split(':')[1] !== '0').toBeTruthy();
  return a !== b;
}

test.describe('photo-real peach petals', () => {
  test.use({ serviceWorkers: 'block' });

  test('gate petals animate densely with sun rays', async ({ page, browserName }) => {
    const iphone = browserName === 'webkit';
    await page.setViewportSize(iphone ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, 'owner', { keepGate: true, theme: 'light' });
    await expect(page.locator('#gate')).toBeVisible();
    await page.waitForFunction(() => window.HPTet && HPTet.petalsRunning && HPTet.petalsRunning(), null, { timeout: 8000 });
    await expect(page.locator('#tet-petals-front')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('#tet-rays')).toHaveCount(1);
    const running = await page.evaluate(() => HPTet.petalsRunning());
    expect(running).toBeTruthy();
    const n = await page.evaluate(() => HPTet.livePetalCount());
    expect(n).toBeGreaterThan(iphone ? 140 : 300);
    const moved = await canvasAlive(page, 'tet-petals-front');
    expect(moved).toBeTruthy();
    await page.evaluate(() => HPTet.forceGlints(4));
    await page.waitForTimeout(40);
    if (iphone) await shot(page, 'gate-real-petals-iphone.png');
    else await shot(page, 'gate-real-petals-desktop.png');
  });

  test('content page light desktop stays readable with fuller petals', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'desktop chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner', { keepGate: false, theme: 'light' });
    await page.evaluate(() => {
      const g = document.getElementById('gate');
      if (g) g.hidden = true;
      document.documentElement.classList.remove('gate-open');
      document.documentElement.setAttribute('data-theme', 'light');
      HPTet.apply();
    });
    await page.waitForFunction(() => window.HPTet && HPTet.petalsRunning && HPTet.petalsRunning(), null, { timeout: 8000 });
    await expect(page.locator('html')).toHaveClass(/tet2027/);
    const n = await page.evaluate(() => HPTet.livePetalCount());
    expect(n).toBeGreaterThan(250);
    await expect(page.locator('#tet-petals-front')).toHaveCSS('pointer-events', 'none');
    const moved = await canvasAlive(page, 'tet-petals');
    expect(moved).toBeTruthy();
    await page.evaluate(() => HPTet.forceGlints(3));
    await shot(page, 'page-real-petals-desktop.png');
  });

  test('iphone dark content page petals', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'iphone webkit');
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'owner', { keepGate: false, theme: 'dark' });
    await page.evaluate(() => {
      const g = document.getElementById('gate');
      if (g) g.hidden = true;
      document.documentElement.classList.remove('gate-open');
      document.documentElement.setAttribute('data-theme', 'dark');
      HPTet.apply();
    });
    await page.waitForTimeout(500);
    const n = await page.evaluate(() => HPTet.livePetalCount());
    expect(n).toBeGreaterThan(100);
    await page.evaluate(() => HPTet.forceGlints(3));
    await shot(page, 'page-real-petals-iphone-dark.png');
  });

  test('FPS guard drops density only after slow frames', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner', { keepGate: false, theme: 'light' });
    await page.evaluate(() => {
      const g = document.getElementById('gate');
      if (g) g.hidden = true;
      document.documentElement.classList.remove('gate-open');
      HPTet.apply();
    });
    const before = await page.evaluate(() => ({ n: HPTet.livePetalCount(), d: HPTet.density() }));
    expect(before.d).toBeGreaterThan(0.95);
    await page.evaluate(() => {
      for (let i = 0; i < 70; i++) HPTet.adaptFps(16);
      for (let i = 0; i < 14; i++) HPTet.adaptFps(28);
    });
    const after = await page.evaluate(() => ({ n: HPTet.livePetalCount(), d: HPTet.density() }));
    expect(after.d).toBeLessThan(before.d);
    expect(after.n).toBeLessThan(before.n);
    expect(after.n).toBeGreaterThan(30);
  });

  test('reduced motion draws a static scene', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner', { keepGate: true, reducedMotion: true });
    await page.evaluate(() => HPTet.apply());
    await page.waitForFunction(() => {
      const cv = document.getElementById('tet-petals-front');
      if (!cv) return false;
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, Math.min(80, cv.width), Math.min(80, cv.height)).data;
      for (let i = 3; i < d.length; i += 16) if (d[i] > 0) return true;
      return false;
    }, null, { timeout: 8000 });
    const running = await page.evaluate(() => HPTet.petalsRunning());
    expect(running).toBeFalsy();
    const ink = await page.evaluate(() => {
      const cv = document.getElementById('tet-petals-front') || document.getElementById('tet-rays');
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, Math.min(160, cv.width), Math.min(160, cv.height)).data;
      let a = 0;
      for (let i = 3; i < d.length; i += 16) a += d[i];
      return a;
    });
    expect(ink).toBeGreaterThan(0);
    const sample = async () => page.evaluate(() => {
      const cv = document.getElementById('tet-petals-front');
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(10, 10, 40, 40).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 8) s += d[i] + d[i + 3];
      return s;
    });
    const a = await sample();
    await page.waitForTimeout(400);
    const b = await sample();
    expect(a).toBe(b);
  });
});
