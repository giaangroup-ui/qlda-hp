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
  'dong_y', 'cam_on', 'buon_ngu', 'chao_ban',
  'e_then', 'xau_ho', 'lo_lang', 'so_hai',
  'chong_mat', 'hon', 'le_luoi', 'ngau',
  'tu_hao', 'met_moi', 'khoc_vui', 'ngac_nhien_vui'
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
  await page.waitForFunction(() => window.KV_VOICE_SESSION && KV_VOICE_SESSION.paintOrb && KV_VOICE_SESSION.assetsReady && KV_VOICE_SESSION.assetsReady(), null, { timeout: 15000 });
}

for (const theme of ['dark', 'light']) {
  test(`bubble expressions ${theme}`, async ({ page, browserName }) => {
    test.setTimeout(120000);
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
          c.style.width = '320px';
          c.style.height = '435px';
          c.style.background = '#05070c';
          c.style.position = 'fixed';
          c.style.left = '20px';
          c.style.top = '20px';
          c.style.zIndex = '99999';
          document.body.appendChild(c);
        }
        KV_VOICE_SESSION.setEmotion(expr, 'test');
      }, id);
      await page.waitForTimeout(380);
      await page.evaluate(() => {
        const c = document.getElementById('bubble-preview');
        KV_VOICE_SESSION.paintOrb(c, 'idle', { mic: 0.01, out: 0 });
      });
      await page.locator('#bubble-preview').screenshot({ path: file });
      files.push(file);
    }
    if (browserName === 'webkit' && theme === 'dark') {
      const labeled = files.map((file, i) => {
        const out = path.join('/tmp', `bubble-label-${i}.png`);
        execFileSync('ffmpeg', ['-y', '-i', file, '-vf', `drawtext=text='${IDS[i]}':x=8:y=8:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.45`, '-frames:v', '1', '-update', '1', out]);
        return out;
      });
      const rows = [];
      for (let r = 0; r < 5; r++) {
        const slice = labeled.slice(r * 6, r * 6 + 6);
        while (slice.length < 6) {
          const blank = path.join('/tmp', `bubble-blank-${r}-${slice.length}.png`);
          execFileSync('ffmpeg', ['-y', '-i', labeled[0], '-vf', 'drawbox=x=0:y=0:w=iw:h=ih:color=0x05070c:t=fill', '-frames:v', '1', '-update', '1', blank]);
          slice.push(blank);
        }
        rows.push(slice);
      }
      const rowFiles = rows.map((slice, r) => {
        const out = path.join('/tmp', `bubble-row-${r}.png`);
        execFileSync('ffmpeg', ['-y', ...slice.flatMap((f) => ['-i', f]), '-filter_complex', '[0][1][2][3][4][5]hstack=6', '-frames:v', '1', '-update', '1', out]);
        return out;
      });
      execFileSync('ffmpeg', ['-y', ...rowFiles.flatMap((f) => ['-i', f]), '-filter_complex', '[0][1][2][3][4]vstack=5', '-frames:v', '1', '-update', '1', path.join(ART, 'orb-bubble-sheet.png')]);
      const refPath = path.join(__dirname, '..', 'docs', 'ref', 'orb-emotions-ref.png');
      if (fs.existsSync(refPath)) {
        execFileSync('ffmpeg', ['-y', '-i', refPath, '-i', path.join(ART, 'orb-bubble-sheet.png'), '-filter_complex', '[0]scale=1120:1120[ref];[1]scale=1120:1120[ours];[ref][ours]hstack', '-frames:v', '1', '-update', '1', path.join(ART, 'orb-bubble-compare.png')]);
      }
      async function morphRow(from, to, tag) {
        const shots = await page.evaluate(async ({ fromExpr, toExpr }) => {
          const c = document.getElementById('bubble-preview');
          KV_VOICE_SESSION.setEmotion(fromExpr, 'test');
          await new Promise((resolve) => setTimeout(resolve, 420));
          KV_VOICE_SESSION.setEmotion(toExpr, 'test');
          const out = [];
          const t0 = performance.now();
          for (let i = 0; i < 6; i++) {
            const target = t0 + i * 64;
            while (performance.now() < target) await new Promise((resolve) => setTimeout(resolve, 4));
            KV_VOICE_SESSION.paintOrb(c, 'idle', { mic: 0.01, out: 0 });
            out.push(c.toDataURL('image/png'));
          }
          return out;
        }, { fromExpr: from, toExpr: to });
        return shots.map((data, i) => {
          const raw = path.join('/tmp', `bubble-morph-${tag}-${i}-raw.png`);
          const frame = path.join('/tmp', `bubble-morph-${tag}-${i}.png`);
          fs.writeFileSync(raw, Buffer.from(data.split(',')[1], 'base64'));
          execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=0x05070c:s=320x435', '-i', raw, '-filter_complex', 'overlay=0:0', '-frames:v', '1', '-update', '1', frame]);
          return frame;
        });
      }
      const morphA = await morphRow('vui_ve', 'tuc_gian', 'a');
      const morphB = await morphRow('tuc_gian', 'cuoi_lon', 'b');
      async function timedRow(tag, frames) {
        const shots = await page.evaluate(async (steps) => {
          const c = document.getElementById('bubble-preview');
          const out = [];
          for (const step of steps) {
            if (step.expr) KV_VOICE_SESSION.setEmotion(step.expr, 'test');
            const t0 = performance.now();
            while (performance.now() - t0 < step.wait) {
              KV_VOICE_SESSION.paintOrb(c, step.phase || 'idle', { mic: step.mic || 0.01, out: step.out || 0 });
              await new Promise((resolve) => setTimeout(resolve, 16));
            }
            KV_VOICE_SESSION.paintOrb(c, step.phase || 'idle', { mic: step.mic || 0.01, out: step.out || 0 });
            out.push(c.toDataURL('image/png'));
          }
          return out;
        }, frames);
        return shots.map((data, i) => {
          const raw = path.join('/tmp', `bubble-morph-${tag}-${i}-raw.png`);
          const frame = path.join('/tmp', `bubble-morph-${tag}-${i}.png`);
          fs.writeFileSync(raw, Buffer.from(data.split(',')[1], 'base64'));
          execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=0x05070c:s=320x435', '-i', raw, '-filter_complex', 'overlay=0:0', '-frames:v', '1', '-update', '1', frame]);
          return frame;
        });
      }
      const morphEars = await timedRow('ears', [
        { expr: 'vui_ve', phase: 'idle', wait: 280, mic: 0.01 },
        { phase: 'listening', wait: 70, mic: 0.08 },
        { phase: 'listening', wait: 90, mic: 0.22 },
        { phase: 'listening', wait: 120, mic: 0.55 },
        { phase: 'listening', wait: 140, mic: 0.18 },
        { phase: 'idle', wait: 220, mic: 0.01 }
      ]);
      const morphBounce = await timedRow('bounce', [
        { expr: 'vui_ve', phase: 'idle', wait: 40 },
        { expr: 'cuoi_lon', phase: 'idle', wait: 50 },
        { phase: 'idle', wait: 70 },
        { phase: 'idle', wait: 80 },
        { expr: 'dong_y', phase: 'idle', wait: 60 },
        { phase: 'speaking', wait: 90, out: 0.7 }
      ]);
      const morphFrames = morphA.concat(morphB, morphEars, morphBounce);
      execFileSync('ffmpeg', ['-y', ...morphFrames.flatMap((f) => ['-i', f]), '-filter_complex', '[0][1][2][3][4][5]hstack=6[r0];[6][7][8][9][10][11]hstack=6[r1];[12][13][14][15][16][17]hstack=6[r2];[18][19][20][21][22][23]hstack=6[r3];[r0][r1][r2][r3]vstack=4', '-frames:v', '1', '-update', '1', path.join(ART, 'orb-bubble-morph.png')]);
      const morphProof = await page.evaluate(async () => {
        const c = document.getElementById('bubble-preview');
        function sample() {
          const ctx = c.getContext('2d');
          const img = ctx.getImageData(0, 0, c.width, c.height).data;
          let r = 0, g = 0, b = 0, n = 0, hash = 0;
          for (let i = 0; i < img.length; i += 32) {
            r += img[i]; g += img[i + 1]; b += img[i + 2]; n++;
            hash = (hash * 33 + img[i] + img[i + 1] * 3 + img[i + 2] * 7) >>> 0;
          }
          return { r: r / n, g: g / n, b: b / n, hash, emotion: c.dataset.emotion, canvases: document.querySelectorAll('#bubble-preview').length };
        }
        KV_VOICE_SESSION.setEmotion('vui_ve', 'test');
        await new Promise((resolve) => setTimeout(resolve, 420));
        KV_VOICE_SESSION.paintOrb(c, 'idle', { mic: 0.01, out: 0 });
        const start = sample();
        KV_VOICE_SESSION.setEmotion('tuc_gian', 'test');
        await new Promise((resolve) => setTimeout(resolve, 160));
        KV_VOICE_SESSION.paintOrb(c, 'idle', { mic: 0.01, out: 0 });
        const mid = sample();
        await new Promise((resolve) => setTimeout(resolve, 220));
        KV_VOICE_SESSION.paintOrb(c, 'idle', { mic: 0.01, out: 0 });
        const end = sample();
        return { start, mid, end, sameCanvas: c.id === 'bubble-preview' };
      });
      expect(morphProof.sameCanvas).toBe(true);
      expect(morphProof.start.emotion).toBe('vui_ve');
      expect(morphProof.mid.emotion).toBe('tuc_gian');
      expect(morphProof.end.emotion).toBe('tuc_gian');
      expect(morphProof.mid.hash).not.toBe(morphProof.start.hash);
      expect(morphProof.mid.hash).not.toBe(morphProof.end.hash);
      expect(morphProof.mid.r).toBeGreaterThan(morphProof.start.r);
      expect(morphProof.end.r).toBeGreaterThan(morphProof.mid.r - 2);
      expect(morphProof.start.b).toBeGreaterThan(morphProof.end.b);
    }
    await page.evaluate(() => {
      const c = document.getElementById('bubble-preview');
      KV_VOICE_SESSION.setEmotion('vui_ve', 'test');
    });
    await page.waitForTimeout(380);
    await page.evaluate(async () => {
      const c = document.getElementById('bubble-preview');
      const t0 = performance.now();
      while (performance.now() - t0 < 420) {
        KV_VOICE_SESSION.paintOrb(c, 'listening', { mic: 0.42, out: 0 });
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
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
    expect(perf.paintMs).toBeLessThan(8);
  });
}
