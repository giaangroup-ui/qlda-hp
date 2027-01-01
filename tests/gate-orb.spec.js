const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function wavBytes() {
  const sampleRate = 8000, seconds = 0.25, n = Math.floor(sampleRate * seconds);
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

async function bootGate(page, role, theme, extra) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    if (opt.theme) {
      try { localStorage.setItem('hp-theme', opt.theme); } catch (e) {}
    }
    class FakeSR {
      constructor() {
        this.lang = 'vi-VN';
        this.continuous = false;
        this.interimResults = true;
        this.maxAlternatives = 1;
      }
      start() {
        window.__HP_LAST_SR = this;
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
    if (!opt.noSR) {
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', readyState: 'live' }] });
    }
    } else {
      window.SpeechRecognition = undefined;
      window.webkitSpeechRecognition = undefined;
    }
  }, { role, theme: theme || 'light', micDenied: !!(extra && extra.micDenied), noSR: !!(extra && extra.noSR) });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, text: 'Em nghe chị rồi, nói OK là vào app nha.', content: [{ type: 'text', text: 'Em nghe chị rồi, nói OK là vào app nha.' }] })
    });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    const req = route.request();
    try {
      const b = req.postDataJSON() || {};
      await page.evaluate((t) => {
        window.__HP_TTS_CALLS = window.__HP_TTS_CALLS || [];
        window.__HP_TTS_CALLS.push(t);
      }, b.text || '');
    } catch (e) {}
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: WAV });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });

  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: theme === 'dark' ? 'dark' : 'light' });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPGate && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
  await page.evaluate((th) => {
    if (th) document.documentElement.setAttribute('data-theme', th);
    window.__HP.S.ai = async () => ({ text: 'Em nghe rồi, nói OK là vào app nha.' });
    try { window.HPTet && HPTet.apply(); } catch (e) {}
  }, theme || 'light');
}

async function hear(page, text) {
  await page.evaluate((t) => window.HPGate.hear(t), text);
}

test.describe('gate orb', () => {
  test('gate shows only the orb', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 390, height: 844 });
    await bootGate(page, 'owner', 'light');
    await expect(page.locator('#gate')).toBeVisible();
    await expect(page.locator('#gate-orb')).toBeVisible();
    await expect(page.locator('#gate .gk')).toHaveCount(0);
    await expect(page.locator('#gate .gt')).toHaveCount(0);
    await expect(page.locator('#g-open')).toHaveCount(0);
    await expect(page.locator('#gant')).toHaveCount(0);
    await expect(page.locator('#gsay2')).toHaveCount(0);
    await expect(page.locator('#gate-ctl')).toBeVisible();
  });

  test('tap speaks playful line and requests neural TTS', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await page.setViewportSize({ width: 1280, height: 800 });
    await bootGate(page, 'thi', 'light');
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    await page.waitForFunction(() => /PI đây|Alooo|trò chuyện/i.test(HPGate.lastSay() || ''), null, { timeout: 8000 });
    await page.waitForFunction(() => (window.__HP_TTS_CALLS || []).length > 0, null, { timeout: 8000 });
    const calls = await page.evaluate(() => window.__HP_TTS_CALLS || []);
    expect(calls.join(' ')).toMatch(/PI đây|Alooo|trò chuyện/i);
  });

  test('saying OK enters the app', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootGate(page, 'owner', 'light');
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    await hear(page, 'OK');
    await expect(page.locator('#gate')).toBeHidden({ timeout: 8000 });
  });

  test('other speech gets AI reply and stays on gate', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootGate(page, 'thi', 'light');
    await page.locator('#gate-orb').click();
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 8000 });
    await hear(page, 'Hôm nay trời đẹp quá');
    await expect(page.locator('#gate')).toBeVisible();
    await page.waitForFunction(() => /nghe|OK|vào app/i.test(HPGate.lastSay() || ''), null, { timeout: 8000 });
    await expect(page.locator('#gate')).toBeVisible();
  });

  test('triple tap enters the app', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootGate(page, 'owner', 'light');
    await page.evaluate(() => {
      const c = document.getElementById('gate-orb');
      c.click();
      c.click();
      c.click();
    });
    await expect(page.locator('#gate')).toBeHidden({ timeout: 5000 });
  });

  test('mic denied shows hint and triple tap enters', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await bootGate(page, 'thi', 'light', { micDenied: true });
    await page.locator('#gate-orb').click();
    await page.waitForFunction(() => window.HPGate.greeted(), null, { timeout: 10000 });
    await expect(page.locator('#gate-hint')).toBeVisible();
    await expect(page.locator('#gate-hint')).toContainText(/Chạm 3 lần để vào app|Chạm để trò chuyện với PI/);
    await page.waitForTimeout(500);
    await page.locator('#gate-orb').click();
    await expect(page.locator('#gate')).toBeVisible();
    await page.evaluate(() => {
      const c = document.getElementById('gate-orb');
      c.click();
      c.click();
      c.click();
    });
    await expect(page.locator('#gate')).toBeHidden({ timeout: 8000 });
  });

  test('iphone gate orb idle and talking screenshots', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await page.setViewportSize({ width: 390, height: 844 });
    await bootGate(page, 'owner', 'light');
    await page.waitForTimeout(900);
    fs.mkdirSync(ART, { recursive: true });
    await page.screenshot({ path: path.join(ART, 'gate-orb-iphone.png') });
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    await page.screenshot({ path: path.join(ART, 'gate-orb-iphone-talking.png') });
  });

  for (const theme of ['dark', 'light']) {
    test(`iphone gate bubble ${theme}`, async ({ page, browserName }) => {
      test.skip(browserName !== 'webkit', 'webkit');
      await page.setViewportSize({ width: 390, height: 844 });
      await bootGate(page, 'owner', theme);
      await page.waitForFunction(() => window.KV_VOICE_SESSION && KV_VOICE_SESSION.assetsReady && KV_VOICE_SESSION.assetsReady(), null, { timeout: 15000 });
      await page.waitForTimeout(700);
      fs.mkdirSync(ART, { recursive: true });
      await page.screenshot({ path: path.join(ART, `gate-bubble-iphone-${theme}.png`) });
    });
  }
});
