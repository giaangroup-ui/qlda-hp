const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.HP_BASE || 'http://127.0.0.1:8765';

function pcmB64() {
  const n = 960;
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 6000), i * 2);
  return buf.toString('base64');
}
const PCM = pcmB64();

async function boot(page, role, extra) {
  extra = extra || {};
  await page.addInitScript((opt) => {
    window.__HP_TEST_ROLE = opt.role;
    window.__HP_FORCE_HALFDUPLEX = !!opt.half;
    try { localStorage.setItem('hp-test-role', opt.role); } catch (e) {}
    if (opt.gate) {
      try { sessionStorage.removeItem('hp-gate'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '1'); } catch (e) {}
      window.__HP_TEST_GATE_GESTURE = true;
    } else {
      try { sessionStorage.setItem('hp-gate', '1'); } catch (e) {}
      try { localStorage.setItem('hp-gate', '0'); } catch (e) {}
    }
    try { sessionStorage.setItem('hp-tet-greet', '1'); } catch (e) {}
    window.__HP_LIVE_SETUPS = [];
    window.__HP_LIVE_INTERRUPTS = 0;
    window.__HP_ECHO_HITS = 0;
    window.__HP_WS_OPEN = 0;
    class FakeWS {
      constructor() {
        this.readyState = 0;
        window.__HP_LIVE_WS = this;
        window.__HP_WS_OPEN = (window.__HP_WS_OPEN || 0) + 1;
        setTimeout(() => { this.readyState = 1; try { this.onopen && this.onopen({}); } catch (e) {} }, 0);
      }
      send(raw) {
        let msg = {};
        try { msg = JSON.parse(raw); } catch (e) { msg = {}; }
        if (msg.setup) {
          window.__HP_LIVE_SETUPS.push(msg.setup);
          setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }); } catch (e) {} }, 0);
        }
        const audio = msg.realtimeInput && msg.realtimeInput.audio && msg.realtimeInput.audio.data;
        if (audio) {
          try {
            const bin = atob(audio);
            for (let i = 0; i < bin.length; i++) if (bin.charCodeAt(i) !== 0) { window.__HP_MIC_NONEZERO = (window.__HP_MIC_NONEZERO || 0) + 1; break; }
          } catch (e) {}
        }
        if (audio && window.__HP_MODEL_SPEAKING) {
          let silent = true;
          try {
            const bin = atob(audio);
            for (let i = 0; i < bin.length; i++) if (bin.charCodeAt(i) !== 0) { silent = false; break; }
          } catch (e) { silent = false; }
          if (!silent) {
            window.__HP_ECHO_HITS = (window.__HP_ECHO_HITS || 0) + 1;
            window.__HP_LIVE_INTERRUPTS = (window.__HP_LIVE_INTERRUPTS || 0) + 1;
            try { this.onmessage && this.onmessage({ data: JSON.stringify({ serverContent: { interrupted: true } }) }); } catch (e) {}
          }
        }
        if (msg.realtimeInput && msg.realtimeInput.audio && window.__HP_FAKE_UTTER && !window.__HP_MODEL_SPEAKING) {
          window.__HP_FAKE_UTTER = false;
          msg.clientContent = { turns: [{ role: 'user', parts: [{ text: 'xin chào' }] }] };
        }
        if (msg.clientContent) {
          window.__HP_MODEL_SPEAKING = true;
          setTimeout(() => {
            try {
              this.onmessage && this.onmessage({ data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: 'PI nghe rồi nè, đổi giọng cô bé nếu anh muốn.' },
                  modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: opt.pcm } }] }
                }
              }) });
              this.onmessage && this.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
            } catch (e) {}
            setTimeout(() => { window.__HP_MODEL_SPEAKING = false; }, 450);
          }, 20);
        }
      }
      close() { this.readyState = 3; try { this.onclose && this.onclose({ code: 1000 }); } catch (e) {} }
    }
    window.WebSocket = FakeWS;
    const FakeAC = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = {}; this.audioWorklet = null; }
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; }
      createBuffer(c, n, r) { return { duration: (n || 8) / (r || 24000), length: n || 8, numberOfChannels: 1, sampleRate: r || 24000, getChannelData() { return new Float32Array(n || 8); } }; }
      createBufferSource() {
        const src = { buffer: null, onended: null, connect() { return this; }, disconnect() {}, start() { setTimeout(() => { try { if (src.onended) src.onended(); } catch (e) {} }, 280); }, stop() { try { if (src.onended) src.onended(); } catch (e) {} } };
        return src;
      }
      createMediaStreamSource() { return { connect() { return this; }, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, getByteTimeDomainData(a) { if (a) a.fill(140); }, connect() {}, disconnect() {} }; }
      createMediaStreamDestination() { return { stream: {}, connect() {} }; }
      createScriptProcessor() {
        const proc = { connect() {}, disconnect() {}, onaudioprocess: null };
        proc._timer = setInterval(() => {
          if (!proc.onaudioprocess) return;
          const data = new Float32Array(4096);
          for (let i = 0; i < data.length; i++) data[i] = 0.05;
          proc.onaudioprocess({ inputBuffer: { getChannelData() { return data; } } });
        }, 40);
        const origDisc = proc.disconnect;
        proc.disconnect = function () { clearInterval(proc._timer); origDisc.call(proc); };
        return proc;
      }
    };
    window.AudioContext = FakeAC;
    window.webkitAudioContext = FakeAC;
    if (navigator.mediaDevices) {
      const gum = async () => ({ getTracks: () => [{ stop() {}, kind: 'audio', enabled: true, muted: false, readyState: 'live' }], getAudioTracks: () => [{ stop() {}, kind: 'audio', enabled: true, muted: false, readyState: 'live' }] });
      try { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: gum }); } catch (e) { navigator.mediaDevices.getUserMedia = gum; }
    }
  }, { role, pcm: PCM, half: extra.half !== false, gate: !!extra.gate });

  await page.route('**/firebasejs/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(__dirname, 'firebase-mock.js'), 'utf8') });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'auth_tokens/test-' + Date.now(), expireTime: new Date(Date.now() + 1800000).toISOString() }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, text: 'PI nghe rồi.', content: [{ type: 'text', text: 'PI nghe rồi.' }] }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-tts**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(64) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, vapidPublicKey: 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s' }) });
  });
  await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-law**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__HP && window.HPLive && window.__HP.S && window.__HP.S.uidReady, null, { timeout: 20000 });
}

test.describe('PI Live iPhone guards', () => {
  test('non-admin never opens a Live WebSocket or fetches a token', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    let tokens = 0;
    await boot(page, 'thi', { half: false, gate: true });
    await page.route('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token**', async (route) => {
      tokens++;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'should-not-run' }) });
    });
    expect(await page.evaluate(() => window.HPLive.enabled())).toBeFalsy();
    await page.locator('#gate').click({ position: { x: 20, y: 20 } });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { try { window.HPGate.hear('xin chào'); } catch (e) {} });
    await page.evaluate(() => { try { sessionStorage.setItem('hp-gate', '1'); window.KV_VOICE_SESSION.open(); } catch (e) {} });
    await page.waitForTimeout(800);
    const snap = await page.evaluate(() => ({
      ws: window.__HP_WS_OPEN || 0,
      setups: (window.__HP_LIVE_SETUPS || []).length,
      live: !!(window.HPLive && HPLive.active && HPLive.active()),
      enabled: HPLive.enabled()
    }));
    expect(snap.enabled).toBeFalsy();
    expect(snap.ws).toBe(0);
    expect(snap.setups).toBe(0);
    expect(snap.live).toBeFalsy();
    expect(tokens).toBe(0);
  });

  test('five rapid Live starts open one socket and one mic, greeting plays, mic gets a reply', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { half: true });
    await page.evaluate(async () => {
      const hooks = {
        mode: 'app',
        needGesture: () => false,
        unlock: () => {},
        history: () => [],
        addr: () => ({ xung: 'anh', Xung: 'Anh', goi: 'anh' })
      };
      await Promise.all([1, 2, 3, 4, 5].map(() => window.HPLive.start(hooks)));
    });
    await page.waitForFunction(() => window.HPLive && HPLive.active() && HPLive.ready(), null, { timeout: 10000 });
    await page.waitForFunction(() => (window.__HP_LIVE_PLAYED || 0) > 0, null, { timeout: 8000 });
    const mid = await page.evaluate(() => ({
      ws: window.__HP_WS_OPEN || 0,
      setups: (window.__HP_LIVE_SETUPS || []).length,
      played: window.__HP_LIVE_PLAYED || 0,
      log: (HPLive.log() || []).map((x) => x.type)
    }));
    expect(mid.ws).toBe(1);
    expect(mid.setups).toBe(1);
    expect(mid.played).toBeGreaterThan(0);
    expect(mid.log).toContain('setupComplete');
    await page.evaluate(() => { window.__HP_FAKE_UTTER = true; });
    await page.waitForFunction(() => (window.__HP_LIVE_PLAYED || 0) > 1, null, { timeout: 8000 });
    const end = await page.evaluate(() => ({
      ws: window.__HP_WS_OPEN || 0,
      micStarts: (HPLive.log() || []).filter((x) => x.type === 'mic-start').length
    }));
    expect(end.ws).toBe(1);
    expect(end.micStarts).toBe(1);
  });

  test('fake mic rms reaches the socket and silence does not create extra turns', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    test.setTimeout(90000);
    await boot(page, 'owner', { half: true });
    await page.mouse.click(20, 20);
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    await page.waitForFunction(() => (window.__HP_MIC_NONEZERO || 0) > 0 || (window.__HP_LIVE_SILENT || 0) > 0, null, { timeout: 12000 });
    const turns0 = await page.evaluate(() => (HPLive.log() || []).filter((x) => x.type === 'turn-start').length);
    await page.waitForTimeout(60000);
    const end = await page.evaluate(() => ({
      nonzero: window.__HP_MIC_NONEZERO || 0,
      turns: (HPLive.log() || []).filter((x) => x.type === 'turn-start').length,
      unprompted: (HPLive.log() || []).filter((x) => x.type === 'turn-start' && x.detail === 'unprompted').length,
      route: (HPLive.log() || []).filter((x) => x.type === 'play-route').map((x) => x.detail)
    }));
    expect(end.nonzero).toBeGreaterThan(0);
    expect(end.turns).toBe(turns0);
    expect(end.unprompted).toBe(0);
    expect(end.route).toContain('audiocontext');
  });

  test('owner gate waits for delayed identity then starts Live', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await page.addInitScript(() => { window.__HP_TEST_DELAY_MS = 1200; });
    await boot(page, 'owner', { half: true, gate: true });
    await expect(page.locator('#gate-hint')).toContainText('Chạm để trò chuyện với PI');
    await page.locator('#gate').click({ position: { x: 24, y: 24 } });
    await page.waitForFunction(() => window.HPLive && HPLive.active() && HPLive.mode() === 'gate', null, { timeout: 12000 });
    const log = await page.evaluate(() => (HPLive.log() || []).map((x) => x.type + ' ' + x.detail).join('\n'));
    expect(log).toMatch(/engine live/);
    expect(await page.evaluate(() => HPLive.enabled())).toBeTruthy();
  });

  test('half-duplex echo does not interrupt or switch voice from PI speech', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'webkit');
    await boot(page, 'owner', { half: true });
    await page.mouse.click(20, 20);
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    await page.waitForFunction(() => (window.__HP_MIC_NONEZERO || 0) > 0 || (window.__HP_LIVE_SILENT || 0) > 0, null, { timeout: 12000 });
    await page.evaluate(() => window.HPLive.sendText('Hôm nay việc thế nào?'));
    await page.waitForFunction(() => (window.__HP_LIVE_SILENT || 0) > 0, null, { timeout: 8000 });
    await page.waitForTimeout(900);
    const snap = await page.evaluate(() => ({
      echo: window.__HP_ECHO_HITS || 0,
      interrupts: window.__HP_LIVE_INTERRUPTS || 0,
      setups: (window.__HP_LIVE_SETUPS || []).length,
      voice: HPLive.voice(),
      silent: window.__HP_LIVE_SILENT || 0,
      child: HPLive.parseVoiceCmd('em bé'),
      loose: HPLive.parseVoiceCmd('cô bé'),
      cmd: HPLive.parseVoiceCmd('giọng em bé')
    }));
    expect(snap.silent).toBeGreaterThan(0);
    expect(snap.echo).toBe(0);
    expect(snap.interrupts).toBe(0);
    expect(snap.setups).toBe(1);
    expect(snap.voice).toBe('Aoede');
    expect(snap.child).toBeNull();
    expect(snap.loose).toBeNull();
    expect(snap.cmd && snap.cmd.style).toBe('child');
  });

  test('voice switch twice stays bounded', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await boot(page, 'owner', { half: false });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    await page.evaluate(() => window.HPLive.handleHeard('giọng em bé'));
    await page.waitForFunction(() => window.HPLive.voice() === 'Leda', null, { timeout: 8000 });
    await page.evaluate(() => window.HPLive.handleHeard('giọng nam số 3'));
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.HPLive.voice())).toBe('Leda');
    await page.waitForTimeout(5100);
    await page.evaluate(() => window.HPLive.handleHeard('giọng nam số 3'));
    await page.waitForFunction(() => window.HPLive.voice() === 'Charon', null, { timeout: 8000 });
    const setups = await page.evaluate(() => (window.__HP_LIVE_SETUPS || []).length);
    expect(setups).toBeLessThanOrEqual(3);
  });

  test('gate to app closes gate live before in-app session', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await boot(page, 'owner', { gate: true, half: false });
    await page.locator('#gate').click({ position: { x: 20, y: 20 } });
    await page.waitForFunction(() => window.HPLive && HPLive.active() && HPLive.mode() === 'gate', null, { timeout: 10000 });
    await page.evaluate(() => window.HPGate.hear('OK'));
    await page.waitForFunction(() => document.getElementById('gate') && document.getElementById('gate').hidden, null, { timeout: 8000 });
    const afterGate = await page.evaluate(() => ({ live: !!(window.HPLive && HPLive.active()), mode: HPLive.mode() }));
    expect(afterGate.live).toBeFalsy();
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    const snap = await page.evaluate(() => ({
      mode: HPLive.mode(),
      wake: !!(window.KV_VOICE_SESSION.wakeEnabled && KV_VOICE_SESSION.wakeEnabled() && document.querySelector('#kv-goi-pi')),
      live: HPLive.active()
    }));
    expect(snap.mode).toBe('app');
    expect(snap.live).toBeTruthy();
  });

  test('background then foreground keeps one live session', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    await boot(page, 'owner', { half: false });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    const before = await page.evaluate(() => (window.__HP_LIVE_SETUPS || []).length);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({
      live: HPLive.active(),
      setups: (window.__HP_LIVE_SETUPS || []).length,
      mode: HPLive.mode()
    }));
    expect(after.live).toBeTruthy();
    expect(after.mode).toBe('app');
    expect(after.setups).toBe(before);
  });

  test('three minute simulated conversation does not runaway', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium');
    test.setTimeout(220000);
    await boot(page, 'owner', { half: true });
    await page.evaluate(() => window.KV_VOICE_SESSION.open());
    await page.waitForFunction(() => window.KV_VOICE_SESSION.live && KV_VOICE_SESSION.live(), null, { timeout: 10000 });
    const t0 = Date.now();
    let n = 0;
    while (Date.now() - t0 < 180000) {
      await page.evaluate((i) => window.HPLive.sendText('Câu số ' + i + ', hôm nay việc thế nào?'), n++);
      await page.waitForTimeout(4000);
      const setups = await page.evaluate(() => (window.__HP_LIVE_SETUPS || []).length);
      expect(setups).toBeLessThanOrEqual(2);
      expect(await page.evaluate(() => window.HPLive.active())).toBeTruthy();
    }
    const end = await page.evaluate(() => ({
      setups: (window.__HP_LIVE_SETUPS || []).length,
      echo: window.__HP_ECHO_HITS || 0,
      interrupts: window.__HP_LIVE_INTERRUPTS || 0,
      log: (HPLive.log() || []).length
    }));
    expect(end.setups).toBe(1);
    expect(end.echo).toBe(0);
    expect(end.log).toBeGreaterThan(0);
    expect(end.log).toBeLessThanOrEqual(200);
  });
});
