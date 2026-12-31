const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

async function boot(page, role, theme, browserName, extra) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    if (opt.theme) {
      try { localStorage.setItem('hp-theme', opt.theme); } catch (e) {}
    }
    if (opt.tetOff) {
      try { localStorage.setItem('hp-tet2027', '0'); } catch (e) {}
    }
    if (opt.keepGreet) {
      try { sessionStorage.removeItem('hp-tet-greet'); } catch (e) {}
    }
    class FakeSR {
      constructor() { this.lang = 'vi-VN'; this.continuous = false; this.interimResults = true; this.maxAlternatives = 1; }
      start() { setTimeout(() => { try { this.onstart && this.onstart(); } catch (e) {} }, 0); }
      stop() { setTimeout(() => { try { this.onend && this.onend(); } catch (e) {} }, 0); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
  }, { role, theme: theme || '', tetOff: !!(extra && extra.tetOff), keepGreet: extra && extra.keepGreet !== false });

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

  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: theme === 'dark' ? 'dark' : 'light' });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
  await page.evaluate((th) => {
    const g = document.getElementById('gate');
    if (g) g.hidden = true;
    if (th) document.documentElement.setAttribute('data-theme', th);
    try { window.HPTet && window.HPTet.apply(); } catch (e) {}
  }, theme || '');
  await page.waitForTimeout(900);
}

async function shot(page, name) {
  fs.mkdirSync(ART, { recursive: true });
  await page.screenshot({ path: path.join(ART, name + '.png'), fullPage: false });
}

test.describe('tet2027 pink theme', () => {
  test('desktop home owner light: petals, greeting, ribbon', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'desktop chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner', 'light', browserName);
    await expect(page.locator('html')).toHaveClass(/tet2027/);
    const canvas = page.locator('#tet-petals');
    const front = page.locator('#tet-petals-front');
    await expect(canvas).toHaveCount(1);
    await expect(front).toHaveCount(1);
    await expect(canvas).toHaveCSS('pointer-events', 'none');
    await expect(front).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('#tet-greet')).toBeVisible();
    await expect(page.locator('#tet-greet-t')).toContainText('Chúc Mừng Năm Mới 2027');
    await expect(page.locator('#tet-ribbon')).toBeVisible();
    await shot(page, 'greeting-card');
    await page.locator('#tet-greet-x').click();
    await expect(page.locator('#tet-greet')).toBeHidden();
    await page.waitForTimeout(700);
    await shot(page, 'desktop-home');
  });

  test('iphone home owner light', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'iphone webkit');
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'owner', 'light', browserName);
    await expect(page.locator('#tet-petals')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('#tet-petals-front')).toHaveCSS('pointer-events', 'none');
    await page.locator('#tet-greet-x').click();
    await expect(page.locator('#tet-greet')).toBeHidden();
    await page.waitForTimeout(700);
    await shot(page, 'iphone-home-light');
  });

  test('iphone home owner dark', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'iphone webkit');
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'owner', 'dark', browserName);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('#tet-greet-x').click();
    await page.waitForTimeout(700);
    await shot(page, 'iphone-home-dark');
  });

  test('member Châu Thi Thi sees personalized greeting', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'desktop chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'thi', 'light', browserName);
    await expect(page.locator('#tet-greet')).toBeVisible();
    await expect(page.locator('#tet-greet .tet-greet-line')).toContainText('chị Thi');
    await page.locator('#tet-greet-x').click();
    await expect(page.locator('#tet-ribbon')).toBeVisible();
  });

  test('toggle off removes theme', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'desktop chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner', 'light', browserName);
    await page.locator('#tet-greet-x').click();
    await page.locator('#set-open').click();
    await expect(page.locator('#setd')).toBeVisible();
    await page.locator('[data-set="tet2027"][data-v="0"]').click();
    await expect(page.locator('html')).not.toHaveClass(/tet2027/);
    await expect(page.locator('#tet-petals')).toHaveCount(0);
    await expect(page.locator('#tet-petals-front')).toHaveCount(0);
    await expect(page.locator('#tet-ribbon')).toHaveCount(0);
    await expect(page.locator('#tet-greet')).toHaveCount(0);
  });

  test('orb overlay stays readable on pink theme', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'desktop chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'thi', 'dark', browserName);
    await page.locator('#tet-greet-x').click();
    await page.evaluate(() => { const n = document.querySelector('#kv-mini-orb'); if (n) n.click(); });
    await expect(page.locator('#kv-jarvis-overlay')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#kv-jarvis-settings-btn')).toBeVisible();
    await shot(page, 'orb-overlay-pink');
  });

  test('iphone member light petals and greeting', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'iphone webkit');
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'thi', 'light', browserName);
    await expect(page.locator('#tet-petals')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('#tet-petals-front')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('#tet-greet .tet-greet-line')).toContainText('chị Thi');
    await page.locator('#tet-greet-x').click();
    await expect(page.locator('#tet-greet')).toBeHidden();
  });
});
