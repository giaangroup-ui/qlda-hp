// QLDA Hợp Phát: cấp token Gemini Live dùng 1 lần, ngắn hạn, cho PI trò chuyện giọng nói.
// Khóa GEMINI_API_KEY chỉ nằm trên server. Không deploy từ bản này — chủ dự án tự đẩy sau khi review.
const ALLOWED = 'https://giaangroup-ui.github.io';
const cors = (o: string) => ({
  'Access-Control-Allow-Origin': o === ALLOWED ? ALLOWED : 'null',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
  'Vary': 'Origin',
});
Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || '';
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (origin !== ALLOWED) return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return new Response('method', { status: 405, headers: cors(origin) });
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return new Response(JSON.stringify({ error: 'no key' }), { status: 500, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
  const now = Date.now();
  const body = {
    uses: 1,
    expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
    newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
  };
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1alpha/auth_tokens', {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok || !d.name) return new Response(JSON.stringify({ error: 'token', status: r.status }), { status: 502, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ token: d.name, expireTime: body.expireTime }), { headers: { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  } catch (_e) {
    return new Response(JSON.stringify({ error: 'upstream' }), { status: 502, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
  }
});
