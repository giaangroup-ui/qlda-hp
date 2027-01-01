const { test, expect } = require('@playwright/test');

const MODEL = 'models/gemini-2.5-flash-native-audio-preview-12-2025';
const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';

async function token() {
  const r = await fetch('https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-live-token', {
    method: 'POST',
    headers: { Origin: 'https://giaangroup-ui.github.io', 'Content-Type': 'application/json' },
    body: '{}'
  });
  const d = await r.json();
  if (!d.token) throw new Error('no token');
  return d.token;
}

function liveAsk(tok) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS + '?access_token=' + encodeURIComponent(tok));
    const out = { audioAt: 0, text: '', tools: 0, err: '' };
    let asked = 0;
    const timer = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error('smoke timeout ' + JSON.stringify(out))); }, 20000);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        setup: {
          model: MODEL,
          generationConfig: {
            responseModalities: ['AUDIO'],
            thinkingConfig: { thinkingBudget: 0 },
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } }
          },
          systemInstruction: { parts: [{ text: 'Bạn là PI. Xưng em. Không gọi mình là PI. Trả lời 1 đến 3 câu. Khi hỏi việc trễ, gọi công cụ tinh_hinh_du_an. Dữ liệu mẫu: dự án Hợp Phát tiến độ 62%, 1 việc trễ Nộp hồ sơ của Châu Thi Thi hạn 2026-12-20.' }] },
          outputAudioTranscription: {},
          inputAudioTranscription: {},
          realtimeInputConfig: { automaticActivityDetection: { disabled: false, endOfSpeechSensitivity: 'END_SENSITIVITY_LOW', silenceDurationMs: 1000, prefixPaddingMs: 300 } },
          sessionResumption: {},
          contextWindowCompression: { slidingWindow: {} },
          tools: [{ functionDeclarations: [{ name: 'tinh_hinh_du_an', description: 'Tình hình dự án và việc trễ', parameters: { type: 'OBJECT', properties: { cau_hoi: { type: 'STRING' } } } }] }]
        }
      }));
    });
    ws.addEventListener('message', async (ev) => {
      let raw = ev.data;
      if (raw && typeof raw.text === 'function') raw = await raw.text();
      else if (raw instanceof ArrayBuffer) raw = new TextDecoder().decode(raw);
      let msg = {};
      try { msg = JSON.parse(String(raw)); } catch (e) { return; }
      if (msg.error) { out.err = JSON.stringify(msg.error); }
      if (msg.setupComplete && !asked) {
        asked = Date.now();
        ws.send(JSON.stringify({ realtimeInput: { text: 'Tình hình dự án trễ hạn thế nào?' } }));
      }
      if (msg.toolCall && msg.toolCall.functionCalls) {
        out.tools += msg.toolCall.functionCalls.length;
        const responses = msg.toolCall.functionCalls.map((fc) => ({
          id: fc.id,
          name: fc.name,
          response: { duAn: [{ ten: 'Dự án Hợp Phát', tienDo: 62, tre: 1 }], treHan: [{ viec: 'Nộp hồ sơ Hợp Phát', nguoi: 'Châu Thi Thi', han: '2026-12-20' }], soTre: 1 }
        }));
        ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
      }
      const sc = msg.serverContent || {};
      const parts = (sc.modelTurn && sc.modelTurn.parts) || [];
      for (const part of parts) {
        if (part.thought) continue;
        const data = part.inlineData || part.inline_data;
        if (data && data.data && !out.audioAt) out.audioAt = Date.now();
      }
      if (sc.outputTranscription && sc.outputTranscription.text) out.text += sc.outputTranscription.text;
      if (sc.turnComplete && out.audioAt) {
        clearTimeout(timer);
        out.firstMs = out.audioAt - asked;
        try { ws.close(); } catch (e) {}
        resolve(out);
      }
    });
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('ws error')); });
  });
}

test('real Live smoke first person and concrete data', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'one real Live call');
  const tok = await token();
  const out = await liveAsk(tok);
  expect(out.err).toBe('');
  expect(out.firstMs).toBeGreaterThan(0);
  expect(out.firstMs).toBeLessThan(2500);
  expect(out.text).toMatch(/em|62|trễ|Hợp Phát|Thi Thi|1/i);
  expect(out.text).not.toMatch(/\bPI\b/);
  expect(out.text).not.toMatch(/Để PI|PI tìm|PI cần/);
});
