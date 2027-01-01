const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';
test.use({ serviceWorkers: 'block' });

async function boot(page) {
  await page.addInitScript(() => {
    window.__HP_TEST_ROLE = 'owner';
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e2) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
  });
  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.KV_VOICE_SESSION && KV_VOICE_SESSION.paintOrb, null, { timeout: 15000 });
}

function hold(level, frames) {
  return Array.from({ length: frames }, () => level);
}

test('orb AGC punches quiet speech and stays calm on noise', async ({ page }) => {
  await boot(page);
  const noise = hold(0.002, 90);
  const speech = [];
  for (let i = 0; i < 48; i++) speech.push(0.012 + 0.006 * Math.abs(Math.sin(i / 3)));
  const loud = hold(0.24, 36);

  const result = await page.evaluate(({ noise, speech, loud }) => {
    const canvas = document.createElement('canvas');
    canvas.style.width = '320px';
    canvas.style.height = '320px';
    document.body.appendChild(canvas);
    function run(phase, key, seq) {
      const amps = [];
      const cores = [];
      for (let i = 0; i < seq.length; i++) {
        const lv = { mic: 0.002, out: 0, bands: [seq[i], seq[i] * 0.8, seq[i] * 0.6, seq[i] * 0.4] };
        lv[key] = seq[i];
        if (phase === 'speaking') lv.mic = 0;
        KV_VOICE_SESSION.paintOrb(canvas, phase, lv);
        amps.push((+canvas.dataset.amp || 0) / 100);
        cores.push((+canvas.dataset.core || 100) / 100);
      }
      return { last: amps[amps.length - 1], peak: Math.max.apply(null, amps), corePeak: Math.max.apply(null, cores) };
    }
    run('listening', 'mic', noise);
    const quiet = run('listening', 'mic', noise);
    const talk = run('listening', 'mic', speech);
    const after = run('listening', 'mic', noise);
    const loudTalk = run('listening', 'mic', loud);
    run('speaking', 'out', noise.concat(noise).concat(noise));
    const speakNoise = run('speaking', 'out', noise);
    const speakTalk = run('speaking', 'out', speech);
    return { quiet, talk, after, loudTalk, speakNoise, speakTalk };
  }, { noise, speech, loud });

  expect(result.quiet.last).toBeLessThan(0.15);
  expect(result.talk.peak).toBeGreaterThan(0.6);
  expect(result.talk.corePeak).toBeGreaterThan(1.25);
  expect(result.talk.corePeak).toBeLessThanOrEqual(1.35);
  expect(result.after.last).toBeLessThan(0.2);
  expect(result.loudTalk.peak).toBeLessThanOrEqual(1);
  expect(result.loudTalk.corePeak).toBeLessThanOrEqual(1.35);
  expect(result.speakNoise.last).toBeLessThan(0.15);
  expect(result.speakTalk.peak).toBeGreaterThan(0.6);
});
