const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';
const ART = '/opt/cursor/artifacts';
test.use({ serviceWorkers: 'block' });

const IDS = [
  'vui_ve', 'cuoi_lon', 'yeu_thuong', 'hung_phan',
  'buon', 'khoc', 'tuc_gian', 'phan_no',
  'ngac_nhien', 'thac_mac', 'suy_nghi', 'tinh_nghich',
  'dong_y', 'cam_on', 'buon_ngu', 'chao_ban'
];

async function boot(page, theme) {
  await page.addInitScript((th) => {
    window.__HP_TEST_ROLE = 'owner';
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e2) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    try { localStorage.setItem('hp-theme', th); } catch (e3) {}
  });
  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate((th) => { document.documentElement.setAttribute('data-theme', th); }, theme);
  await page.waitForFunction(() => window.KV_VOICE_SESSION && KV_VOICE_SESSION.paintOrb, null, { timeout: 15000 });
}

for (const theme of ['dark', 'light']) {
  test(`bubble expressions ${theme}`, async ({ page, browserName }) => {
    test.setTimeout(90000);
    fs.mkdirSync(ART, { recursive: true });
    await boot(page, theme);
    const files = [];
    for (const id of IDS) {
      const file = path.join('/tmp', `bubble-${browserName}-${theme}-${id}.png`);
      await page.evaluate((expr) => {
        let c = document.getElementById('bubble-preview');
        if (!c) {
          c = document.createElement('canvas');
          c.id = 'bubble-preview';
          c.style.width = '280px';
          c.style.height = '280px';
          c.style.background = '#05070c';
          c.style.position = 'fixed';
          c.style.left = '20px';
          c.style.top = '20px';
          c.style.zIndex = '99999';
          document.body.appendChild(c);
        }
        KV_VOICE_SESSION.setEmotion(expr, 'test');
      }, id);
      await page.waitForTimeout(340);
      await page.evaluate(() => {
        const c = document.getElementById('bubble-preview');
        KV_VOICE_SESSION.paintOrb(c, 'idle', { mic: 0.01, out: 0 });
      });
      await page.locator('#bubble-preview').screenshot({ path: file });
      files.push(file);
    }
    if (browserName === 'webkit' && theme === 'dark') {
      const list = files.join(' ');
      execFileSync('ffmpeg', ['-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', '[0][1][2][3]hstack=4[r0];[4][5][6][7]hstack=4[r1];[8][9][10][11]hstack=4[r2];[12][13][14][15]hstack=4[r3];[r0][r1][r2][r3]vstack=4', '-frames:v', '1', '-update', '1', path.join(ART, 'orb-bubble-sheet.png')]);
    }
    await page.evaluate(() => {
      const c = document.getElementById('bubble-preview');
      KV_VOICE_SESSION.setEmotion('vui_ve', 'test');
      for (let i = 0; i < 24; i++) KV_VOICE_SESSION.paintOrb(c, 'listening', { mic: 0.03, out: 0 });
    });
    await page.locator('#bubble-preview').screenshot({ path: path.join(ART, `orb-bubble-listening-${browserName}-${theme}.png`) });
    await page.evaluate(() => {
      const c = document.getElementById('bubble-preview');
      for (let i = 0; i < 24; i++) KV_VOICE_SESSION.paintOrb(c, 'speaking', { mic: 0, out: 0.45 });
    });
    await page.locator('#bubble-preview').screenshot({ path: path.join(ART, `orb-bubble-speaking-${browserName}-${theme}.png`) });
    const perf = await page.evaluate(() => {
      const c = document.getElementById('bubble-preview');
      const t0 = performance.now();
      for (let i = 0; i < 30; i++) KV_VOICE_SESSION.paintOrb(c, 'listening', { mic: 0.02, out: 0 });
      return { paintMs: Math.round(((performance.now() - t0) / 30) * 10) / 10, emotion: c.dataset.emotion };
    });
    console.log('BUBBLE_PERF', browserName, theme, JSON.stringify(perf));
    expect(perf.paintMs).toBeLessThan(20);
  });
}
