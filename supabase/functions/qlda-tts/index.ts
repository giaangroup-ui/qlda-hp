// QLDA Hợp Phát – TTS: Gemini TTS trước, translate_tts chỉ là dự phòng cuối.
// Giữ hợp đồng cũ: POST {text, voice, rate} → audio/*. Không deploy từ bản này.
const ALLOWED_ORIGIN = "https://giaangroup-ui.github.io";
const MAX_CHARS = 1200;
const MODEL = "gemini-2.5-flash-preview-tts";

type VoiceKey = "nu" | "nam" | "trecon" | "onggia" | "longtieng" | "kechuyen";
const GEMINI_VOICE: Record<VoiceKey, string> = {
  nu: "Aoede",
  nam: "Charon",
  trecon: "Leda",
  onggia: "Algenib",
  longtieng: "Fenrir",
  kechuyen: "Leda",
};
const STYLE: Record<VoiceKey, string> = {
  nu: "Speak as a cute young Vietnamese woman, warm and natural.",
  nam: "Speak as a deep warm adult Vietnamese male.",
  trecon: "Speak like a ~6-year-old Vietnamese little girl: innocent, chirpy, playful, very cute.",
  onggia: "Speak as a gentle elderly Vietnamese man, slower and kind.",
  longtieng: "Speak as a dramatic Vietnamese male dubbing voice.",
  kechuyen: "Speak as a sweet Vietnamese female storyteller.",
};

function originOf(u: string | null): string | null {
  if (!u) return null;
  try { return new URL(u).origin; } catch { return null; }
}
function isAllowedOrigin(o: string | null): boolean {
  if (!o) return false;
  if (o === ALLOWED_ORIGIN) return true;
  try {
    const url = new URL(o);
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch { return false; }
}
function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, range",
    "Access-Control-Expose-Headers": "content-type, content-length, x-tts-voice, x-tts-cache, x-tts-ms, x-tts-engine",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (origin && isAllowedOrigin(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function json(status: number, body: unknown, origin: string | null, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin), ...extra } });
}

const RL_WINDOW_MS = 60_000;
const RL_MAX = 80;
const rl = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const arr = (rl.get(ip) ?? []).filter((t) => now - t < RL_WINDOW_MS);
  if (arr.length >= RL_MAX) { rl.set(ip, arr); return true; }
  arr.push(now); rl.set(ip, arr);
  if (rl.size > 5000) { for (const [k, v] of rl) { if (!v.length || now - v[v.length - 1] > RL_WINDOW_MS) rl.delete(k); } }
  return false;
}

type CacheVal = { audio: Uint8Array; type: string; engine: string };
const cache = new Map<string, CacheVal>();
const CACHE_MAX = 250;
function cacheGet(k: string) { const v = cache.get(k); if (v) { cache.delete(k); cache.set(k, v); } return v; }
function cachePut(k: string, v: CacheVal) { cache.set(k, v); if (cache.size > CACHE_MAX) { const first = cache.keys().next().value; if (first) cache.delete(first); } }

function cleanText(t: string): string {
  return t.replace(/<[^>]*>/g, " ").replace(/[*_#`~|]+/g, " ").replace(/\s+/g, " ").trim();
}
function parseVoice(v: unknown): VoiceKey | null {
  if (v === undefined || v === null || v === "") return "nu";
  const s = String(v).toLowerCase().trim();
  if (["nu", "nữ", "female", "f", "hoaimy", "vi-vn-hoaimyneural"].includes(s)) return "nu";
  if (["nam", "male", "m", "namminh", "vi-vn-namminhneural"].includes(s)) return "nam";
  if (["trecon", "tre_con", "kid", "child", "be", "bekien"].includes(s)) return "trecon";
  if (["onggia", "ong_gia", "elder", "old", "laokien"].includes(s)) return "onggia";
  if (["longtieng", "long_tieng", "dub", "dubbing", "phim"].includes(s)) return "longtieng";
  if (["kechuyen", "ke_chuyen", "story", "ngotngao"].includes(s)) return "kechuyen";
  return null;
}
function parseRate(r: unknown): "cham" | "vua" | "nhanh" | null {
  if (r === undefined || r === null || r === "") return "vua";
  const s = String(r).toLowerCase().trim();
  if (["cham", "chậm", "slow"].includes(s)) return "cham";
  if (["vua", "vừa", "normal", "medium"].includes(s)) return "vua";
  if (["nhanh", "fast"].includes(s)) return "nhanh";
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  if (n <= 0.9) return "cham";
  if (n >= 1.05) return "nhanh";
  return "vua";
}

function wavFromPcm(pcm: Uint8Array, sampleRate = 24000): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const writeStr = (off: number, s: string) => { for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i); };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

function b64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function geminiTts(text: string, voice: VoiceKey, rate: string): Promise<Uint8Array> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("no key");
  const pace = rate === "cham" ? " Speak slowly." : rate === "nhanh" ? " Speak a bit faster." : "";
  const prompt = STYLE[voice] + pace + " Read exactly this Vietnamese text, no extra words: " + text;
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE[voice] } } },
      },
    }),
  });
  const d = await r.json();
  const part = d?.candidates?.[0]?.content?.parts?.[0];
  const b64 = part?.inlineData?.data || part?.inline_data?.data;
  if (!r.ok || !b64) throw new Error("gemini tts " + r.status);
  return wavFromPcm(b64ToBytes(b64), 24000);
}

function splitGtts(text: string, max = 180): string[] {
  if (text.length <= max) return [text];
  const sents = text.match(/[^.!?…;]+[.!?…;]*\s*/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const raw of sents) {
    let s = raw.trim();
    while (s.length > max) {
      let cut = -1;
      for (const sep of [", ", " – ", " - ", " "]) {
        const idx = s.lastIndexOf(sep, max);
        if (idx > max * 0.35) { cut = idx + (sep === " " ? 0 : 1); break; }
      }
      if (cut <= 0) cut = max;
      if (cur) { out.push(cur); cur = ""; }
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (!s) continue;
    if (!cur) cur = s;
    else if ((cur + " " + s).length <= max) cur = cur + " " + s;
    else { out.push(cur); cur = s; }
  }
  if (cur) out.push(cur);
  return out.length ? out : [text.slice(0, max)];
}

async function gttsSynth(text: string): Promise<Uint8Array> {
  const parts = splitGtts(text, 180);
  const bufs = await Promise.all(
    parts.map(async (p) => {
      const u = "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=" + encodeURIComponent(p);
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 5000);
      try {
        const r = await fetch(u, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
          signal: ac.signal,
        });
        if (!r.ok) throw new Error("gtts HTTP " + r.status);
        return new Uint8Array(await r.arrayBuffer());
      } finally {
        clearTimeout(t);
      }
    }),
  );
  const total = bufs.reduce((n, b) => n + b.length, 0);
  if (total === 0) throw new Error("gtts empty");
  const out = new Uint8Array(total);
  let off = 0;
  for (const b of bufs) { out.set(b, off); off += b.length; }
  return out;
}

Deno.serve(async (req: Request) => {
  const t0 = performance.now();
  const origin = req.headers.get("origin");
  const refererOrigin = originOf(req.headers.get("referer"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "GET" && req.method !== "POST") return json(405, { error: "method_not_allowed" }, origin);
  const effectiveOrigin = isAllowedOrigin(origin) ? origin : isAllowedOrigin(refererOrigin) ? refererOrigin : null;
  if (!effectiveOrigin) return json(403, { error: "forbidden_origin" }, null);

  const ip = req.headers.get("cf-connecting-ip") ?? (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ?? "unknown";
  if (rateLimited(ip)) return json(429, { error: "rate_limited" }, origin);

  let text = "", voiceRaw: unknown = undefined, rateRaw: unknown = undefined;
  const url = new URL(req.url);
  if (req.method === "GET") {
    text = url.searchParams.get("text") ?? "";
    voiceRaw = url.searchParams.get("voice") ?? undefined;
    rateRaw = url.searchParams.get("rate") ?? undefined;
  } else {
    const ct = req.headers.get("content-type") ?? "";
    try {
      if (ct.includes("application/json")) {
        const b = await req.json();
        text = typeof b.text === "string" ? b.text : "";
        voiceRaw = b.voice; rateRaw = b.rate;
      } else {
        const f = await req.formData();
        text = String(f.get("text") ?? "");
        voiceRaw = f.get("voice") ?? undefined; rateRaw = f.get("rate") ?? undefined;
      }
    } catch { return json(400, { error: "bad_body" }, origin); }
    if (!text) text = url.searchParams.get("text") ?? "";
  }
  text = cleanText(text);
  if (!text) return json(400, { error: "missing_text" }, origin);
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);
  const voice = parseVoice(voiceRaw);
  if (!voice) return json(400, { error: "bad_voice", allowed: Object.keys(GEMINI_VOICE) }, origin);
  const rate = parseRate(rateRaw);
  if (!rate) return json(400, { error: "bad_rate" }, origin);

  const key = voice + "|" + rate + "|" + text;
  let hit = cacheGet(key);
  let cacheState = "HIT";
  if (!hit) {
    cacheState = "MISS";
    try {
      const wav = await geminiTts(text, voice, rate);
      hit = { audio: wav, type: "audio/wav", engine: "gemini-tts" };
    } catch (_e) {
      try {
        const mp3 = await gttsSynth(text);
        hit = { audio: mp3, type: "audio/mpeg", engine: "gtts-fallback" };
      } catch (e2) {
        return json(502, { error: "tts_failed", detail: String((e2 as Error).message ?? e2).slice(0, 200) }, origin);
      }
    }
    cachePut(key, hit);
  }
  const ms = Math.round(performance.now() - t0);
  return new Response(hit.audio, {
    status: 200,
    headers: {
      "Content-Type": hit.type,
      "Content-Length": String(hit.audio.length),
      "Cache-Control": "public, max-age=86400",
      "X-TTS-Voice": voice,
      "X-TTS-Cache": cacheState,
      "X-TTS-Ms": String(ms),
      "X-TTS-Engine": hit.engine,
      ...corsHeaders(effectiveOrigin),
    },
  });
});
