const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';
test.use({ serviceWorkers: 'block' });
test.describe.configure({ retries: 1 });

async function boot(page, rate) {
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = 'owner';
    try { localStorage.setItem('hp-test-role', 'owner'); } catch (e) {}
    try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
    try { localStorage.setItem('hp-gate', '0'); } catch (e2) {}
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    const RealAC = window.AudioContext || window.webkitAudioContext;
    function ForcedAC() { return new RealAC({ sampleRate: opt.rate }); }
    ForcedAC.prototype = RealAC.prototype;
    window.AudioContext = ForcedAC;
    window.webkitAudioContext = ForcedAC;
    const silentCtx = new RealAC({ sampleRate: opt.rate });
    const silentDest = silentCtx.createMediaStreamDestination();
    const osc = silentCtx.createOscillator();
    const g = silentCtx.createGain();
    g.gain.value = 0.0001;
    osc.connect(g); g.connect(silentDest);
    osc.start();
    silentCtx.resume();
    window.__HP_TEST_GUM = async () => silentDest.stream;
    navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM;
  }, { rate });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    const res = await fetch('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token', {
      method: 'POST',
      headers: { Origin: 'https://giaangroup-ui.github.io', 'Content-Type': 'application/json' },
      body: '{}'
    });
    const body = await res.text();
    await route.fulfill({ status: res.status, contentType: 'application/json', body });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/**', async (route) => {
    if (route.request().url().includes('qlda-live-token')) return route.fallback();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.route('**/tests/pi-e2e-clip.wav', async (route) => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: fs.readFileSync(path.join(__dirname, 'pi-e2e-clip.wav')) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPLive && window.KV_VOICE_SESSION && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

for (const rate of [44100, 48000]) {
  for (const gain of [1, 0.1]) {
    test(`real Live hears Vietnamese clip ${rate} gain ${gain}`, async ({ page, browserName }) => {
      test.setTimeout(90000);
      await boot(page, rate);
      await page.evaluate(() => window.KV_VOICE_SESSION.open());
      await page.waitForFunction(() => window.HPLive && HPLive.active() && HPLive.ready(), null, { timeout: 20000 });
      await page.waitForFunction(() => {
        const log = HPLive.log() || [];
        return log.some((e) => e.type === 'turn-complete');
      }, null, { timeout: 20000 });
      await page.waitForFunction(() => !HPLive.playing(), null, { timeout: 15000 });

      const played = await page.evaluate(async (g) => {
        const raw = await fetch('/tests/pi-e2e-clip.wav').then((r) => r.arrayBuffer());
        const ctx = new AudioContext();
        const audio = await ctx.decodeAudioData(raw.slice(0));
        const dest = ctx.createMediaStreamDestination();
        const src = ctx.createBufferSource();
        const amp = ctx.createGain();
        amp.gain.value = g;
        src.buffer = audio;
        src.connect(amp);
        amp.connect(dest);
        window.__HP_TEST_GUM = async () => dest.stream;
        navigator.mediaDevices.getUserMedia = window.__HP_TEST_GUM;
        if (HPLive.releaseMic) HPLive.releaseMic();
        await HPLive.resumeFromBackground();
        await ctx.resume();
        const wait0 = Date.now();
        while (Date.now() - wait0 < 12000) {
          const lv = HPLive.levels() || {};
          if (!HPLive.playing() && !lv.blocked) break;
          await new Promise((r) => setTimeout(r, 80));
        }
        await new Promise((r) => setTimeout(r, 500));
        const t0 = Date.now();
        const ended = new Promise((resolve) => { src.onended = () => resolve(Date.now()); });
        src.start();
        const endedAt = await ended;
        return { endedAt, startedAt: t0, dur: audio.duration, ctxRate: HPLive.audioContext() && HPLive.audioContext().sampleRate };
      }, gain);

      console.log('LOG', JSON.stringify(await page.evaluate(() => ({ log: (HPLive.log()||[]).filter((e) => /mic|heard|turn|uplink|graph|source/.test(e.type)).slice(-16), mic: HPLive.levels(), rate: HPLive.audioContext() && HPLive.audioContext().sampleRate }))));
      await page.waitForFunction(() => {
        const heard = (HPLive.log() || []).filter((e) => e.type === 'heard').map((e) => e.detail).join('');
        return /hợp\s*phát|tiến\s*độ|chào/i.test(heard);
      }, null, { timeout: 15000 });
      await page.waitForFunction((endedAt) => (HPLive.log() || []).some((e) => e.type === 'turn-start' && e.t >= endedAt - 400), played.endedAt, { timeout: 12000 });
      const playedBefore = await page.evaluate(() => window.__HP_LIVE_PLAYED || 0);
      await page.waitForFunction((n) => (window.__HP_LIVE_PLAYED || 0) > n || HPLive.playing(), playedBefore, { timeout: 12000 });
      const evidence = await page.evaluate((endedAt) => {
        const log = HPLive.log() || [];
        const heard = log.filter((e) => e.type === 'heard').map((e) => e.detail).join('');
        const turn = log.filter((e) => e.type === 'turn-start' && e.t >= endedAt - 400).slice(-1)[0];
        const done = log.filter((e) => e.type === 'turn-complete' && turn && e.t >= turn.t).slice(-1)[0];
        const audio = window.__HP_LIVE_PLAYED || 0;
        return { heard, turnAt: turn && turn.t, rate: HPLive.audioContext() && HPLive.audioContext().sampleRate, audio, delayMs: turn ? turn.t - endedAt : null };
      }, played.endedAt);
      console.log('E2E', browserName, rate, gain, JSON.stringify(evidence));
      expect(evidence.heard).toMatch(/hợp\s*phát|tiến\s*độ|chào/i);
      expect(evidence.delayMs).toBeGreaterThan(-500);
      expect(evidence.delayMs).toBeLessThan(3000);
      expect(evidence.audio).toBeGreaterThan(0);
      expect(evidence.rate).toBe(rate);
    });
  }
}
