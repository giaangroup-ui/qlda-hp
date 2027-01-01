const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ART = '/opt/cursor/artifacts';
const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function wavBytes() {
  const sampleRate = 8000, seconds = 1.6, n = Math.floor(sampleRate * seconds);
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
    if (opt.delayMs) {
      window.__HP_TEST_DELAY_MS = opt.delayMs;
      try { localStorage.setItem('hp-test-delay', String(opt.delayMs)); } catch (e) {}
    } else {
      try { localStorage.removeItem('hp-test-delay'); } catch (e) {}
    }
    if (opt.keepGate) {
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    } else {
      try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    }
    if (opt.keepGreet) {
      try { sessionStorage.removeItem('hp-tet-greet'); } catch (e) {}
    } else {
      try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    }
    if (opt.staleXung) {
      try { localStorage.setItem('hp-kvxung', opt.staleXung); } catch (e) {}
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
  }, {
    role,
    delayMs: extra.delayMs || 0,
    keepGate: extra.keepGate !== false,
    keepGreet: extra.keepGreet !== false,
    staleXung: extra.staleXung || ''
  });

  const ctx = page.context();
  await ctx.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await ctx.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, text: 'Em nghe rồi, nói OK là vào app nha.', content: [{ type: 'text', text: 'Em nghe rồi, nói OK là vào app nha.' }] })
    });
  });
  await ctx.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    const req = route.request();
    try {
      const b = req.postDataJSON() || {};
      const p = route.request().frame() ? page : page;
      await p.evaluate((t) => {
        window.__HP_TTS_CALLS = window.__HP_TTS_CALLS || [];
        window.__HP_TTS_CALLS.push(t);
      }, b.text || '').catch(() => {});
    } catch (e) {}
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: WAV });
  });
  await ctx.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await ctx.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });

  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  if (!extra.skipReady) {
    await page.waitForFunction(() => window.__HP && window.HPGate && window.__HP.S && window.__HP.identityReady && window.__HP.identityReady(), null, { timeout: 20000 });
  }
}

async function enterApp(page) {
  await page.evaluate(() => {
    try { window.HPGate && HPGate.enter(); } catch (e) {}
    const g = document.getElementById('gate');
    if (g) g.hidden = true;
  });
}

async function shot(page, name) {
  fs.mkdirSync(ART, { recursive: true });
  await page.screenshot({ path: path.join(ART, name), fullPage: false });
}

function greetingBlob(page) {
  return page.evaluate(() => {
    const bits = [];
    const ids = ['tet-greet', 'tet-ribbon', 'kv-jarvis-caption', 'hp-sleep-line', 'toast-t'];
    try { if (window.HPGate && HPGate.lastSay) bits.push(HPGate.lastSay() || ''); } catch (e) {}
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el.hidden) bits.push(el.innerText || el.textContent || '');
    });
    document.querySelectorAll('#mybug .th, #fab .kvsay, .mccap, .hello, .xwish').forEach((el) => {
      if (el && el.offsetParent !== null) bits.push(el.innerText || el.textContent || '');
    });
    return bits.join('\n');
  });
}

test.describe('greeting addressing', () => {
  test.use({ serviceWorkers: 'block' });

  test('owner gate greets anh Gia Ân', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page, 'owner');
    await expect(page.locator('#gate')).toBeVisible();
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    const cap = await page.evaluate(() => (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '');
    expect(cap).toMatch(/Anh|anh Gia Ân|anh/);
    expect(cap).not.toMatch(/chị Thi|Bạn làm em|bạn làm em/i);
    expect(await page.locator('#gate-cap').count()).toBe(0);
    const addr = await page.evaluate(() => window.__HP.myAddr());
    expect(addr.goi).toBe('anh Gia Ân');
    expect(addr.xung).toBe('anh');
  });

  test('Châu Thi Thi is greeted as chị Thi on gate, card, orb, sleep, attendance', async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, 'thi');
    await expect(page.locator('#gate')).toBeVisible();
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    const greetThi = await page.evaluate(() => (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '');
    expect(greetThi).toMatch(/[Cc]hị/);
    expect(greetThi).not.toContain('Gia Ân');
    expect(greetThi).not.toMatch(/Anh làm em|anh Gia Ân/);
    expect(await page.locator('#gate-cap').count()).toBe(0);
    if (browserName === 'chromium') await shot(page, 'gate-thi-talking.png');

    await enterApp(page);
    await page.evaluate(() => { try { window.HPTet && HPTet.showGreeting(true); } catch (e) {} });
    await expect(page.locator('#tet-greet')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#tet-greet .tet-greet-line')).toContainText('chị Thi');
    await expect(page.locator('#tet-greet')).not.toContainText('Gia Ân');
    if (browserName === 'chromium') await shot(page, 'greeting-card-thi.png');
    await page.locator('#tet-greet-x').click();

    await page.evaluate(() => {
      const n = document.querySelector('#kv-mini-orb') || document.querySelector('#fab');
      if (n) n.click();
    });
    await expect(page.locator('#kv-jarvis-overlay')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#kv-jarvis-caption')).toContainText(/[Cc]hị/);
    await expect(page.locator('#kv-jarvis-caption')).not.toContainText('Gia Ân');
    await expect(page.locator('#kv-jarvis-caption')).not.toContainText(/^Anh /);

    await page.evaluate(() => {
      try { window.KV_VOICE_SESSION && KV_VOICE_SESSION.finishClose && KV_VOICE_SESSION.finishClose(); } catch (e) {}
      const ov = document.getElementById('kv-jarvis-overlay');
      if (ov) ov.hidden = true;
      window.__HP.kvShowSleep();
    });
    await expect(page.locator('#hp-sleep-screen')).toBeVisible();
    await expect(page.locator('#hp-sleep-line')).toContainText(/chị/);
    await expect(page.locator('#hp-sleep-line')).not.toContainText('anh');
    const bye = await page.evaluate(() => window.__HP.kvGoodbyeText());
    expect(bye).toMatch(/tạm biệt chị/);
    expect(bye).not.toMatch(/anh/);

    await page.evaluate(() => {
      const el = document.getElementById('hp-sleep-screen');
      if (el) el.hidden = true;
    });
    await page.evaluate(async () => {
      try {
        const keys = Object.keys(localStorage);
        keys.filter((k) => k.indexOf('hp-ccrem-') === 0).forEach((k) => localStorage.removeItem(k));
      } catch (e) {}
      window.__HP_TEST_CC_REMIND.setUser({ user: { uid: window.__HP.S.me } });
      window.__HP_TEST_CC_REMIND.setRec({});
      await window.__HP_TEST_CC_REMIND.tick({ now: new Date('2026-12-31T07:50:00+07:00') });
    });
    await expect(page.locator('#toast')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#toast-t')).toContainText('chấm công sáng');
    await expect(page.locator('#toast-t')).toContainText('chị Thi');
    await expect(page.locator('#toast-t')).not.toContainText('anh');
  });

  test('unclaimed member is greeted as bạn and never anh', async ({ page, browserName }) => {
    await page.setViewportSize(browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await boot(page, 'unclaimed');
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    const cap = await page.evaluate(() => (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '');
    expect(cap).toMatch(/[Bb]ạn/);
    expect(cap).not.toMatch(/\banh\b/i);
    expect(cap).not.toContain('Gia Ân');
    if (browserName === 'chromium') await shot(page, 'gate-unclaimed-talking.png');

    const addr = await page.evaluate(() => window.__HP.myAddr());
    expect(addr.xung).toBe('bạn');
    expect(addr.goi).toBe('bạn');

    await enterApp(page);
    await page.evaluate(() => { try { window.HPTet && HPTet.showGreeting(true); } catch (e) {} });
    await expect(page.locator('#tet-greet .tet-greet-line')).toContainText('bạn');
    await expect(page.locator('#tet-greet')).not.toContainText('Gia Ân');
    await expect(page.locator('#tet-greet')).not.toContainText(/anh Gia/);

    await page.evaluate(() => {
      const n = document.querySelector('#kv-mini-orb') || document.querySelector('#fab');
      if (n) n.click();
    });
    await expect(page.locator('#kv-jarvis-caption')).toContainText(/[Bb]ạn/);
    await expect(page.locator('#kv-jarvis-caption')).not.toContainText(/Anh nói đi/);

    await page.evaluate(() => window.__HP.kvShowSleep());
    await expect(page.locator('#hp-sleep-line')).toContainText('bạn');
    await expect(page.locator('#hp-sleep-line')).not.toContainText('anh');
  });

  test('account switch on same device does not keep previous name', async ({ page }) => {
    await boot(page, 'owner', { staleXung: 'anh' });
    await page.locator('#gate-orb').click();
    await page.waitForFunction(() => {
      const cap = (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '';
      const tts = (window.__HP_TTS_CALLS || []).join(' ');
      return /Anh|anh/.test(cap) || /Anh|anh/.test(tts);
    }, null, { timeout: 8000 });
    await page.evaluate(() => {
      try { localStorage.setItem('hp-kvxung', 'anh'); } catch (e) {}
      try { localStorage.setItem('hp-test-role', 'thi'); } catch (e) {}
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { sessionStorage.removeItem('hp-tet-greet'); } catch (e) {}
    });
    await page.addInitScript(() => {
      window.__HP_TEST_ROLE = 'thi';
      try { localStorage.setItem('hp-test-role', 'thi'); } catch (e) {}
      try { localStorage.setItem('hp-kvxung', 'anh'); } catch (e) {}
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__HP && window.__HP.identityReady && window.__HP.identityReady(), null, { timeout: 20000 });
    await expect(page.locator('#gate')).toBeVisible();
    if (!(await page.evaluate(() => window.HPGate && HPGate.greeted()))) {
      await page.locator('#gate-orb').click();
    }
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 8000 });
    await page.waitForFunction(() => /[Cc]hị/.test((window.HPGate && HPGate.lastSay && HPGate.lastSay()) || ''), null, { timeout: 8000 });
    expect(await page.evaluate(() => HPGate.lastSay() || '')).not.toContain('Gia Ân');
    const leftover = await page.evaluate(() => localStorage.getItem('hp-kvxung'));
    expect(leftover).toBeFalsy();
    const addr = await page.evaluate(() => window.__HP.myAddr());
    expect(addr.goi).toBe('chị Thi');
  });

  test('slow identity waits then greets the correct member', async ({ page }) => {
    await boot(page, 'thi', { delayMs: 1500, skipReady: true });
    await expect(page.locator('#gate')).toBeVisible({ timeout: 8000 });
    const early = await page.evaluate(() => ({
      ready: !!(window.__HP && window.__HP.identityReady && window.__HP.identityReady()),
      greeted: !!(window.HPGate && HPGate.greeted && HPGate.greeted()),
      cap: (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || ''
    }));
    expect(early.ready).toBeFalsy();
    expect(early.cap).not.toMatch(/Gia Ân|Anh làm em/);
    await page.locator('#gate-orb').click();
    await page.waitForFunction(() => window.__HP && window.__HP.identityReady && window.__HP.identityReady(), null, { timeout: 10000 });
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    await page.waitForFunction(() => {
      const cap = (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '';
      const tts = (window.__HP_TTS_CALLS || []).join(' ');
      return /[Cc]hị/.test(cap) || /[Cc]hị/.test(tts);
    }, null, { timeout: 10000 });
    const snap = await page.evaluate(() => ({
      cap: (window.HPGate && HPGate.lastSay && HPGate.lastSay()) || '',
      tts: (window.__HP_TTS_CALLS || []).join(' '),
      addr: window.__HP.myAddr()
    }));
    expect(snap.cap + ' ' + snap.tts).toMatch(/[Cc]hị/);
    expect(snap.cap + ' ' + snap.tts).not.toContain('Gia Ân');
    expect(snap.addr.goi).toBe('chị Thi');
  });

  test('member visible greeting text has no Gia Ân or leading Anh address', async ({ page }) => {
    await boot(page, 'thi');
    await page.waitForFunction(() => window.HPGate && HPGate.greeted(), null, { timeout: 10000 });
    expect(await page.locator('#gate-cap').count()).toBe(0);
    let blob = await greetingBlob(page);
    expect(blob).not.toContain('Gia Ân');
    expect(blob).not.toMatch(/(^|\n)Anh /);

    await enterApp(page);
    await page.evaluate(() => { try { window.HPTet && HPTet.showGreeting(true); } catch (e) {} });
    await expect(page.locator('#tet-greet')).toBeVisible({ timeout: 8000 });
    blob = await greetingBlob(page);
    expect(blob).not.toContain('Gia Ân');
    expect(blob).not.toMatch(/(^|\n)Anh /);
    await page.locator('#tet-greet-x').click();

    await page.evaluate(() => {
      const n = document.querySelector('#kv-mini-orb') || document.querySelector('#fab');
      if (n) n.click();
    });
    await expect(page.locator('#kv-jarvis-overlay')).toBeVisible({ timeout: 8000 });
    blob = await greetingBlob(page);
    expect(blob).not.toContain('Gia Ân');
    expect(blob).not.toMatch(/(^|\n)Anh /);

    await page.evaluate(() => window.__HP.kvShowSleep());
    blob = await greetingBlob(page);
    expect(blob).not.toContain('Gia Ân');
    expect(blob).not.toMatch(/(^|\n)Anh /);
  });
});
