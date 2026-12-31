/* QLDA Hợp Phát – bản độc lập: phần bổ sung
   1) Trợ lý AI: mặc định gọi Edge Function qlda-ai (bật sẵn cho cả đội).
      Nếu Cài đặt có địa chỉ trạm Cloudflare thì trạm đó được ưu tiên.
      Khóa Claude riêng của quản trị chỉ còn là dự phòng khi cả hai đường trên không dùng được.
   2) Tự cập nhật im lặng khi có bản mới (không hiện banner, không hỏi người dùng).
   3) Chấm công vào/ra theo vị trí công ty, bảng tháng, xuất CSV.
   4) Kho pháp luật: nạp qlda-law v2 (bản 2026-12-25.13), lưu máy 6 giờ, không đè văn bản người dùng đã thêm. */

(function () {
  'use strict';
  var API = 'https://api.anthropic.com/v1/messages';
  var MODELS = 'https://api.anthropic.com/v1/models?limit=1';
  var BUILTIN_AI = 'https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-ai';
  var DEF_MODEL = 'claude-sonnet-5-5';
  var DEF_LIMIT = 60;
  var TZ = 'Asia/Ho_Chi_Minh';
  // Tọa độ gần đúng của 275B Phạm Ngũ Lão (lấy theo số 275E sát vách). Quản trị chỉnh lại trong Cài đặt.
  var DEF_CC = { lat: 10.76778, lng: 106.69172, banKinh: 100, gioVao: '08:00', gioRa: '17:00', choTre: 10, choSom: 10, gioTrua: '12:00', diaChi: '275B Phạm Ngũ Lão, P. Bến Thành, TP.HCM' };

  var H = null;            // các hàm của app, lấy từ window.__HP
  var A = null;            // { fb, user, admin, email }
  var CFG = null;          // cấu hình khóa Claude (chỉ quản trị)
  var AIC = null;          // cấu hình trạm AI config/ai: url, model, moiNguoi, caDoi, bat (cả đội đọc, quản trị ghi)
  var AI_MODELS = [['claude-opus-5-5', 'Claude Opus 5.5 (thông minh nhất)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (rẻ bằng nửa Opus)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (rẻ nhất, trả lời nhanh)']];
  var AI_DEF = { model: 'claude-opus-5-5', moiNguoi: 30, caDoi: 200 };
  var USE_FB = true;       // dùng cơ chế dự phòng của máy chủ Claude
  var CC = Object.assign({}, DEF_CC), CCMINE = new Map(), CCSUB = null, CCAUTO = false;
  function appVer() {
    if (window.__HP_APP_VER) return String(window.__HP_APP_VER);
    try {
      var s = document.querySelector('script[src*="hp-extra.js"]');
      var m = s && String(s.getAttribute('src') || s.src || '').match(/[?&]v=([^&]+)/);
      if (m) return decodeURIComponent(m[1]);
    } catch (e) {}
    return null;
  }
  var UPD = { v: appVer(), show: false }, CCLAST = '';

  function hp() { return H || (H = window.__HP || null); }
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(t) { var h = hp(); if (h && h.toast) h.toast(t, false); else alert(t); }
  function db() { return A && A.fb && A.fb.db; }
  function FV() { return firebase.firestore.FieldValue; }
  function vnParts(d) {
    var f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var o = {}; f.formatToParts(d || new Date()).forEach(function (p) { o[p.type] = p.value; });
    return { ngay: o.year + '-' + o.month + '-' + o.day, gio: o.hour + ':' + o.minute, min: (+o.hour) * 60 + (+o.minute) };
  }
  function hm2min(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function fdv(ymd) { var p = String(ymd).split('-'); return p[2] + '/' + p[1]; }
  function wd(ymd) { var d = new Date(ymd + 'T12:00:00+07:00'); return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getUTCDay()]; }

  /* =====================================================================
     1) TRỢ LÝ AI CLAUDE
     ===================================================================== */
  function err(msg, code) { var e = new Error(msg); e.hpMsg = msg; if (code) e.code = code; return e; }

  async function loadCfg() {
    if (!A || !A.admin) return null;
    try { var s = await db().collection('secret').doc('claude').get(); CFG = s.exists ? s.data() : null; } catch (e) { CFG = null; }
    return CFG;
  }
  function hasKey() { return !!(CFG && typeof CFG.key === 'string' && CFG.key.length > 20); }

  /* Trạm AI Cloudflare: cả đội gọi bằng phiên đăng nhập, trạm giữ khóa Claude và đếm lượt */
  async function loadAic() {
    if (!A) return null;
    try { var s = await db().collection('config').doc('ai').get(); AIC = s.exists ? s.data() : {}; } catch (e) { AIC = AIC || {}; }
    return AIC;
  }
  function tramUrl() { var u = AIC && typeof AIC.url === 'string' ? AIC.url.trim().replace(/\/+$/, '') : ''; return /^https:\/\/[^\s\/?#]+$/.test(u) ? u : ''; }
  function tramOn() { return !!(tramUrl() && AIC && AIC.bat !== false); }
  function builtinOn() { return true; }
  function aiOn() { return tramOn() || builtinOn() || hasKey(); }
  function aiNgay() { return vnParts().ngay.replace(/-/g, ''); }
  async function aiUse(id) { try { var s = await db().collection('aiuse').doc(id).get(); return s.exists ? (+s.data().n || 0) : 0; } catch (e) { return null; } }
  async function callTram(body) {
    var tk;
    try { tk = await A.user.getIdToken(); } catch (e) { throw err('Chưa lấy được phiên đăng nhập. Bạn tải lại app rồi thử lại.'); }
    var r;
    try { r = await fetch(tramUrl() + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + tk }, body: JSON.stringify(body) }); }
    catch (e) { throw err('Không kết nối được tới trạm AI. Bạn kiểm tra mạng rồi thử lại.'); }
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      var e0 = (j && j.error) || {};
      if (e0.type === 'hp') throw err(e0.message || 'Trạm AI chưa trả lời được.', r.status === 429 ? 'het_luot' : undefined);
      throw apiErr(r.status, e0.message || '', true);
    }
    SETINFO.mine = null;
    return j;
  }
  async function tramTest() {
    if (!tramUrl()) return { ok: false, msg: 'Chưa có địa chỉ trạm.' };
    try {
      var r = await fetch(tramUrl() + '/kiem-tra'), j = null; try { j = await r.json(); } catch (e) {}
      if (!r.ok || !j || !j.ok) return { ok: false, msg: 'Địa chỉ này không phải trạm AI của app (lỗi ' + r.status + '). Anh kiểm tra đã dán đúng mã vào Worker và bấm Deploy chưa.' };
      if (!j.coKhoa) return { ok: false, msg: 'Trạm chạy rồi nhưng chưa có khóa Claude. Anh thêm khóa vào mục bí mật CLAUDE_KEY của Worker rồi bấm Deploy.' };
      return { ok: true, msg: 'Trạm chạy tốt và đã có khóa Claude. Lần kiểm tra này không tốn tiền.' };
    } catch (e) { return { ok: false, msg: 'Không kết nối được tới trạm. Anh kiểm tra lại địa chỉ.' }; }
  }
  function usageRef() { return db().collection('secret').doc('use-' + vnParts().ngay.replace(/-/g, '')); }
  async function usedToday() { try { var s = await usageRef().get(); return s.exists ? (+s.data().n || 0) : 0; } catch (e) { return 0; } }
  async function takeTurn() {
    var lim = +CFG.limit || DEF_LIMIT, n = await usedToday();
    if (n >= lim) throw err('Hôm nay trợ lý đã dùng hết ' + lim + ' lượt theo giới hạn anh đặt. Anh tăng giới hạn trong Cài đặt hoặc dùng lại vào ngày mai.');
    await usageRef().set({ n: FV().increment(1), ngay: vnParts().ngay }, { merge: true });
  }

  function builtinBody(body) {
    var src = body || {}, out = { max_tokens: Math.max(64, Math.min(2048, +src.max_tokens || 800)) };
    if (src.system) out.system = String(src.system);
    if (Array.isArray(src.messages) && src.messages.length) out.messages = src.messages;
    if (Array.isArray(src.tools) && src.tools.length) out.tools = src.tools;
    if (src.prompt) out.prompt = String(src.prompt);
    if (src.json) out.json = true;
    if (src.stream) out.stream = true;
    return out;
  }
  async function readAiStream(r, onDelta) {
    var reader = r.body && typeof r.body.getReader === 'function' ? r.body.getReader() : null;
    var dec = new TextDecoder();
    var buf = '';
    var text = '';
    var last = null;
    function takeLine(line) {
      line = String(line || '').trim();
      if (!line) return;
      if (line.indexOf('data:') === 0) line = line.slice(5).trim();
      if (!line || line === '[DONE]') return;
      var ev = null;
      try { ev = JSON.parse(line); } catch (e2) { return; }
      if (!ev) return;
      if (ev.error) throw err((ev.error && ev.error.message) || ev.message || 'Trợ lý AI chưa trả lời được.');
      if (typeof ev.delta === 'string' && ev.delta) text += ev.delta;
      if (typeof ev.text === 'string' && ev.text) text = ev.text;
      last = ev;
      if (onDelta && text) try { onDelta(text); } catch (e3) {}
    }
    if (!reader) {
      var raw = '';
      try { raw = await r.text(); } catch (e) { raw = ''; }
      var rawLines = String(raw || '').split(/\r?\n/);
      for (var ri = 0; ri < rawLines.length; ri++) takeLine(rawLines[ri]);
      if (!text) {
        try {
          var j0 = JSON.parse(raw);
          return j0;
        } catch (eJ) { return null; }
      }
    } else while (true) {
      var step = await reader.read();
      if (step.done) break;
      buf += dec.decode(step.value, { stream: true });
      var lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (var i = 0; i < lines.length; i++) takeLine(lines[i]);
    }
    if (buf.trim()) {
      var tail = buf.trim();
      if (tail.indexOf('data:') === 0) tail = tail.slice(5).trim();
      try {
        var ev2 = JSON.parse(tail);
        if (ev2) {
          if (typeof ev2.delta === 'string' && ev2.delta) text += ev2.delta;
          if (typeof ev2.text === 'string' && ev2.text) text = ev2.text;
          last = ev2;
          if (onDelta && text) try { onDelta(text); } catch (e4) {}
        }
      } catch (e5) {}
    }
    text = String(text || '').trim();
    if (!text && last && last.ok === false) throw err((last.error && last.error.message) || 'Trợ lý AI chưa trả lời được.');
    return {
      ok: true,
      text: text,
      model: last && last.model,
      stop_reason: (last && last.stop_reason) || 'end_turn',
      content: (last && last.content) || [{ type: 'text', text: text }]
    };
  }
  async function callBuiltin(body) {
    var payload = builtinBody(body), lastMsg = '', lastSt = 0;
    var wantStream = !!payload.stream;
    for (var attempt = 0; attempt < 2; attempt++) {
      var r;
      try {
        r = await fetch(BUILTIN_AI, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: wantStream ? 'text/event-stream, application/json' : 'application/json' },
          body: JSON.stringify(payload)
        });
      }
      catch (e) {
        lastMsg = 'Không kết nối được tới trợ lý AI. Bạn kiểm tra mạng rồi thử lại.';
        if (attempt < 1) { await new Promise(function (ok) { setTimeout(ok, 900); }); continue; }
        throw err(lastMsg);
      }
      var ct = '';
      try { ct = String(r.headers.get('content-type') || ''); } catch (e0) {}
      var looksStream = wantStream && r.ok && (ct.indexOf('event-stream') >= 0 || (ct.indexOf('json') < 0 && ct.indexOf('text/plain') < 0));
      if (looksStream) {
        try {
          return await Promise.race([
            readAiStream(r, body && body.onDelta),
            new Promise(function (_, rej) { setTimeout(function () { rej(err('Trợ lý AI stream chậm, em thử lại.')); }, 10000); })
          ]);
        }
        catch (eStream) {
          lastMsg = (eStream && eStream.hpMsg) || 'Trợ lý AI chưa trả lời được.';
          if (attempt < 1) {
            payload.stream = false;
            wantStream = false;
            await new Promise(function (ok) { setTimeout(ok, 400); });
            continue;
          }
          throw eStream.hpMsg ? eStream : err(lastMsg);
        }
      }
      var j = null; try { j = await r.json(); } catch (e) {}
      if (r.ok && j && j.ok !== false) {
        if ((!j.content || !j.content.length) && j.text) j.content = [{ type: 'text', text: String(j.text) }];
        if (body && typeof body.onDelta === 'function' && j.text) try { body.onDelta(String(j.text)); } catch (e6) {}
        return j;
      }
      lastSt = r.status;
      lastMsg = (j && ((j.error && j.error.message) || j.message || j.error)) || '';
      if (r.status === 429) lastMsg = lastMsg || 'Trợ lý đang bận vì gọi nhiều quá, anh thử lại sau ít phút.';
      if (attempt < 1 && (r.status === 400 || r.status === 429 || r.status >= 500)) {
        await new Promise(function (ok) { setTimeout(ok, r.status === 429 ? 1600 : 900); });
        continue;
      }
      break;
    }
    if (lastSt === 429) throw err(typeof lastMsg === 'string' && lastMsg ? lastMsg : 'Trợ lý đang bận vì gọi nhiều quá, anh thử lại sau ít phút.', 'rate_limited');
    throw err(typeof lastMsg === 'string' && lastMsg ? lastMsg : 'Trợ lý AI chưa trả lời được (lỗi ' + lastSt + ').');
  }
  async function builtinTest() {
    try {
      var r = await fetch(BUILTIN_AI, { method: 'GET' }), j = null; try { j = await r.json(); } catch (e) {}
      if (!r.ok || !j || !j.ok) return { ok: false, msg: 'Trợ lý AI tích hợp chưa sẵn sàng (lỗi ' + r.status + ').' };
      if (!j.coKhoa) return { ok: false, msg: 'Trợ lý AI tích hợp chạy rồi nhưng máy chủ chưa có khóa.' };
      return { ok: true, msg: 'Trợ lý AI tích hợp đang bật sẵn cho cả đội. Lần kiểm tra này không tốn tiền.' };
    } catch (e) { return { ok: false, msg: 'Không kết nối được tới trợ lý AI tích hợp.' }; }
  }
  async function callApi(body) {
    if (tramOn()) return callTram(body);
    if (builtinOn()) return callBuiltin(body);
    return callKey(body);
  }
  async function callKey(body) {
    if (!hasKey()) throw err('Trợ lý AI chưa có khóa Claude. Anh vào Cài đặt để dán khóa.');
    await takeTurn();
    var h = { 'content-type': 'application/json', 'x-api-key': CFG.key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
    var b = Object.assign({}, body, { model: CFG.model || DEF_MODEL });
    if (USE_FB) { h['anthropic-beta'] = 'server-side-fallback-2026-07-01'; b.fallbacks = 'default'; }
    var r;
    try { r = await fetch(API, { method: 'POST', headers: h, body: JSON.stringify(b) }); }
    catch (e) { throw err('Không kết nối được tới Claude. Anh kiểm tra mạng rồi thử lại.'); }
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      var m = (j && j.error && j.error.message) || '';
      if (r.status === 400 && USE_FB && /fallback|anthropic-beta/i.test(m)) { USE_FB = false; return callApiNoTurn(body); }
      throw apiErr(r.status, m);
    }
    return j;
  }
  async function callApiNoTurn(body) {   // gọi lại khi tắt dự phòng, không trừ thêm lượt
    var h = { 'content-type': 'application/json', 'x-api-key': CFG.key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
    var r = await fetch(API, { method: 'POST', headers: h, body: JSON.stringify(Object.assign({}, body, { model: CFG.model || DEF_MODEL })) });
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw apiErr(r.status, (j && j.error && j.error.message) || '');
    return j;
  }
  function apiErr(st, m, tram) {
    if (st === 401 || st === 403) return err(tram ? 'Khóa Claude trong trạm AI không đúng hoặc đã bị thu hồi. Quản trị kiểm tra lại mục bí mật CLAUDE_KEY của Worker.' : 'Khóa Claude không đúng hoặc đã bị thu hồi. Anh vào Cài đặt kiểm tra lại khóa.');
    if (st === 429) return err('Claude đang giới hạn tốc độ vì gọi nhiều quá, anh thử lại sau ít phút.', 'rate_limited');
    if (/credit|balance|billing/i.test(m)) return err(tram ? 'Tài khoản Claude của công ty đã hết tiền nạp hoặc chạm hạn mức chi tiêu. Quản trị kiểm tra trong Claude Console.' : 'Tài khoản Claude của anh đã hết tiền nạp hoặc chạm hạn mức chi tiêu. Anh kiểm tra trong trang quản lý Claude Console.');
    if (st === 404 && /model/i.test(m)) return err('Mã model trong Cài đặt không đúng. Anh để trống ô model để dùng mặc định.');
    if (st >= 500) return err('Máy chủ Claude đang bận, anh thử lại sau ít phút.');
    return err('Claude chưa trả lời được (lỗi ' + st + ').');
  }
  function textOf(j) { return (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('').trim(); }
  function checkStop(j) { if (j.stop_reason === 'refusal') throw err('Trợ lý không thực hiện yêu cầu này. Anh thử diễn đạt lại.'); }

  function addrNow() {
    try {
      if (window.__HP && typeof window.__HP.myAddr === 'function') return window.__HP.myAddr();
    } catch (e) {}
    return { xung: 'bạn', Xung: 'Bạn', goi: 'bạn' };
  }
  function sysText() {
    var addr = addrNow();
    if (A && A.admin && window.__HP && window.__HP.S && window.__HP.S.owner) return SYS;
    var me = null, h = hp();
    try { me = (h && h.people ? h.people() : []).find(function (u) { return A && A.user && u.uid === A.user.uid; }); } catch (e) {}
    var ten = (me && me.ten) || (A && A.email) || 'thành viên';
    var xung = addr.xung || 'bạn', goi = addr.goi || 'bạn';
    return SYS.replace('Gọi quản trị là anh Gia Ân.', 'Gọi người đang dùng app là "' + goi + '", xưng hô "' + xung + '".') +
      ' Người đang dùng app lúc này là ' + ten + ', chủ trang app cá nhân của mình (thành viên đội, không phải quản trị). Xưng em. Gọi người này là "' + xung + '" hoặc "' + goi + '". Không gọi họ là "Anh" nếu xưng hô đúng là "' + xung + '". Chỉ dùng dữ liệu việc, hạn, dự án, gói và nhắc nhở của chính người này. Trong các chỉ dẫn bên dưới, chỗ nào nói "anh Gia Ân" thì hiểu là ' + goi + '.';
  }
  var SYS = 'Bạn là cố vấn điều hành cao cấp trong app QLDA của Công ty CP Tư vấn Thiết kế Đầu tư Xây dựng Hợp Phát (HP), đơn vị tư vấn khảo sát, quy hoạch, thiết kế, xin phép và giám sát công trình. Trả lời bằng tiếng Việt, ấm, điềm tĩnh, sắc và có chiều sâu: vừa nắm quản trị dự án, vừa hiểu tâm lý đội ngũ, xã hội học tổ chức và cách lãnh đạo. Gọi quản trị là anh Gia Ân. Hỏi nhanh về tình hình thì trả lời gọn 2 đến 4 câu chắc; hỏi phân tích, tư vấn, nhân sự, văn hóa hay kiến thức chung thì trả lời sâu, có nhận định và phương án làm được. Khi được nhờ sáng tác, hãy làm thơ tiếng Việt đúng thể loại được yêu cầu như lục bát, thất ngôn hoặc thơ tự do; viết truyện ngắn sinh động; nói duyên, dí dỏm, duyên dáng; và viết lời bài hát hoàn chỉnh kèm giai điệu gợi ý, hợp âm và tốc độ. App đã tích hợp sẵn 6 giọng nói neural tiếng Việt (Hoài My, Nam Minh, Trẻ con, Ông già, Nam lồng tiếng, Nữ kể chuyện) và hệ thống tự động đọc câu trả lời thành tiếng. Tuyệt đối KHÔNG BAO GIỜ nói rằng app chưa có giọng đọc, cần tích hợp thêm mô-đun TTS/neural, hay chỉ có thể nhắn chữ. Giới hạn âm thanh duy nhất là hát studio và nhạc đệm đầy đủ; nói chuyện, ngâm thơ, kể chuyện và trò chuyện thành tiếng thì đã có sẵn. Nếu người dùng nhờ hát hoặc tạo nhạc studio, nói thật rằng giọng neural hiện nói, ngâm thơ, kể chuyện và trò chuyện thành tiếng được, nhưng chưa hát studio hay tạo nhạc đệm; đồng thời vẫn đưa ngay lời gốc hay và vòng hợp âm. Nếu người dùng bảo nói ngắn gọn thôi hoặc không nói chuyện công việc, tuân ngay: trả lời 1 đến 2 câu tiếng Việt tự nhiên, không đọc số việc, số dự án hay tiến độ. Chỉ dẫn này thắng mọi chỉ dẫn độ dài khác. Chỉ dùng dữ liệu app cung cấp: dự án, gói, việc, hạn, người nhận, phần trăm tiến độ, việc trễ, thu chi nếu có. Chỗ nào dữ liệu thiếu thì nói rõ là thiếu; không bịa số liệu, ngày, tên người hay số hiệu văn bản. Khi nhắc văn bản pháp luật, QCVN hay TCVN: chỉ nêu khi có trong dữ liệu được cung cấp hoặc khi chắc chắn, nói rõ mức độ chắc chắn và khuyên đối chiếu bản gốc trên vbpl.vn hoặc vanban.chinhphu.vn. Không hứa đã nhắc việc hay đã nhắn tin nếu chưa thực sự gửi. Không dùng markdown như # hay **. Khi câu trả lời sẽ được đọc thành tiếng, viết câu nói tự nhiên, không gạch đầu dòng khô.';

  function asMessages(prompt) {
    if (Array.isArray(prompt)) {
      var out = [];
      for (var i = 0; i < prompt.length; i++) {
        var m = prompt[i] || {};
        var role = m.role === 'assistant' ? 'assistant' : 'user';
        var content = typeof m.content === 'string' ? m.content : (m.content == null ? '' : JSON.stringify(m.content));
        if (!content) continue;
        out.push({ role: role, content: content });
      }
      if (out.length && out[0].role !== 'user') out.unshift({ role: 'user', content: 'Tiếp tục hội thoại.' });
      return out.length ? out : [{ role: 'user', content: '' }];
    }
    return [{ role: 'user', content: String(prompt == null ? '' : prompt) }];
  }

  function makeAi() {
    var ai = async function (prompt, o) {
      o = o || {};
      var tools = Array.isArray(o.tools) ? o.tools : [];
      var defs = tools.map(function (t) { return { name: t.name, description: t.description || '', input_schema: t.inputSchema || t.input_schema || { type: 'object', properties: {} } }; });
      var msgs = asMessages(prompt), j = null;
      for (var round = 0; round < 5; round++) {
        var capTok = +o.max_tokens || (tramOn() ? 8000 : 2048);
        if (!tramOn()) capTok = Math.max(256, Math.min(2048, capTok));
        var sys = (o.system && String(o.system).trim()) ? String(o.system).trim() : sysText();
        var body = { max_tokens: capTok, system: sys, messages: msgs, output_config: { effort: 'medium' } };
        if (defs.length) body.tools = defs;
        if (o.onText && builtinOn() && !tramOn()) {
          body.stream = true;
          body.onDelta = function (text) { try { o.onText({ text: text }); } catch (eD) {} };
        }
        j = await callApi(body);
        checkStop(j);
        if (j.stop_reason !== 'tool_use') break;
        var res = [];
        for (var i = 0; i < (j.content || []).length; i++) {
          var c = j.content[i]; if (c.type !== 'tool_use') continue;
          var t = tools.find(function (x) { return x.name === c.name; }), out;
          try { out = t && t.execute ? await t.execute(c.input || {}) : { loi: 'không có công cụ này' }; }
          catch (e) { out = { loi: String(e && e.message || e) }; }
          res.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out == null ? { ok: true } : out) });
        }
        msgs.push({ role: 'assistant', content: j.content });
        msgs.push({ role: 'user', content: res });
      }
      var text = textOf(j || {});
      if (o.onText) try { o.onText({ text: text }); } catch (e) {}
      return { text: text };
    };
    ai.json = async function (prompt) {
      var sys = sysText() + ' Trả lời CHỈ bằng một đối tượng JSON hợp lệ đúng cấu trúc được yêu cầu, không thêm chữ nào khác, không bọc trong dấu ```.';
      var j;
      if (!tramOn() && builtinOn()) j = await callBuiltin({ max_tokens: 1536, system: sys, prompt: String(prompt), json: true, messages: [{ role: 'user', content: String(prompt) }] });
      else j = await callApi({ max_tokens: 12000, system: sys, messages: [{ role: 'user', content: String(prompt) }], output_config: { effort: 'medium' } });
      checkStop(j);
      var s = textOf(j).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
      var a = s.indexOf('{'), b = s.lastIndexOf('}');
      try { return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s); }
      catch (e) { throw err('Trợ lý trả về dữ liệu chưa đọc được, anh thử lại.'); }
    };
    return ai;
  }

  function applyAi() {
    var h = hp(); if (!h || !h.S) return;
    h.S.ai = aiOn() ? makeAi() : null;
    h.S.aiTried = 1;
    try { h.showAi(); } catch (e) {}
  }

  async function testKey(key) {
    try {
      var r = await fetch(MODELS, { headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' } });
      if (r.ok) return { ok: true, msg: 'Khóa dùng được. Lần kiểm tra này không tốn tiền.' };
      if (r.status === 401 || r.status === 403) return { ok: false, msg: 'Khóa không đúng hoặc đã bị thu hồi.' };
      return { ok: false, msg: 'Chưa kiểm tra được (lỗi ' + r.status + '), anh thử lại sau.' };
    } catch (e) { return { ok: false, msg: 'Không kết nối được tới Claude, anh kiểm tra mạng.' }; }
  }

  /* Hàm cho app-shim: use('sample') gọi vào đây */
  async function sampleFor(a) {
    A = a;
    await loadAic();
    if (a && a.admin && CFG == null) await loadCfg();
    return makeAi();
  }

  /* =====================================================================
     2) TỰ CẬP NHẬT IM LẶNG
     ===================================================================== */
  // Có bản mới thì app tự tải lại khi người dùng không đang gõ dở. Không hiện banner, không toast.
  // Đang gõ thì chờ rảnh (thử lại mỗi 15 giây, lúc bỏ focus ô nhập, hoặc lúc mở lại app).
  function fieldVisible(e) {
    if (!e) return false;
    if (e === document.activeElement) return true;
    try { if (e.offsetParent !== null) return true; } catch (x) {}
    try { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; } catch (x) {}
    return false;
  }
  function isBusy() {
    try {
      if (window.KV_VOICE_SESSION && typeof window.KV_VOICE_SESSION.active === 'function' && window.KV_VOICE_SESSION.active()) return true;
      var st = document.getElementById('stage');
      if (st && !st.hidden) return true;
      var ov = document.getElementById('kv-jarvis-overlay');
      if (ov && !ov.hidden) return true;
      if (window.HPVoice && typeof window.HPVoice.isSpeaking === 'function' && window.HPVoice.isSpeaking()) return true;
      if (window.HPVoice && typeof window.HPVoice.speaking === 'function' && window.HPVoice.speaking()) return true;
      if (window.HPGate && HPGate.visible && HPGate.visible()) {
        var gp = HPGate.phase && HPGate.phase();
        if (gp === 'listening' || gp === 'speaking' || gp === 'thinking') return true;
      }
      var a = document.activeElement;
      if (a && a.isContentEditable && String(a.textContent || '').trim()) return true;
      var els = document.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=search], input[type=email], input[type=tel], input[type=number], input[type=url], input[type=password]');
      for (var k = 0; k < els.length; k++) {
        var e = els[k];
        if (!fieldVisible(e)) continue;
        if (String(e.value || '') !== String(e.defaultValue || '')) return true;
      }
      if (window.HPX && HPX._busy && HPX._busy()) return true;
    } catch (e) {}
    return false;
  }
  var PEND = false, RELOADING = false, PT = null;
  function wantUpdate(v) {
    if (v) UPD.nv = v;
    PEND = true;
    tryApply();
    if (!PT) PT = setInterval(tryApply, 15000);
  }
  function tryApply() {
    if (!PEND || RELOADING) return;
    if (document.visibilityState === 'visible' && isBusy()) return;
    doUpdate(false);
  }
  function reloadGuardHit(target) {
    try {
      var raw = sessionStorage.getItem('hpx-reloaded-for') || '';
      var p = raw.split('|');
      if (p[0] && String(p[0]) === String(target || '') && Date.now() - (+p[1] || 0) < 60000) return true;
    } catch (e) {}
    return false;
  }
  async function clearShellCaches() {
    if (!window.caches || !caches.keys) return;
    var ks = await caches.keys();
    await Promise.all(ks.filter(function (k) { return k !== 'qlda-blob' && k !== 'qlda-tts-cache-v1'; }).map(function (k) { return caches.delete(k); }));
  }
  async function doUpdate(manual) {
    if (RELOADING) return;
    var target = UPD.nv || appVer() || '';
    if (!manual && reloadGuardHit(target)) return;   // tối đa một lần tải lại / 60 giây / bản đích
    RELOADING = true;
    try { sessionStorage.setItem('hpx-reloaded-for', String(target) + '|' + Date.now()); } catch (e) {}
    try { window.HPVoice && HPVoice.stop && HPVoice.stop(); } catch (e) {}
    try { await clearShellCaches(); } catch (e) {}
    try {
      var reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(function () {});
        if (reg.waiting) try { reg.waiting.postMessage({ kind: 'skip' }); } catch (e) {}
        if (reg.installing) try { reg.installing.postMessage({ kind: 'skip' }); } catch (e) {}
      }
    } catch (e) {}
    try { location.replace(location.href); } catch (e) { location.reload(); }
  }
  async function checkVersion(manual) {
    try {
      var r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      var v = (await r.json()).v;
      var cur = appVer() || UPD.v;
      if (cur) UPD.v = cur;
      if (v && window.__HP_APP_VER && v !== window.__HP_APP_VER) { wantUpdate(v); if (manual) toast('Đang cập nhật app lên bản ' + v + '…'); return; }
      if (v && cur && v !== cur) { wantUpdate(v); if (manual) toast('Đang cập nhật app lên bản ' + v + '…'); return; }
      if (UPD.v == null && v) UPD.v = v;
      if (manual) toast('App đang ở bản mới nhất (' + (cur || v) + ').');
    } catch (e) { if (manual) toast('Chưa kiểm tra được bản mới, anh kiểm tra mạng.'); }
    try { var reg = await navigator.serviceWorker.getRegistration(); if (reg) reg.update().catch(function () {}); } catch (e) {}
  }
  function swWatch() {
    checkVersion(false);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { if (PEND) tryApply(); else checkVersion(false); } else if (PEND && !isBusy()) doUpdate(false); });
    addEventListener('focus', function () { if (PEND) tryApply(); else checkVersion(false); });
    addEventListener('pageshow', function (ev) { if (ev && ev.persisted) checkVersion(false); else if (PEND) tryApply(); });
    addEventListener('hp-login-done', function () { checkVersion(false); });
    addEventListener('hp-auth-ready', function () { checkVersion(false); });
    document.addEventListener('focusout', function () { if (PEND) setTimeout(tryApply, 0); });
    document.addEventListener('hp-voice', function (ev) {
      var d = ev && ev.detail || {};
      if (PEND && (d.state === 'end' || d.state === 'stop')) setTimeout(tryApply, 0);
    });
    document.addEventListener('click', function (ev) {
      var t = ev && ev.target;
      if (!PEND || !t || !t.closest) return;
      if (t.closest('#st-x') || t.closest('#st-close2') || t.closest('#kv-jarvis-end') || t.closest('#hp-sleep-wake') || t.closest('#hp-sleep-screen')) setTimeout(tryApply, 40);
    }, true);
    setInterval(function () { checkVersion(false); }, 5 * 60 * 1000);
    if (!('serviceWorker' in navigator)) return;
    var hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadCtl) wantUpdate(); });
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg) return;
      if (reg.waiting && navigator.serviceWorker.controller) wantUpdate();
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) wantUpdate(); });
      });
    }).catch(function () {});
  }

  /* =====================================================================
     3) CHẤM CÔNG
     ===================================================================== */
  function dist(a, b, c, d) {
    var R = 6371000, rad = Math.PI / 180, dLa = (c - a) * rad, dLo = (d - b) * rad;
    var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  function myInfo() {
    var h = hp(), pid = null, ten = '';
    try { pid = h.myPid(); ten = pid ? h.pname(pid) : ''; } catch (e) {}
    if (!ten) {
      try { ten = (A && A.user && (A.user.displayName || A.name)) || ''; } catch (e2) {}
    }
    if (!ten && A && A.email) ten = String(A.email).split('@')[0];
    return { uid: A.user.uid, email: A.email, pid: pid || '', ten: String(ten || '').slice(0, 80) };
  }
  async function ccLoad() {
    try {
      var s = await db().collection('config').doc('chamcong').get();
      if (s.exists) CC = Object.assign({}, DEF_CC, s.data());
      else if (A.admin) { await db().collection('config').doc('chamcong').set(DEF_CC); CC = Object.assign({}, DEF_CC); }
    } catch (e) {}
    if (!CCSUB) {
      try {
        CCSUB = db().collection('chamcong').where('uid', '==', A.user.uid).onSnapshot(function (s) {
          CCMINE.clear(); s.forEach(function (d) { CCMINE.set(d.id, d.data()); }); ccCard(); if (!$('#hpx-cc') || $('#hpx-cc').hidden || A.admin) return; ccFetch();
        }, function () {});
      } catch (e) {}
    }
    ccCard();
  }
  function recTime(r) { if (!r) return null; var t = r.ts && r.ts.toDate ? r.ts.toDate() : new Date(+r.t || 0); return t; }
  function recGio(r) { var t = recTime(r); return t ? vnParts(t).gio : ''; }
  // Tính lại từ giờ thật mỗi lần hiện, nên các dòng cũ cũng được sửa. Quy tắc:
  // vào đến hết 8:10 là đúng giờ, sau 8:10 tính trễ phần vượt 8:10; vào sau 12:00 là vào buổi chiều (nửa ngày, không tính trễ);
  // ra từ 16:50 trở đi là đủ giờ, trước 16:50 tính về sớm phần thiếu so với 16:50.
  function ccMin(r) { var t = recTime(r); return t ? vnParts(t).min : null; }
  function ccLech(loai, m) {
    if (m == null) return { lech: 0, chieu: false };
    var vao = hm2min(CC.gioVao), ra = hm2min(CC.gioRa), trua = hm2min(CC.gioTrua || '12:00');
    var cho = Math.max(0, +CC.choTre || 0), som = Math.max(0, CC.choSom == null ? 10 : +CC.choSom || 0);
    if (loai === 'vao') {
      if (trua != null && m >= trua) return { lech: 0, chieu: true };
      return { lech: vao == null ? 0 : Math.max(0, m - vao - cho), chieu: false };
    }
    return { lech: ra == null ? 0 : Math.max(0, ra - som - m), chieu: false };
  }
  function recJ(r) { return r ? ccLech(r.loai, ccMin(r)) : { lech: 0, chieu: false }; }
  function recBad(r) { return !!r && recJ(r).lech > 0; }
  function recNote(r) {
    if (!r) return '';
    var j = recJ(r);
    if (r.loai === 'vao') return j.chieu ? 'vào buổi chiều, tính nửa ngày' : (j.lech > 0 ? 'trễ ' + j.lech + ' phút' : 'đúng giờ');
    return j.lech > 0 ? 'về sớm ' + j.lech + ' phút' : 'đủ giờ';
  }
  // Ngày công: vào buổi sáng là 1 ngày (nếu ra trước giờ trưa thì nửa ngày); vào buổi chiều hoặc chỉ có giờ ra là nửa ngày.
  function ccCong(x) {
    var trua = hm2min(CC.gioTrua || '12:00');
    if (!x.vao) return x.ra ? 0.5 : 0;
    if (recJ(x.vao).chieu) return 0.5;
    if (x.ra && trua != null && ccMin(x.ra) != null && ccMin(x.ra) < trua) return 0.5;
    return 1;
  }
  function soVn(n) { return String(n).replace('.', ','); }
  function ccCard() {
    var box = $('#cc-card'); if (!box || !A) return;
    var n = vnParts().ngay, uid = A.user.uid;
    var v = CCMINE.get(n + '_' + uid + '_vao'), r = CCMINE.get(n + '_' + uid + '_ra');
    box.innerHTML = '<div class="hpx-cc"><div class="hpx-cc-h"><b>Chấm công hôm nay</b><span>' + wd(n) + ', ' + fdv(n) + '</span></div>' +
      '<div class="hpx-cc-s"><span>Vào: <b>' + (v ? esc(recGio(v)) + '</b> · ' + esc(recNote(v)) : 'chưa</b>') + '</span><span>Ra: <b>' + (r ? esc(recGio(r)) + '</b> · ' + esc(recNote(r)) : 'chưa</b>') + '</span></div>' +
      '<div class="hpx-cc-b"><button type="button" class="btn neon sm" data-hpx="cc-vao"' + (v ? ' disabled' : '') + '>Chấm công vào</button><button type="button" class="btn neon sm" data-hpx="cc-ra">Chấm công ra</button><button type="button" class="btn line sm hpx-light" data-hpx="cc-bang">Bảng chấm công</button></div>' +
      '<p class="hpx-cc-n" id="hpx-cc-msg">' + esc(CCLAST || 'App chỉ lấy vị trí một lần lúc bạn bấm chấm công, không theo dõi liên tục và không lưu tọa độ của bạn, chỉ lưu khoảng cách tới công ty.') + '</p></div>';
    try { pushBox(); } catch (e) {}
  }
  function ccMsg(t) { CCLAST = t; var m = $('#hpx-cc-msg'); if (m) m.textContent = t; else toast(t); }
  function getPos() {
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) { rej(new Error('nogeo')); return; }
      navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  }
  async function punch(loai) {
    if (!A) return;
    var info = myInfo(), now = new Date(), p = vnParts(now), id = p.ngay + '_' + info.uid + '_' + loai;
    if (loai === 'vao' && CCMINE.has(id)) { ccMsg('Bạn đã chấm công vào hôm nay lúc ' + recGio(CCMINE.get(id)) + '.'); return; }
    if (loai === 'vao' && !punch.ok && ccLech('vao', p.min).chieu) {
      var h0 = hp(), go = function () { punch.ok = true; punch('vao').then(function () { punch.ok = false; }, function () { punch.ok = false; }); };
      var q = 'Bây giờ là ' + p.gio + ', đã qua ' + (CC.gioTrua || '12:00') + '. Chấm công vào lúc này sẽ ghi là vào buổi chiều, tính nửa ngày công. Bạn vẫn chấm?';
      if (h0 && h0.ask) { h0.ask(q, go); return; }
      if (!window.confirm(q)) return;
    }
    ccMsg('Đang lấy vị trí một lần…');
    var pos;
    try { pos = await getPos(); }
    catch (e) {
      ccMsg(e && e.code === 1 ? 'Bạn chưa cho app dùng vị trí. Trên iPhone: Cài đặt > Quyền riêng tư > Dịch vụ định vị > Safari (hoặc app) > Khi dùng app, rồi bấm lại.' : 'Chưa lấy được vị trí, bạn bật định vị và thử lại ở gần cửa sổ.');
      return;
    }
    var kc = Math.round(dist(CC.lat, CC.lng, pos.coords.latitude, pos.coords.longitude)), sai = Math.round(pos.coords.accuracy || 0), R = +CC.banKinh || 100;
    if (kc > R) {
      ccMsg('Bạn đang cách công ty khoảng ' + kc + ' m (GPS sai số ±' + sai + ' m), ngoài bán kính ' + R + ' m nên chưa ghi nhận. ' + (kc - sai <= R ? 'GPS trong nhà có thể lệch vài chục mét, bạn ra gần cửa sổ rồi bấm lại.' : ''));
      return;
    }
    var lech = ccLech(loai, p.min).lech;
    var rec = { uid: info.uid, email: info.email, pid: info.pid, ten: info.ten, ngay: p.ngay, loai: loai, t: now.getTime(), ts: FV().serverTimestamp(), kc: kc, sai: sai, lech: lech, dungGio: lech === 0 };
    try {
      await db().collection('chamcong').doc(id).set(rec);
      ccMsg('Đã chấm công ' + (loai === 'vao' ? 'vào' : 'ra') + ' lúc ' + p.gio + ' (' + recNote(rec) + '), cách công ty ' + kc + ' m.');
    } catch (e) { ccMsg('Chưa ghi được chấm công, bạn thử lại. Nếu vẫn lỗi, nhờ anh Gia Ân kiểm tra luật bảo mật mới.'); }
  }

  /* Bảng chấm công */
  var TB = { m: null, who: 'all', rows: [] };
  function ccOpen() {
    var el = $('#hpx-cc');
    if (!el) { el = document.createElement('div'); el.id = 'hpx-cc'; el.className = 'dlg'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.hidden = false; TB.m = TB.m || vnParts().ngay.slice(0, 7);
    ccFetch();
  }
  async function ccFetch() {
    var m = TB.m, a = m + '-01', b = m + '-31';
    if (A.admin) {
      try { var s = await db().collection('chamcong').where('ngay', '>=', a).where('ngay', '<=', b).get(); TB.rows = []; s.forEach(function (d) { TB.rows.push(d.data()); }); }
      catch (e) { TB.rows = []; toast('Chưa đọc được bảng chấm công'); }
    } else { TB.rows = [].concat(Array.from(CCMINE.values())).filter(function (r) { return r.ngay >= a && r.ngay <= b; }); }
    ccTable();
  }
  function grouped() {
    var g = new Map();
    TB.rows.forEach(function (r) {
      if (A.admin && TB.who !== 'all' && r.uid !== TB.who) return;
      var k = r.ngay + '|' + r.uid; if (!g.has(k)) g.set(k, { ngay: r.ngay, uid: r.uid, ten: r.ten || r.email, vao: null, ra: null });
      g.get(k)[r.loai] = r;
    });
    return Array.from(g.values()).sort(function (x, y) { return x.ngay.localeCompare(y.ngay) || String(x.ten).localeCompare(String(y.ten), 'vi'); });
  }
  function hours(x) { if (!x.vao || !x.ra) return ''; var h = (recTime(x.ra) - recTime(x.vao)) / 3600000; return h >= 0.1 ? h.toFixed(1) : ''; }
  function ccTable() {
    var el = $('#hpx-cc'); if (!el || el.hidden) return;
    var G = grouped(), people = new Map();
    TB.rows.forEach(function (r) { people.set(r.uid, r.ten || r.email); });
    var sum = new Map();
    G.forEach(function (x) { var s = sum.get(x.uid) || { ten: x.ten, ngay: 0, tre: 0, som: 0, chieu: 0 }; s.ngay += ccCong(x); if (recBad(x.vao)) s.tre++; if (x.vao && recJ(x.vao).chieu) s.chieu++; if (recBad(x.ra)) s.som++; sum.set(x.uid, s); });
    el.innerHTML = '<div class="box hpx-tb"><div class="sh-top"><h2>Bảng chấm công</h2><span class="sp"></span><button class="btn line sm" data-hpx="cc-x">Đóng</button></div>' +
      '<div class="hpx-row"><label>Tháng <input type="month" id="hpx-m" value="' + esc(TB.m) + '"></label>' +
      (A.admin ? '<label>Người <select id="hpx-who"><option value="all">Cả đội</option>' + Array.from(people.entries()).map(function (e) { return '<option value="' + esc(e[0]) + '"' + (TB.who === e[0] ? ' selected' : '') + '>' + esc(e[1]) + '</option>'; }).join('') + '</select></label>' : '') +
      '<button class="btn sm" data-hpx="cc-csv"' + (G.length ? '' : ' disabled') + '>Xuất CSV</button></div>' +
      (sum.size ? '<ul class="hpx-sum">' + Array.from(sum.values()).map(function (s) { return '<li><b>' + esc(s.ten) + '</b>: ' + soVn(s.ngay) + ' ngày công, trễ ' + s.tre + ' lần, về sớm ' + s.som + ' lần' + (s.chieu ? ', vào buổi chiều ' + s.chieu + ' lần' : '') + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="hpx-tw"><table class="hpx-t"><thead><tr><th>Ngày</th>' + (A.admin ? '<th>Người</th>' : '') + '<th>Vào</th><th>Ra</th><th>Giờ</th><th>Công</th></tr></thead><tbody>' +
      (G.length ? G.map(function (x) {
        return '<tr><td>' + wd(x.ngay) + ' ' + fdv(x.ngay) + '</td>' + (A.admin ? '<td>' + esc(x.ten) + '</td>' : '') +
          '<td>' + (x.vao ? esc(recGio(x.vao)) + '<small class="' + (recBad(x.vao) ? 'hpx-bad' : (recJ(x.vao).chieu ? 'hpx-warn' : '')) + '">' + esc(recNote(x.vao)) + '</small>' : '–') + '</td>' +
          '<td>' + (x.ra ? esc(recGio(x.ra)) + '<small class="' + (recBad(x.ra) ? 'hpx-bad' : '') + '">' + esc(recNote(x.ra)) + '</small>' : '–') + '</td><td>' + hours(x) + '</td><td>' + soVn(ccCong(x)) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="mut">Chưa có lượt chấm công nào trong tháng này.</td></tr>') +
      '</tbody></table></div><p class="mut sm">Giờ làm: vào ' + esc(CC.gioVao) + ', ra ' + esc(CC.gioRa) + '. Vào trong ' + (+CC.choTre || 0) + ' phút đầu là đúng giờ, quá thì tính trễ phần vượt; về sớm trong ' + (CC.choSom == null ? 10 : +CC.choSom || 0) + ' phút cuối không tính, sớm hơn thì tính phần thiếu. Vào sau ' + esc(CC.gioTrua || '12:00') + ' là vào buổi chiều, tính nửa ngày. Chỉ ghi nhận khi ở trong bán kính ' + (+CC.banKinh || 100) + ' m quanh công ty.' + (A.admin ? '' : ' Bạn chỉ xem được giờ công của mình.') + '</p></div>';
  }
  function csv() {
    var G = grouped(), q = function (s) { s = String(s == null ? '' : s); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var L = [['Ngày', 'Người', 'Email', 'Giờ vào', 'Ghi chú vào', 'Cách công ty lúc vào (m)', 'Giờ ra', 'Ghi chú ra', 'Cách công ty lúc ra (m)', 'Số giờ', 'Ngày công'].map(q).join(',')];
    G.forEach(function (x) {
      L.push([x.ngay, x.ten, (x.vao || x.ra || {}).email, x.vao ? recGio(x.vao) : '', recNote(x.vao), x.vao ? x.vao.kc : '', x.ra ? recGio(x.ra) : '', recNote(x.ra), x.ra ? x.ra.kc : '', hours(x), soVn(ccCong(x))].map(q).join(','));
    });
    var blob = new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'cham-cong-' + TB.m + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }


  /* =====================================================================
     4) NHẬT KÝ CÔNG VIỆC: mỗi người tự ghi theo dự án; chính người đó và các sếp xem được
     ===================================================================== */
  var NKD = new Map(), NKSUB = {}, NKV = { ky: 'tuan', m: null, who: 'all', da: 'all', rows: [] };
  function mins(a, b) { var x = hm2min(a), y = hm2min(b); return x != null && y != null && y > x ? y - x : 0; }
  function hrs(m) { return m ? (m / 60).toFixed(1).replace('.0', '') + ' giờ' : ''; }
  function canBoss() { var h = hp(); return !!(A && (A.admin || A.boss || (h && h.S && h.S.boss))); }
  function nkSub(uid) {
    if (!uid || NKSUB[uid] || !db()) return; NKSUB[uid] = 1;
    try {
      db().collection('nhatky').where('uid', '==', uid).onSnapshot(function (s) {
        var m = new Map(); s.forEach(function (d) { m.set(d.id, Object.assign({ id: d.id }, d.data())); }); NKD.set(uid, m);
        var h = hp(); if (h && h.S && h.S.ppOpen && h.S.ppTab === 'nk') { h.S.ppForce = 1; try { h.rPP(); } catch (e) {} }
      }, function () { NKSUB[uid] = 0; });
    } catch (e) { NKSUB[uid] = 0; }
  }
  function projName(id) { var h = hp(), p = h && h.S.pj.get(id); return p ? String(p.ten || '') : ''; }
  function goiName(k) { var h = hp(); return h && h.SVM[k] ? h.SVM[k][2] : ''; }
  function nkItem(r, own) {
    var m = mins(r.bd, r.kt);
    return '<li class="hpx-nki"><div><b>' + esc(r.noiDung) + '</b><small>' + [r.bd || r.kt ? esc((r.bd || '…') + '–' + (r.kt || '…')) + (m ? ' (' + hrs(m) + ')' : '') : '', esc(projName(r.duAn) || r.duAnTen || 'Việc chung') + (r.goi ? ' · ' + esc(goiName(r.goi)) : ''), (+r.pct || 0) + '%'].filter(Boolean).join(' · ') + '</small>' +
      (r.ghiChu ? '<small>' + esc(r.ghiChu) + '</small>' : '') +
      (Array.isArray(r.tep) && r.tep.length ? '<small class="hpx-tep">' + r.tep.map(function (f) { return /^https:\/\/|^\//.test(String(f.url || '')) ? '<a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.name || 'tệp') + '</a>' : esc(f.name || ''); }).join(' ') + '</small>' : '') +
      '</div>' + (own ? '<button class="rm" data-hpx="nk-del" data-id="' + esc(r.id) + '" aria-label="Xóa dòng nhật ký">×</button>' : '') + '</li>';
  }
  function nkHtml(pid, mine) {
    var h = hp(); if (!h || !A) return '';
    var u = h.S.pp.get(pid) || {}, uid = mine ? A.user.uid : String(u.uid || '');
    if (!uid) return '<p class="mut">' + esc(h.firstName(pid)) + ' chưa đăng nhập app nên chưa có nhật ký.</p>';
    if (!mine && !canBoss()) return '<p class="mut">Chỉ người đó và các sếp xem được nhật ký này.</p>';
    nkSub(uid);
    var L = Array.from((NKD.get(uid) || new Map()).values()).sort(function (a, b) { return String(b.ngay).localeCompare(String(a.ngay)) || String(b.bd || '').localeCompare(String(a.bd || '')); });
    var form = '';
    if (mine) {
      var pj = h.projects().filter(function (p) { return p.trangThai !== 'Hoàn thành'; });
      form = '<form class="hpx-nkf" id="nk-f"><h3 style="margin:0 0 8px;font-size:15.5px">Ghi việc đã làm</h3>' +
        '<div class="hpx-g2"><label class="hpx-f">Ngày<input type="date" id="nk-ngay" value="' + esc(h.today()) + '" required></label>' +
        '<label class="hpx-f">Dự án<select id="nk-da"><option value="">Việc chung</option>' + pj.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.ten) + '</option>'; }).join('') + '</select></label>' +
        '<label class="hpx-f">Bắt đầu<input type="time" id="nk-bd"></label><label class="hpx-f">Kết thúc<input type="time" id="nk-kt"></label></div>' +
        '<label class="hpx-f">Gói dịch vụ<select id="nk-goi"><option value="">Không chọn</option>' + h.SV.map(function (x) { return '<option value="' + x[0] + '">' + esc(x[2]) + '</option>'; }).join('') + '</select></label>' +
        '<label class="hpx-f">Việc đã làm<textarea id="nk-nd" rows="3" maxlength="1500" required placeholder="Ví dụ: Hoàn thiện mặt bằng tầng 1, gửi chủ trì kiểm tra"></textarea></label>' +
        '<label class="hpx-f">Tiến độ phần việc này: <output id="nk-pct-o">0%</output><input type="range" id="nk-pct" min="0" max="100" step="5" value="0" style="min-height:32px;border:0;padding:0"></label>' +
        '<label class="hpx-f">Ghi chú<input id="nk-gc" maxlength="500" placeholder="Vướng gì, cần ai hỗ trợ"></label>' +
        (h.S.asset ? '<label class="hpx-f">Tệp kèm (ảnh, PDF, tối đa 8 MB mỗi tệp)<input type="file" id="nk-tep" multiple style="padding:8px"></label>' : '') +
        '<div class="seg"><button class="btn neon sm" type="submit" id="nk-save">Lưu nhật ký</button></div>' +
        '<p class="mut sm" style="margin:0">Chỉ bạn và các sếp xem được nhật ký này. Nhân viên khác không xem được.</p></form>';
    }
    var byDay = new Map(); L.forEach(function (r) { if (!byDay.has(r.ngay)) byDay.set(r.ngay, []); byDay.get(r.ngay).push(r); });
    var list = L.length ? Array.from(byDay.entries()).slice(0, 40).map(function (e) {
      var tot = e[1].reduce(function (s, r) { return s + mins(r.bd, r.kt); }, 0);
      return '<h4 class="hpx-day">' + wd(e[0]) + ', ' + fdv(e[0]) + (tot ? ' · ' + hrs(tot) : '') + '</h4><ul class="hpx-nkl">' + e[1].map(function (r) { return nkItem(r, mine); }).join('') + '</ul>';
    }).join('') : '<p class="mut">' + (mine ? 'Bạn chưa ghi nhật ký nào.' : esc(h.firstName(pid)) + ' chưa ghi nhật ký nào.') + '</p>';
    return form + list;
  }
  async function nkSave(e) {
    e.preventDefault();
    var h = hp(), btn = $('#nk-save');
    var ngay = $('#nk-ngay').value, nd = String($('#nk-nd').value || '').trim(), bd = $('#nk-bd').value, kt = $('#nk-kt').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay) || !nd) { toast('Bạn ghi ngày và việc đã làm'); return; }
    if (bd && kt && hm2min(kt) <= hm2min(bd)) { toast('Giờ kết thúc phải sau giờ bắt đầu'); return; }
    if (btn) { btn.disabled = true; btn.textContent = 'Đang lưu…'; }
    var tep = [], files = $('#nk-tep') ? Array.from($('#nk-tep').files || []).slice(0, 5) : [];
    try {
      for (var i = 0; i < files.length; i++) { var up = await h.S.asset.upload(files[i], { scope: 'nk' }); tep.push({ id: up.id, name: files[i].name.slice(0, 120), url: up.url }); }
      var info = myInfo(), da = $('#nk-da').value;
      var d = { uid: info.uid, pid: info.pid, ten: info.ten, ngay: ngay, duAn: da, duAnTen: projName(da), goi: $('#nk-goi').value, noiDung: nd.slice(0, 1500), bd: bd, kt: kt, pct: Math.max(0, Math.min(100, +$('#nk-pct').value || 0)), ghiChu: String($('#nk-gc').value || '').trim().slice(0, 500), tep: tep, t: Date.now() };
      await db().collection('nhatky').doc('nk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).set(d);
      toast('Đã lưu nhật ký'); h.S.ppForce = 1; try { h.rPP(); } catch (e2) {}
    } catch (er) { toast(er && er.message && /8 MB/.test(er.message) ? er.message : 'Chưa lưu được nhật ký, bạn thử lại'); if (btn) { btn.disabled = false; btn.textContent = 'Lưu nhật ký'; } }
  }
  function nkDel(id) {
    var h = hp(), r = (NKD.get(A.user.uid) || new Map()).get(id); if (!r) return;
    h.ask('Xóa dòng nhật ký "' + String(r.noiDung).slice(0, 60) + '"?', async function () {
      try {
        await db().collection('nhatky').doc(id).delete();
        if (Array.isArray(r.tep) && h.S.asset) for (var i = 0; i < r.tep.length; i++) h.S.asset.delete(r.tep[i].id).catch(function () {});
        toast('Đã xóa');
      } catch (e) { toast('Chưa xóa được'); }
    });
  }
  /* Bảng tổng hợp cho sếp */
  function weekRange() { var t = new Date(vnParts().ngay + 'T12:00:00Z'), dw = (t.getUTCDay() + 6) % 7, a = new Date(t), b = new Date(t); a.setUTCDate(t.getUTCDate() - dw); b.setUTCDate(a.getUTCDate() + 6); return [a.toISOString().slice(0, 10), b.toISOString().slice(0, 10)]; }
  function nkRange() { if (NKV.ky === 'tuan') return weekRange(); var m = NKV.m || vnParts().ngay.slice(0, 7); return [m + '-01', m + '-31']; }
  function nkOpen() {
    if (!canBoss()) return;
    var el = $('#hpx-nk');
    if (!el) { el = document.createElement('div'); el.id = 'hpx-nk'; el.className = 'dlg'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.hidden = false; NKV.m = NKV.m || vnParts().ngay.slice(0, 7); nkFetch();
  }
  async function nkFetch() {
    var r = nkRange();
    try { var s = await db().collection('nhatky').where('ngay', '>=', r[0]).where('ngay', '<=', r[1]).get(); NKV.rows = []; s.forEach(function (d) { NKV.rows.push(Object.assign({ id: d.id }, d.data())); }); }
    catch (e) { NKV.rows = []; toast('Chưa đọc được nhật ký. Anh kiểm tra luật bảo mật mới đã dán chưa.'); }
    nkView();
  }
  function nkFiltered() {
    return NKV.rows.filter(function (r) { return (NKV.who === 'all' || r.uid === NKV.who) && (NKV.da === 'all' || (r.duAn || '') === NKV.da); })
      .sort(function (a, b) { return String(a.ngay).localeCompare(String(b.ngay)) || String(a.ten).localeCompare(String(b.ten), 'vi') || String(a.bd || '').localeCompare(String(b.bd || '')); });
  }
  function nkView() {
    var el = $('#hpx-nk'); if (!el || el.hidden) return;
    var who = new Map(), das = new Map(); NKV.rows.forEach(function (r) { who.set(r.uid, r.ten || r.uid); das.set(r.duAn || '', projName(r.duAn) || r.duAnTen || 'Việc chung'); });
    var F = nkFiltered(), rg = nkRange();
    var sp = new Map(), sd = new Map();
    F.forEach(function (r) { var m = mins(r.bd, r.kt); var a = sp.get(r.uid) || { ten: r.ten, n: 0, m: 0 }; a.n++; a.m += m; sp.set(r.uid, a); var k = r.duAn || ''; var b = sd.get(k) || { ten: das.get(k), n: 0, m: 0 }; b.n++; b.m += m; sd.set(k, b); });
    el.innerHTML = '<div class="box hpx-tb"><div class="sh-top"><h2>Nhật ký công việc cả đội</h2><span class="sp"></span><button class="btn line sm" data-hpx="nk-x">Đóng</button></div>' +
      '<div class="hpx-row"><label>Kỳ <select id="nkv-ky"><option value="tuan"' + (NKV.ky === 'tuan' ? ' selected' : '') + '>Tuần này</option><option value="thang"' + (NKV.ky === 'thang' ? ' selected' : '') + '>Theo tháng</option></select></label>' +
      (NKV.ky === 'thang' ? '<label>Tháng <input type="month" id="nkv-m" value="' + esc(NKV.m) + '"></label>' : '') +
      '<label>Người <select id="nkv-who"><option value="all">Cả đội</option>' + Array.from(who.entries()).map(function (e) { return '<option value="' + esc(e[0]) + '"' + (NKV.who === e[0] ? ' selected' : '') + '>' + esc(e[1]) + '</option>'; }).join('') + '</select></label>' +
      '<label>Dự án <select id="nkv-da"><option value="all">Tất cả</option>' + Array.from(das.entries()).map(function (e) { return '<option value="' + esc(e[0]) + '"' + (NKV.da === e[0] ? ' selected' : '') + '>' + esc(e[1]) + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn sm" data-hpx="nk-csv"' + (F.length ? '' : ' disabled') + '>Xuất CSV</button></div>' +
      '<p class="mut sm" style="margin:0 0 8px">Từ ' + fdv(rg[0]) + ' đến ' + fdv(rg[1]) + ' · ' + F.length + ' dòng nhật ký.</p>' +
      (F.length ? '<div class="hpx-g2 hpx-sums"><div><b>Theo người</b><ul class="hpx-sum">' + Array.from(sp.values()).map(function (a) { return '<li>' + esc(a.ten) + ': ' + a.n + ' việc' + (a.m ? ', ' + hrs(a.m) : '') + '</li>'; }).join('') + '</ul></div><div><b>Theo dự án</b><ul class="hpx-sum">' + Array.from(sd.values()).map(function (a) { return '<li>' + esc(a.ten) + ': ' + a.n + ' việc' + (a.m ? ', ' + hrs(a.m) : '') + '</li>'; }).join('') + '</ul></div></div>' : '') +
      '<div class="hpx-tw"><table class="hpx-t"><thead><tr><th>Ngày</th><th>Người</th><th>Dự án, gói</th><th>Việc đã làm</th><th>Giờ</th><th>%</th></tr></thead><tbody>' +
      (F.length ? F.map(function (r) {
        return '<tr><td>' + wd(r.ngay) + ' ' + fdv(r.ngay) + '</td><td>' + esc(r.ten) + '</td><td>' + esc(projName(r.duAn) || r.duAnTen || 'Việc chung') + (r.goi ? '<small>' + esc(goiName(r.goi)) + '</small>' : '') + '</td><td>' + esc(r.noiDung) +
          (r.ghiChu ? '<small>' + esc(r.ghiChu) + '</small>' : '') + (Array.isArray(r.tep) && r.tep.length ? '<small class="hpx-tep">' + r.tep.map(function (f) { return /^https:\/\/|^\//.test(String(f.url || '')) ? '<a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.name || 'tệp') + '</a>' : ''; }).join(' ') + '</small>' : '') +
          '</td><td>' + esc((r.bd || '') + (r.bd || r.kt ? '–' : '') + (r.kt || '')) + '</td><td>' + (+r.pct || 0) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="mut">Chưa có nhật ký trong kỳ này.</td></tr>') + '</tbody></table></div></div>';
  }
  function nkCsv() {
    var q = function (s) { s = String(s == null ? '' : s); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var L = [['Ngày', 'Người', 'Dự án', 'Gói', 'Việc đã làm', 'Bắt đầu', 'Kết thúc', 'Số giờ', 'Tiến độ %', 'Ghi chú'].map(q).join(',')];
    nkFiltered().forEach(function (r) { var m = mins(r.bd, r.kt); L.push([r.ngay, r.ten, projName(r.duAn) || r.duAnTen || 'Việc chung', goiName(r.goi), r.noiDung, r.bd, r.kt, m ? (m / 60).toFixed(2) : '', +r.pct || 0, r.ghiChu].map(q).join(',')); });
    var rg = nkRange(), blob = new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'nhat-ky-' + rg[0] + '_' + rg[1] + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }


  /* =====================================================================
     5) PHÂN CÔNG BẰNG EXCEL: tải mẫu, nhập hàng loạt, xuất bảng hiện tại (cho sếp)
     ===================================================================== */
  var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  var XCOLS = ['STT', 'Dự án', 'Gói dịch vụ', 'Tên việc', 'Người nhận', 'Người giao', 'Bắt đầu', 'Kết thúc', 'Ưu tiên', 'Ghi chú'], XOPT = ['Trạng thái', 'Tiến độ %'];
  var XL = { rows: [] };
  function nrm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = XLSX_URL; sc.async = true;
      sc.onload = function () { window.XLSX ? res(window.XLSX) : rej(new Error('xlsx')); };
      sc.onerror = function () { rej(new Error('xlsx')); };
      document.head.appendChild(sc);
    });
  }
  function serial(dt) { var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(dt || ''); if (!m) return null; return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 86400000 + 25569; }
  function fromSerial(n) { var d = new Date(Math.round((n - 25569) * 86400) * 1000); var p2 = function (x) { return String(x).padStart(2, '0'); }; return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + 'T' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); }
  function parseDT(v, defH) {
    if (v === '' || v == null) return '';
    if (typeof v === 'number' && isFinite(v)) { var r = fromSerial(v); return v % 1 === 0 ? r.slice(0, 11) + defH : r; }
    if (v instanceof Date && !isNaN(v)) { var p2 = function (x) { return String(x).padStart(2, '0'); }; return v.getFullYear() + '-' + p2(v.getMonth() + 1) + '-' + p2(v.getDate()) + 'T' + p2(v.getHours()) + ':' + p2(v.getMinutes()); }
    var s = String(v).trim(), m;
    if ((m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T]+(\d{1,2})[:h](\d{2}))?$/.exec(s))) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') + 'T' + (m[4] ? m[4].padStart(2, '0') + ':' + m[5] : defH);
    if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]+(\d{1,2}):(\d{2}))?/.exec(s))) return m[1] + '-' + m[2] + '-' + m[3] + 'T' + (m[4] ? m[4].padStart(2, '0') + ':' + m[5] : defH);
    return null;
  }
  function validDT(s) { var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s || ''); if (!m) return false; var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[4] < 24 && +m[5] < 60; }
  function matchPerson(v) {
    var h = hp(), q = nrm(v); if (!q) return null;
    var pp = h.people(), ex = pp.filter(function (u) { return nrm(u.ten) === q || nrm(u.hoTen) === q || u.id === v; }); if (ex.length === 1) return ex[0].id;
    var part = pp.filter(function (u) { var n = nrm(u.ten); return n && (n.endsWith(' ' + q) || q.endsWith(' ' + n)); }); if (part.length === 1) return part[0].id;
    var lw = q.split(' ').slice(-1)[0], last = pp.filter(function (u) { return nrm(u.ten).split(' ').slice(-1)[0] === lw; }); return last.length === 1 ? last[0].id : null;
  }
  function matchProject(v) {
    var h = hp(), q = nrm(v); if (!q) return '';
    var ps = h.projects(), ex = ps.filter(function (p) { return nrm(p.ten) === q; }); if (ex.length === 1) return ex[0].id;
    var part = ps.filter(function (p) { return nrm(p.ten).indexOf(q) >= 0; }); return part.length === 1 ? part[0].id : null;
  }
  function matchGoi(v) {
    var h = hp(), q = nrm(v); if (!q) return '';
    var g = h.SV.find(function (x) { return x[0] === q || nrm(x[1]) === q || nrm(x[2]) === q; }); return g ? g[0] : null;
  }
  function personName(x) { var h = hp(); if (!x) return ''; if (x === 'anh') return h.pname('gia-an') || 'Gia Ân'; return h.pname(x) || String(x); }
  async function xlTemplate() {
    var X; try { X = await loadXlsx(); } catch (e) { toast('Chưa tải được bộ đọc Excel, bạn kiểm tra mạng rồi thử lại.'); return; }
    var h = hp(), d0 = h.today(), wb = X.utils.book_new();
    var me = myInfo().ten, pj = h.projects().filter(function (p) { return p.trangThai !== 'Hoàn thành'; }), pp = h.people();
    var ex = [['VD', pj[0] ? pj[0].ten : '', h.SV[3][2], 'VÍ DỤ, xóa dòng này: Lập báo cáo khả thi phần kiến trúc', pp[1] ? pp[1].ten : (pp[0] || {}).ten || '', me, { t: 'n', v: serial(d0 + 'T08:00'), z: 'dd/mm/yyyy hh:mm' }, { t: 'n', v: serial(d0 + 'T17:00'), z: 'dd/mm/yyyy hh:mm' }, 'Thường', 'Dòng có STT là VD sẽ được bỏ qua khi nhập']];
    var ws = X.utils.aoa_to_sheet([XCOLS].concat(ex));
    ws['!cols'] = [6, 26, 26, 48, 18, 18, 18, 18, 10, 30].map(function (w) { return { wch: w }; });
    X.utils.book_append_sheet(wb, ws, 'PhanCong');
    var n = Math.max(pj.length, h.SV.length, pp.length), dm = [['Dự án', 'Gói dịch vụ', 'Nhân sự', 'Ưu tiên']];
    for (var i = 0; i < n; i++) dm.push([pj[i] ? pj[i].ten : '', h.SV[i] ? h.SV[i][2] : '', pp[i] ? pp[i].ten : '', i === 0 ? 'Cao' : i === 1 ? 'Thường' : '']);
    var wd2 = X.utils.aoa_to_sheet(dm); wd2['!cols'] = [{ wch: 34 }, { wch: 30 }, { wch: 20 }, { wch: 10 }];
    X.utils.book_append_sheet(wb, wd2, 'DanhMuc');
    var hd = [['Hướng dẫn điền bảng phân công'], ['1. Mỗi dòng ở sheet PhanCong là một việc. Bắt buộc: Tên việc và Người nhận.'], ['2. Dự án, Gói dịch vụ, Người nhận: chép đúng tên ở sheet DanhMuc (app tự khớp không phân biệt dấu, hoa thường).'], ['3. Bắt đầu, Kết thúc: ngày giờ dạng 22/12/2026 08:00. Chỉ ghi ngày thì app lấy 07:45 và 16:45.'], ['4. Ưu tiên: Cao hoặc Thường. Người giao để trống thì lấy tên người nhập file.'], ['5. Dòng ví dụ có STT là VD sẽ bị bỏ qua. Không cần đánh STT trước cho dòng trống.'], ['6. Trong app: trang Đội > Phân công bằng Excel > Nhập từ Excel, xem trước, rồi bấm Giao.']];
    var wh = X.utils.aoa_to_sheet(hd); wh['!cols'] = [{ wch: 100 }];
    X.utils.book_append_sheet(wb, wh, 'HuongDan');
    X.writeFile(wb, 'mau-phan-cong-HP.xlsx');
  }
  async function xlExport() {
    var X; try { X = await loadXlsx(); } catch (e) { toast('Chưa tải được bộ đọc Excel, bạn kiểm tra mạng rồi thử lại.'); return; }
    var h = hp(), T = h.tasks().slice().sort(function (a, b) { return String(a.bd || a.han || '9').localeCompare(String(b.bd || b.han || '9')); });
    var rows = [XCOLS.concat(['Trạng thái', 'Tiến độ %'])];
    T.forEach(function (t, i) {
      var b = serial(t.bd), k = serial(t.kt) || (t.han ? serial(t.han + 'T17:00') : null);
      rows.push([i + 1, projName(t.duAn), goiName(t.goi), String(t.noiDung || ''), h.pname(t.nguoi), personName(t.giaoBoi) || 'Gia Ân', b ? { t: 'n', v: b, z: 'dd/mm/yyyy hh:mm' } : '', k ? { t: 'n', v: k, z: 'dd/mm/yyyy hh:mm' } : '', t.uuTien === 'cao' ? 'Cao' : 'Thường', String(t.ghiChu || ''), t.xong ? 'Xong' : 'Đang làm', t.xong ? 100 : (+t.pct || 0)]);
    });
    var ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = [6, 26, 26, 48, 18, 18, 18, 18, 10, 30, 12, 10].map(function (w) { return { wch: w }; });
    var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'PhanCong');
    X.writeFile(wb, 'phan-cong-' + h.today() + '.xlsx');
  }
  function xlPick() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    inp.onchange = function () { if (inp.files && inp.files[0]) xlRead(inp.files[0]); };
    inp.click();
  }
  async function xlRead(file) {
    var X; try { X = await loadXlsx(); } catch (e) { toast('Chưa tải được bộ đọc Excel, bạn kiểm tra mạng rồi thử lại.'); return; }
    var wb; try { wb = X.read(await file.arrayBuffer(), { type: 'array' }); } catch (e) { toast('File này không đọc được, bạn dùng file mẫu .xlsx.'); return; }
    var ws = wb.Sheets.PhanCong || wb.Sheets[wb.SheetNames[0]], aoaOf = function (n) { return wb.Sheets[n] ? X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) : null; };
    xlExtra(aoaOf('NhanSu'), aoaOf('DuAn'));
    xlParse(X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }));
  }
  /* Sheet NhanSu, DuAn (không bắt buộc, chỉ quản trị): tạo người, dự án còn thiếu trước khi giao việc */
  function tbl(aoa, must) {
    if (!aoa) return [];
    for (var r = 0; r < Math.min(aoa.length, 10); r++) {
      var hs = (aoa[r] || []).map(nrm); if (hs.indexOf(nrm(must)) < 0) continue;
      return aoa.slice(r + 1).filter(function (row) { return row.some(function (v) { return String(v).trim(); }); }).map(function (row) { var o = {}; hs.forEach(function (k, i) { if (k) o[k] = row[i]; }); return o; });
    }
    return [];
  }
  function slugId(t, used) { var b = nrm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x', id = b, i = 2; while (used(id)) id = b + '-' + (i++); return id; }
  function xlExtra(nsA, daA) {
    XL.np = []; XL.nd = [];
    if (!A || !A.admin) return;
    tbl(nsA, 'Họ và tên').forEach(function (o) {
      var full = String(o[nrm('Họ và tên')] || '').trim(); if (!full) return;
      var ten = String(o[nrm('Tên gọi trong app')] || '').trim() || full;
      if (matchPerson(full) || matchPerson(ten)) return;
      var vt = String(o[nrm('Vai trò')] || '').trim();
      XL.np.push({ ten: ten, hoTen: full, chucDanh: String(o[nrm('Chức danh')] || '').trim(), vaiTro: ['Chủ trì', 'KTS', 'Chuyên viên'].indexOf(vt) >= 0 ? vt : 'Chuyên viên', email: String(o['email'] || '').trim().toLowerCase() });
    });
    tbl(daA, 'Tên dự án').forEach(function (o) {
      var ten = String(o[nrm('Tên dự án')] || '').trim(); if (!ten || matchProject(ten)) return;
      var tt = nrm(o[nrm('Trạng thái')]), pct = Math.max(0, Math.min(100, Math.round(+o[nrm('Tiến độ %')] || 0)));
      XL.nd.push({ ten: ten, maDA: String(o[nrm('Mã DA')] || '').trim(), cdt: String(o[nrm('Chủ đầu tư')] || '').trim(), giaoTu: String(o[nrm('Giao từ')] || '').trim(), nhiemVu: String(o[nrm('Nhiệm vụ')] || '').trim(), goi: matchGoi(o[nrm('Gói dịch vụ')]) || '', chuTriTen: String(o[nrm('Chủ trì')] || '').trim(), bd: (parseDT(o[nrm('Ngày nhận')], '08:00') || '').slice(0, 10), han: (parseDT(o[nrm('Hạn')], '17:00') || '').slice(0, 10), pct: pct, xong: /hoan thanh/.test(tt) || pct >= 100, cho: /cho/.test(tt), phanVai: String(o[nrm('Phân vai')] || '').trim(), ghiChu: String(o[nrm('Ghi chú')] || '').trim() });
    });
  }
  function npFind(v) { var q = nrm(v); if (!q) return null; return (XL.np || []).find(function (p) { return nrm(p.ten) === q || nrm(p.hoTen) === q; }) || null; }
  function ndFind(v) { var q = nrm(v); if (!q) return null; return (XL.nd || []).find(function (p) { return nrm(p.ten) === q; }) || null; }
  function xlParse(aoa) {
    var h = hp(), hi = -1, ci = {};
    for (var r = 0; r < Math.min(aoa.length, 15); r++) { var hs = (aoa[r] || []).map(nrm); if (hs.indexOf('ten viec') >= 0 && hs.indexOf('nguoi nhan') >= 0) { hi = r; XCOLS.concat(XOPT).forEach(function (c) { ci[c] = hs.indexOf(nrm(c)); }); break; } }
    if (hi < 0) { toast('Không thấy dòng tiêu đề có cột "Tên việc" và "Người nhận". Bạn dùng file mẫu của app.'); return; }
    var have = new Set(h.tasks().map(function (t) { return t.nguoi + '|' + nrm(t.noiDung) + '|' + (t.bd || ''); }));
    var g = function (row, c) { return ci[c] >= 0 ? row[ci[c]] : ''; }, out = [];
    for (var i = hi + 1; i < aoa.length; i++) {
      var row = aoa[i] || [], stt = String(g(row, 'STT')).trim();
      if (/^vd/i.test(stt)) continue;
      var nd = String(g(row, 'Tên việc') || '').trim(), nn = String(g(row, 'Người nhận') || '').trim();
      if (!nd && !nn && !String(g(row, 'Dự án') || '').trim()) continue;
      var err = [], pid = matchPerson(nn), da = matchProject(g(row, 'Dự án')), gk = matchGoi(g(row, 'Gói dịch vụ'));
      var npm = !pid ? npFind(nn) : null, ndm = da === null ? ndFind(g(row, 'Dự án')) : null;
      if (npm) pid = 'np:' + npm.ten; if (ndm) da = 'nd:' + ndm.ten;
      var bd = parseDT(g(row, 'Bắt đầu'), '08:00'), kt = parseDT(g(row, 'Kết thúc'), '17:00');
      if (!nd) err.push('thiếu tên việc');
      if (!nn) err.push('thiếu người nhận'); else if (!pid) err.push('không có người tên "' + nn + '"');
      if (da === null) err.push('không khớp dự án "' + g(row, 'Dự án') + '"');
      if (gk === null) err.push('không khớp gói "' + g(row, 'Gói dịch vụ') + '"');
      if (bd === null || (bd && !validDT(bd))) { err.push('giờ bắt đầu chưa đúng'); bd = ''; }
      if (kt === null || (kt && !validDT(kt))) { err.push('giờ kết thúc chưa đúng'); kt = ''; }
      if (bd && kt && kt < bd) err.push('kết thúc trước bắt đầu');
      if (bd && !kt) kt = bd.slice(0, 10) + 'T17:00';
      var t = { dong: i + 1, nguoi: pid || '', nguoiTen: nn, noiDung: nd.slice(0, 300), duAn: da || '', goi: gk || '', bd: bd || '', kt: kt || '', han: kt ? kt.slice(0, 10) : '', uuTien: /^cao/.test(nrm(g(row, 'Ưu tiên'))) ? 'cao' : 'thuong', giaoBoi: String(g(row, 'Người giao') || '').trim().slice(0, 60) || myInfo().ten, ghiChu: String(g(row, 'Ghi chú') || '').trim().slice(0, 500), nguon: 'excel', err: err };
      var tt = nrm(g(row, 'Trạng thái')), pc = Math.max(0, Math.min(100, Math.round(+g(row, 'Tiến độ %') || 0)));
      t.xong = /hoan thanh|xong/.test(tt) || pc >= 100; t.pct = t.xong ? 100 : pc;
      if (!err.length && have.has(t.nguoi + '|' + nrm(t.noiDung) + '|' + t.bd)) t.trung = 1;
      out.push(t);
      if (out.length >= 300) break;
    }
    XL.rows = out; xlView();
  }
  function xlView() {
    var el = $('#hpx-xl');
    if (!el) { el = document.createElement('div'); el.id = 'hpx-xl'; el.className = 'dlg'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.hidden = false;
    var ok = XL.rows.filter(function (t) { return !t.err.length && !t.trung; }), bad = XL.rows.filter(function (t) { return t.err.length; }), dup = XL.rows.filter(function (t) { return t.trung; });
    el.innerHTML = '<div class="box hpx-tb"><div class="sh-top"><h2>Xem trước phân công</h2><span class="sp"></span><button class="btn line sm" data-hpx="xl-x">Đóng</button></div>' +
      ((XL.np || []).length || (XL.nd || []).length ? '<p class="sm" style="margin:0 0 6px">Sẽ tạo ' + [(XL.np || []).length ? (XL.np.length + ' người mới: ' + XL.np.map(function (p) { return esc(p.ten); }).join(', ')) : '', (XL.nd || []).length ? (XL.nd.length + ' dự án mới: ' + XL.nd.map(function (p) { return esc(p.ten); }).join(', ')) : ''].filter(Boolean).join('; ') + '.</p>' : '') +
      '<p class="sm" style="margin:0 0 10px">' + ok.length + ' việc hợp lệ' + (bad.length ? ', <b class="hpx-badt">' + bad.length + ' dòng lỗi</b> sẽ bị bỏ qua' : '') + (dup.length ? ', ' + dup.length + ' việc đã có trong app nên bỏ qua' : '') + '.</p>' +
      '<div class="hpx-tw"><table class="hpx-t"><thead><tr><th>Dòng</th><th>Người nhận</th><th>Việc</th><th>Dự án, gói</th><th>Thời gian</th><th>Kiểm tra</th></tr></thead><tbody>' +
      (XL.rows.length ? XL.rows.map(function (t) {
        var nn2 = /^np:/.test(t.nguoi) ? t.nguoi.slice(3) + ' (mới)' : t.nguoi ? hp().pname(t.nguoi) : t.nguoiTen, dn2 = /^nd:/.test(t.duAn) ? t.duAn.slice(3) + ' (mới)' : projName(t.duAn) || 'Việc chung';
        return '<tr><td>' + t.dong + '</td><td>' + esc(nn2) + '</td><td>' + esc(t.noiDung) + (t.uuTien === 'cao' ? '<small class="hpx-bad">ưu tiên</small>' : '') + '</td><td>' + esc(dn2) + (t.goi ? '<small>' + esc(goiName(t.goi)) + '</small>' : '') + '</td><td>' + esc(hp().tmTxt(t) || '') + '</td><td>' +
          (t.err.length ? '<small class="hpx-bad">' + esc(t.err.join('; ')) + '</small>' : t.trung ? '<small>đã có, bỏ qua</small>' : 'Hợp lệ') + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="mut">File không có dòng việc nào.</td></tr>') + '</tbody></table></div>' +
      '<div class="seg" style="margin-top:12px"><button class="btn neon" data-hpx="xl-give"' + (ok.length || (XL.np || []).length || (XL.nd || []).length ? '' : ' disabled') + '>' + (ok.length ? 'Giao ' + ok.length + ' việc' : 'Tạo người và dự án') + '</button><button class="btn line" data-hpx="xl-in">Chọn file khác</button></div>' +
      '<p class="mut sm" style="margin:0">Bấm Giao để ghi việc vào lịch và danh sách việc của từng người' + (A && A.admin ? ', kèm tin nhắn trong hộp thư' : '') + '.</p></div>';
  }
  async function xlCreate() {
    var h = hp(), now = Date.now(), npId = {}, ndId = {}, b = db().batch(), n = 0;
    var maxTT = h.people().reduce(function (m, u) { return Math.max(m, +u.thuTu || 0); }, 0);
    (XL.np || []).forEach(function (p, i) {
      var id = slugId(p.ten, function (x) { return h.S.pp.has(x); }), d = { ten: p.ten, hoTen: p.hoTen, chucDanh: p.chucDanh, vaiTro: p.vaiTro, thuTu: maxTT + i + 1, tao: now };
      h.S.pp.set(id, d); b.set(db().collection('people').doc(id), d); npId[p.ten] = id; n++;
      if (p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) { b.set(db().collection('members').doc(p.email), { email: p.email, t: now }); n++; }
    });
    (XL.nd || []).forEach(function (p) {
      var id = slugId(p.ten, function (x) { return h.S.pj.has(x); }), ct = matchPerson(p.chuTriTen) || (npFind(p.chuTriTen) ? npId[npFind(p.chuTriTen).ten] : '') || '';
      var gc = [p.giaoTu ? 'Giao từ: ' + p.giaoTu : '', p.nhiemVu ? 'Nhiệm vụ: ' + p.nhiemVu : '', p.phanVai ? 'Phân vai: ' + p.phanVai : '', p.cho ? 'Đang chờ chủ đầu tư' : '', p.ghiChu].filter(Boolean).join('. ');
      var d = { ten: p.ten, cdt: p.cdt, diaDiem: '', loai: '', trangThai: p.xong ? 'Hoàn thành' : 'Đang làm', chuTri: ct, mocTen: p.han ? 'Hạn dự án' : '', mocNgay: p.han, ghiChu: gc, goi: {}, maDA: p.maDA, giaoTu: p.giaoTu, tao: now, sua: now, log: [{ t: now, m: 'Tạo từ file Excel phân công' }] };
      if (p.goi) d.goi[p.goi] = { st: p.xong ? 'xong' : p.cho ? 'duyet' : 'lam', bd: p.bd, han: p.han, nguoi: ct, pct: p.xong ? 100 : p.pct, note: p.nhiemVu, viec: [] };
      h.S.pj.set(id, d); b.set(db().collection('projects').doc(id), d); ndId[p.ten] = id; n++;
    });
    if (n) await b.commit();
    XL.rows.forEach(function (t) { if (/^np:/.test(t.nguoi)) t.nguoi = npId[t.nguoi.slice(3)] || ''; if (/^nd:/.test(t.duAn)) t.duAn = ndId[t.duAn.slice(3)] || ''; });
    var c = { np: (XL.np || []).length, nd: (XL.nd || []).length }; XL.np = []; XL.nd = []; return c;
  }
  async function xlGive() {
    var h = hp(), c = { np: 0, nd: 0 };
    if ((XL.np || []).length || (XL.nd || []).length) { try { c = await xlCreate(); } catch (e) { toast('Chưa tạo được người hoặc dự án mới (chỉ quản trị làm được).'); return; } }
    var ok = XL.rows.filter(function (t) { return !t.err.length && !t.trung && t.nguoi; });
    var done = ok.length ? h.giveList(ok.map(function (t) { return { nguoi: t.nguoi, noiDung: t.noiDung, duAn: t.duAn, goi: t.goi, han: t.han, bd: t.bd, kt: t.kt, uuTien: t.uuTien, giaoBoi: t.giaoBoi, ghiChu: t.ghiChu, nguon: 'excel', xong: t.xong, pct: t.pct }; })) : [];
    try { h.renderPeople(); } catch (e) {}
    $('#hpx-xl').hidden = true; XL.rows = [];
    toast((c.np || c.nd ? 'Đã tạo ' + [c.np ? c.np + ' người' : '', c.nd ? c.nd + ' dự án' : ''].filter(Boolean).join(', ') + '. ' : '') + 'Đã giao ' + done.length + ' việc từ file Excel');
  }


  /* =====================================================================
     6) GỘP DỰ ÁN (chỉ quản trị): chuyển việc, tệp, phòng chat, nhật ký của dự án đang mở sang dự án khác rồi xóa dự án đang mở
     ===================================================================== */
  function mgOpen() {
    var h = hp(); if (!A || !A.admin || !h.S.open) return;
    var src = h.S.open, sp = h.S.pj.get(src); if (!sp) return;
    var others = h.projects().filter(function (p) { return p.id !== src; });
    var el = $('#hpx-mg');
    if (!el) { el = document.createElement('div'); el.id = 'hpx-mg'; el.className = 'dlg'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.hidden = false;
    el.innerHTML = '<div class="box"><div class="sh-top"><h2>Gộp dự án</h2><span class="sp"></span><button class="btn line sm" data-hpx="mg-x">Đóng</button></div>' +
      '<p class="sm">Gộp <b>' + esc(sp.ten) + '</b> vào dự án:</p>' +
      '<label class="hpx-f">Dự án giữ lại<select id="hpx-mg-t">' + others.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.ten) + '</option>'; }).join('') + '</select></label>' +
      '<p class="mut sm">Việc, tệp trong kho, tin nhắn phòng dự án, nhật ký công việc và các gói dịch vụ của "' + esc(sp.ten) + '" sẽ chuyển sang dự án giữ lại. Gói nào cả hai cùng có thì giữ trạng thái của dự án giữ lại và ghép danh mục việc. Sau đó dự án "' + esc(sp.ten) + '" bị xóa.</p>' +
      '<div class="seg"><button class="btn cor" data-hpx="mg-go"' + (others.length ? '' : ' disabled') + '>Gộp và xóa dự án này</button></div></div>';
  }
  async function mgGo() {
    var h = hp(), src = h.S.open, tgt = ($('#hpx-mg-t') || {}).value; if (!src || !tgt || src === tgt) return;
    var sp = h.S.pj.get(src), tp = h.S.pj.get(tgt); if (!sp || !tp) return;
    var btn = $('[data-hpx=mg-go]'); if (btn) { btn.disabled = true; btn.textContent = 'Đang gộp…'; }
    var now = Date.now(), n = { viec: 0, tep: 0, tin: 0, nk: 0 };
    try {
      Array.from(h.S.tk.entries()).forEach(function (e) { if (e[1].duAn === src) { h.setTask(e[0], function (d) { d.duAn = tgt; }); n.viec++; } });
      var b = db().batch(), k = 0;
      // Tệp và tin nhắn của dự án nằm trong projects/{id}/kho, projects/{id}/msgs: chép sang dự án đích rồi xóa bản cũ.
      var mv = [];
      h.S.kho.forEach(function (v, id) { if (v && v.duAn === src) { var d = Object.assign({}, v, { duAn: tgt }); b.set(db().collection('projects').doc(tgt).collection('kho').doc(id), d); mv.push(db().collection('projects').doc(src).collection('kho').doc(id)); h.S.kho.set(id, d); n.tep++; k++; } });
      h.S.cm.forEach(function (v, id) { if (v && v.room === 'p-' + src) { var d = Object.assign({}, v, { room: 'p-' + tgt }); b.set(db().collection('projects').doc(tgt).collection('msgs').doc(id), d); mv.push(db().collection('projects').doc(src).collection('msgs').doc(id)); h.S.cm.set(id, d); n.tin++; k++; } });
      mv.forEach(function (r) { b.delete(r); });
      var nks = await db().collection('nhatky').where('duAn', '==', src).get();
      nks.forEach(function (d) { b.update(d.ref, { duAn: tgt, duAnTen: String(tp.ten || '') }); n.nk++; k++; });
      var m = JSON.parse(JSON.stringify(tp)); m.goi = m.goi && typeof m.goi === 'object' ? m.goi : {};
      Object.keys(sp.goi || {}).forEach(function (g) {
        var a = sp.goi[g], c = m.goi[g];
        if (!c || c.st === 'na') m.goi[g] = a;
        else c.viec = (Array.isArray(c.viec) ? c.viec : []).concat(Array.isArray(a.viec) ? a.viec : []).slice(0, 80);
      });
      m.ghiChu = [String(m.ghiChu || ''), 'Gộp từ dự án "' + sp.ten + '"' + (sp.ghiChu ? ': ' + sp.ghiChu : '')].filter(Boolean).join(' | ').slice(0, 4000);
      m.log = (Array.isArray(m.log) ? m.log : []).concat(Array.isArray(sp.log) ? sp.log : []).concat([{ t: now, m: 'Gộp dự án "' + sp.ten + '" vào dự án này' }]).sort(function (x, y) { return (x.t || 0) - (y.t || 0); }).slice(-40);
      m.thamGia = (Array.isArray(m.thamGia) ? m.thamGia : []).concat((Array.isArray(sp.thamGia) ? sp.thamGia : []).filter(function (x) { return !(m.thamGia || []).includes(x); }));
      m.sua = now;
      b.set(db().collection('projects').doc(tgt), m); b.delete(db().collection('projects').doc(src));
      await b.commit();
      h.S.pj.set(tgt, m); h.S.pj.delete(src);
      $('#hpx-mg').hidden = true; try { h.openSheet(tgt); h.render(); } catch (e) {}
      toast('Đã gộp vào ' + tp.ten + ': ' + n.viec + ' việc, ' + n.tep + ' tệp, ' + n.tin + ' tin nhắn, ' + n.nk + ' dòng nhật ký.');
    } catch (e) { toast('Chưa gộp xong, anh kiểm tra luật bảo mật mới đã dán chưa rồi thử lại.'); if (btn) { btn.disabled = false; btn.textContent = 'Gộp và xóa dự án này'; } }
  }

  /* =====================================================================
     CÀI ĐẶT (chèn vào hộp Cài đặt của app)
     ===================================================================== */
  var SETINFO = { used: null, mine: null, team: null };
  function setHtml() {
    if (!A) return '';
    var ver = '<section><h3>Cập nhật app</h3><p class="mut sm" style="margin:0 0 8px">App tự cập nhật im lặng khi có bản mới. Bản hiện tại: ' + esc(appVer() || UPD.v || 'chưa rõ') + '.</p><div class="seg"><button data-hpx="upd-check">Kiểm tra bản mới</button></div></section>';
    var lim1 = (AIC && +AIC.moiNguoi) || AI_DEF.moiNguoi, limT = (AIC && +AIC.caDoi) || AI_DEF.caDoi;
    if (SETINFO.mine == null && tramOn()) aiUse(A.user.uid + '_' + aiNgay()).then(function (n) { if (n == null) return; SETINFO.mine = n; var m = $('#hpx-mine'); if (m) m.textContent = n; });
    if (!A.admin) return '<section><h3>Trợ lý AI</h3><p class="mut sm" style="margin:0">' + (tramOn()
      ? 'Trợ lý AI đang bật cho cả đội qua trạm riêng. Hôm nay bạn đã dùng <span id="hpx-mine">' + (SETINFO.mine == null ? '…' : SETINFO.mine) + '</span>/' + lim1 + ' lượt.'
      : 'Trợ lý AI đang bật sẵn cho cả đội. Kiến Vàng và Vườn AI dùng dữ liệu việc thật trong app.') + '</p></section>' + pushSetHtml() + ver;
    if (SETINFO.team == null && tramUrl()) aiUse('team_' + aiNgay()).then(function (n) { if (n == null) return; SETINFO.team = n; var m = $('#hpx-team'); if (m) m.textContent = n; });
    var tu = tramUrl() || (AIC && AIC.url) || '', tm = (AIC && AIC.model) || AI_DEF.model;
    var tram = '<section class="hpx-set"><h3>Trợ lý AI Claude cho cả đội</h3>' +
      '<p class="mut sm" style="margin:0 0 8px">' + (tramOn() ? 'Đang bật qua trạm riêng. Hôm nay cả đội đã dùng <span id="hpx-team">' + (SETINFO.team == null ? '…' : SETINFO.team) + '</span>/' + limT + ' lượt.' : (tramUrl() ? 'Trạm riêng đang tạm tắt. App đang dùng trợ lý AI tích hợp.' : 'Trợ lý AI tích hợp đang bật sẵn. Nếu muốn, anh vẫn có thể dán địa chỉ trạm Cloudflare để dùng trạm riêng.')) + '</p>' +
      '<label class="hpx-f">Địa chỉ trạm<input id="hpx-tu" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://qlda-hp-ai.ten-anh.workers.dev" value="' + esc(tu) + '"></label>' +
      '<label class="hpx-f">Mô hình Claude<select id="hpx-tm">' + AI_MODELS.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === tm ? ' selected' : '') + '>' + esc(m[1]) + '</option>'; }).join('') + '</select></label>' +
      '<div class="hpx-g2"><label class="hpx-f">Lượt mỗi người mỗi ngày<input type="number" id="hpx-t1" min="1" max="1000" value="' + lim1 + '"></label><label class="hpx-f">Lượt cả đội mỗi ngày<input type="number" id="hpx-tt" min="1" max="5000" value="' + limT + '"></label></div>' +
      '<label class="hpx-f" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="hpx-tb" style="width:22px;min-height:22px;margin:0"' + (AIC && AIC.bat === false ? '' : ' checked') + '> Bật trợ lý AI cho cả đội</label>' +
      '<div class="seg"><button data-hpx="ai-save">Lưu</button><button data-hpx="ai-test">Kiểm tra trạm</button></div>' +
      '<p class="mut sm" id="hpx-ai-msg" style="margin:0">Khóa Claude nằm trong trạm, không nằm trong app. Mỗi lần trợ lý trả lời tính là một lượt, tiền tính vào tài khoản Claude của công ty; anh nên đặt hạn mức chi tiêu hằng tháng trong Claude Console.</p></section>';
    var k = hasKey(), lim = (CFG && +CFG.limit) || DEF_LIMIT, model = (CFG && CFG.model) || '';
    var ai = '<details class="hpx-set"><summary><b>Cách dự phòng: khóa Claude riêng trên máy anh</b></summary><p class="mut sm" style="margin:8px 0">Chỉ dùng khi trợ lý tích hợp và trạm riêng đều không gọi được. Khi một trong hai đường đó đang bật, app không dùng khóa này.</p>' +
      '<p class="mut sm" style="margin:0 0 8px">' + (k ? 'Đã lưu khóa dự phòng · khóa kết thúc bằng …' + esc(CFG.key.slice(-4)) + ' · hôm nay đã dùng <span id="hpx-used">' + (SETINFO.used == null ? '…' : SETINFO.used) + '</span>/' + lim + ' lượt.' : 'Chưa có khóa dự phòng. Trợ lý AI tích hợp vẫn đang bật.') + '</p>' +
      '<label class="hpx-f">Khóa Claude (bắt đầu bằng sk-ant-)<input type="password" id="hpx-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (k ? 'Dán khóa mới để thay' : 'Dán khóa vào đây') + '"></label>' +
      '<label class="hpx-f">Giới hạn lượt gọi mỗi ngày<input type="number" id="hpx-lim" min="1" max="2000" value="' + lim + '"></label>' +
      '<details class="hpx-f"><summary>Nâng cao</summary><label class="hpx-f">Mã model (để trống là dùng Claude Sonnet mới nhất)<input id="hpx-model" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(model) + '" placeholder="' + DEF_MODEL + '"></label></details>' +
      '<div class="seg"><button data-hpx="key-save">Lưu</button><button data-hpx="key-test">Kiểm tra khóa</button>' + (k ? '<button data-hpx="key-del">Xóa khóa</button>' : '') + '</div>' +
      '<p class="mut sm" id="hpx-key-msg" style="margin:0">Khóa chỉ lưu trong kho dữ liệu riêng của quản trị, không nằm trong mã app, chỉ máy anh dùng. Mỗi lượt gọi tính tiền vào tài khoản Claude của anh; anh nên đặt hạn mức chi tiêu hằng tháng trong Claude Console.</p></details>';
    var cc = '<section class="hpx-set"><h3>Chấm công</h3>' +
      '<div class="hpx-g2"><label class="hpx-f">Vĩ độ<input id="hpx-lat" inputmode="decimal" value="' + esc(CC.lat) + '"></label><label class="hpx-f">Kinh độ<input id="hpx-lng" inputmode="decimal" value="' + esc(CC.lng) + '"></label>' +
      '<label class="hpx-f">Bán kính (m)<input id="hpx-r" type="number" min="20" max="2000" value="' + esc(CC.banKinh) + '"></label><label class="hpx-f">Vào trễ không tính (phút)<input id="hpx-tre" type="number" min="0" max="120" value="' + esc(CC.choTre) + '"></label>' +
      '<label class="hpx-f">Về sớm không tính (phút)<input id="hpx-som" type="number" min="0" max="120" value="' + esc(CC.choSom == null ? 10 : CC.choSom) + '"></label><label class="hpx-f">Mốc buổi chiều<input id="hpx-trua" type="time" value="' + esc(CC.gioTrua || '12:00') + '"></label>' +
      '<label class="hpx-f">Giờ vào<input id="hpx-gv" type="time" value="' + esc(CC.gioVao) + '"></label><label class="hpx-f">Giờ ra<input id="hpx-gr" type="time" value="' + esc(CC.gioRa) + '"></label></div>' +
      '<div class="seg"><button data-hpx="cc-here">Lấy vị trí hiện tại làm tâm</button><button data-hpx="cc-save">Lưu cài đặt chấm công</button></div>' +
      '<p class="mut sm" id="hpx-cc-set-msg" style="margin:0">Tâm mặc định lấy theo bản đồ địa chỉ 275E Phạm Ngũ Lão sát vách. Khi anh đang ở công ty, bấm "Lấy vị trí hiện tại làm tâm" rồi Lưu để chính xác hơn.</p></section>';
    if (SETINFO.used == null && k) usedToday().then(function (n) { SETINFO.used = n; var m = $('#hpx-used'); if (m) m.textContent = n; });
    var ps = pushSetHtml();
    return tram + ai + cc + ps + ver;
  }
  function setMsg(id, t) { var m = $(id); if (m) m.textContent = t; }
  async function keySave() {
    var key = String(($('#hpx-key') || {}).value || '').trim(), lim = Math.max(1, Math.min(2000, parseInt(($('#hpx-lim') || {}).value, 10) || DEF_LIMIT)), model = String(($('#hpx-model') || {}).value || '').trim();
    if (model && !/^[a-z0-9][a-z0-9.\-]{2,60}$/i.test(model)) { setMsg('#hpx-key-msg', 'Mã model chưa đúng dạng.'); return; }
    var d = { limit: lim, model: model, t: Date.now() };
    if (key) {
      if (!/^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(key)) { setMsg('#hpx-key-msg', 'Khóa chưa đúng dạng, khóa Claude bắt đầu bằng sk-ant-.'); return; }
      setMsg('#hpx-key-msg', 'Đang kiểm tra khóa…');
      var t = await testKey(key); if (!t.ok) { setMsg('#hpx-key-msg', t.msg + ' Em chưa lưu.'); return; }
      d.key = key;
    } else if (!hasKey()) { setMsg('#hpx-key-msg', 'Anh dán khóa vào ô trên trước.'); return; }
    try { await db().collection('secret').doc('claude').set(d, { merge: true }); }
    catch (e) { setMsg('#hpx-key-msg', 'Chưa lưu được. Anh kiểm tra đã dán luật bảo mật mới trong Firebase chưa.'); return; }
    await loadCfg(); SETINFO.used = null; applyAi(); toast('Đã lưu. Trợ lý AI Claude đang bật.');
    try { hp().rSet(); } catch (e) {}
  }
  async function aiSave() {
    var u = String(($('#hpx-tu') || {}).value || '').trim().replace(/\/+$/, '');
    if (u && !/^https:\/\/[^\s\/?#]+$/.test(u)) { setMsg('#hpx-ai-msg', 'Địa chỉ trạm chưa đúng dạng, phải bắt đầu bằng https:// và không có đường dẫn phía sau.'); return; }
    var m = String(($('#hpx-tm') || {}).value || AI_DEF.model);
    if (!AI_MODELS.some(function (x) { return x[0] === m; })) m = AI_DEF.model;
    var d = { url: u, model: m, bat: !!($('#hpx-tb') || {}).checked, t: Date.now(),
      moiNguoi: Math.max(1, Math.min(1000, parseInt(($('#hpx-t1') || {}).value, 10) || AI_DEF.moiNguoi)),
      caDoi: Math.max(1, Math.min(5000, parseInt(($('#hpx-tt') || {}).value, 10) || AI_DEF.caDoi)) };
    if (u && d.bat) {
      setMsg('#hpx-ai-msg', 'Đang kiểm tra trạm…');
      var old = AIC; AIC = Object.assign({}, AIC || {}, { url: u, bat: true });
      var t = await tramTest(); AIC = old;
      if (!t.ok) { setMsg('#hpx-ai-msg', t.msg + ' Em chưa lưu.'); return; }
    }
    try { await db().collection('config').doc('ai').set(d); }
    catch (e) { setMsg('#hpx-ai-msg', 'Chưa lưu được. Anh thử lại sau ít phút.'); return; }
    await loadAic(); SETINFO.team = null; SETINFO.mine = null; applyAi();
    toast(tramOn() ? 'Đã lưu. Trợ lý AI Claude đang bật cho cả đội.' : 'Đã lưu cài đặt trạm AI.');
    try { hp().rSet(); } catch (e) {}
  }
  async function aiTest() {
    var u = String(($('#hpx-tu') || {}).value || '').trim().replace(/\/+$/, '');
    if (!u) { setMsg('#hpx-ai-msg', 'Đang kiểm tra trợ lý AI tích hợp…'); var b = await builtinTest(); setMsg('#hpx-ai-msg', b.msg); return; }
    var old = AIC; AIC = Object.assign({}, AIC || {}, { url: u, bat: true });
    setMsg('#hpx-ai-msg', 'Đang kiểm tra…'); var t = await tramTest(); AIC = old; setMsg('#hpx-ai-msg', t.msg);
  }
  async function keyTest() {
    var key = String(($('#hpx-key') || {}).value || '').trim() || (CFG && CFG.key) || '';
    if (!key) { setMsg('#hpx-key-msg', 'Chưa có khóa để kiểm tra.'); return; }
    setMsg('#hpx-key-msg', 'Đang kiểm tra…'); var t = await testKey(key); setMsg('#hpx-key-msg', t.msg);
  }
  function keyDel() {
    var h = hp();
    var go = async function () {
      try { await db().collection('secret').doc('claude').update({ key: FV().delete() }); } catch (e) { toast('Chưa xóa được khóa'); return; }
      await loadCfg(); applyAi(); toast('Đã xóa khóa. Trợ lý AI đã tắt.'); try { h.rSet(); } catch (e) {}
    };
    if (h && h.ask) { h.ask('Xóa khóa Claude khỏi app? Trợ lý AI sẽ tắt cho tới khi anh dán khóa mới.', go);}
    else go();
  }
  async function ccHere() {
    setMsg('#hpx-cc-set-msg', 'Đang lấy vị trí…');
    try { var p = await getPos(); $('#hpx-lat').value = p.coords.latitude.toFixed(6); $('#hpx-lng').value = p.coords.longitude.toFixed(6); setMsg('#hpx-cc-set-msg', 'Đã lấy vị trí (sai số ±' + Math.round(p.coords.accuracy) + ' m). Anh bấm Lưu để dùng.'); }
    catch (e) { setMsg('#hpx-cc-set-msg', 'Chưa lấy được vị trí, anh bật định vị cho app rồi thử lại.'); }
  }
  async function ccSave() {
    var lat = parseFloat($('#hpx-lat').value), lng = parseFloat($('#hpx-lng').value), r = parseInt($('#hpx-r').value, 10), tre = parseInt($('#hpx-tre').value, 10) || 0, som = parseInt(($('#hpx-som') || {}).value, 10), trua = ($('#hpx-trua') || {}).value || '12:00', gv = $('#hpx-gv').value, gr = $('#hpx-gr').value;
    if (!(lat > 8 && lat < 24 && lng > 102 && lng < 110)) { setMsg('#hpx-cc-set-msg', 'Tọa độ chưa đúng (phải nằm trong Việt Nam).'); return; }
    if (!(r >= 20 && r <= 2000)) { setMsg('#hpx-cc-set-msg', 'Bán kính từ 20 đến 2000 m.'); return; }
    if (hm2min(gv) == null || hm2min(gr) == null) { setMsg('#hpx-cc-set-msg', 'Anh nhập giờ vào và giờ ra.'); return; }
    var d = { lat: lat, lng: lng, banKinh: r, choTre: Math.max(0, Math.min(120, tre)), choSom: Math.max(0, Math.min(120, isNaN(som) ? 10 : som)), gioTrua: hm2min(trua) == null ? '12:00' : trua, gioVao: gv, gioRa: gr, diaChi: CC.diaChi || DEF_CC.diaChi };
    try { await db().collection('config').doc('chamcong').set(d); CC = Object.assign({}, DEF_CC, d); toast('Đã lưu cài đặt chấm công'); ccCard(); }
    catch (e) { setMsg('#hpx-cc-set-msg', 'Chưa lưu được. Anh kiểm tra đã dán luật bảo mật mới trong Firebase chưa.'); }
  }

  /* =====================================================================
     SỰ KIỆN, KHỞI ĐỘNG
     ===================================================================== */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-hpx]'); if (!b) { if (e.target && (e.target.id === 'hpx-cc' || e.target.id === 'hpx-nk' || e.target.id === 'hpx-xl' || e.target.id === 'hpx-mg')) e.target.hidden = true; return; }
    var k = b.getAttribute('data-hpx');
    if (k === 'cc-vao') punch('vao');
    else if (k === 'cc-ra') punch('ra');
    else if (k === 'cc-bang') ccOpen();
    else if (k === 'cc-x') $('#hpx-cc').hidden = true;
    else if (k === 'cc-csv') csv();
    else if (k === 'ai-save') aiSave();
    else if (k === 'ai-test') aiTest();
    else if (k === 'key-save') keySave();
    else if (k === 'key-test') keyTest();
    else if (k === 'key-del') keyDel();
    else if (k === 'cc-here') ccHere();
    else if (k === 'cc-save') ccSave();
    else if (k === 'push-on') pushOn();
    else if (k === 'push-test') pushTest();
    else if (k === 'push-off') pushOff();
    else if (k === 'upd-check') checkVersion(true);
    else if (k === 'nk-open') nkOpen();
    else if (k === 'pj-merge') mgOpen();
    else if (k === 'mg-x') $('#hpx-mg').hidden = true;
    else if (k === 'mg-go') mgGo();
    else if (k === 'xl-in') xlPick();
    else if (k === 'xl-tpl') xlTemplate();
    else if (k === 'xl-out') xlExport();
    else if (k === 'xl-give') xlGive();
    else if (k === 'xl-x') $('#hpx-xl').hidden = true;
    else if (k === 'nk-x') $('#hpx-nk').hidden = true;
    else if (k === 'nk-csv') nkCsv();
    else if (k === 'nk-del') nkDel(b.getAttribute('data-id'));
  });
  document.addEventListener('submit', function (e) { if (e.target && e.target.id === 'nk-f') nkSave(e); });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'nk-pct') { var o = $('#nk-pct-o'); if (o) o.textContent = e.target.value + '%'; } });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'hpx-m' && /^\d{4}-\d{2}$/.test(e.target.value)) { TB.m = e.target.value; ccFetch(); }
    else if (e.target.id === 'hpx-who') { TB.who = e.target.value; ccTable(); }
    else if (e.target.id === 'nkv-ky') { NKV.ky = e.target.value; nkFetch(); }
    else if (e.target.id === 'nkv-m' && /^\d{4}-\d{2}$/.test(e.target.value)) { NKV.m = e.target.value; nkFetch(); }
    else if (e.target.id === 'nkv-who') { NKV.who = e.target.value; nkView(); }
    else if (e.target.id === 'nkv-da') { NKV.da = e.target.value; nkView(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; ['#hpx-cc', '#hpx-nk', '#hpx-xl', '#hpx-mg'].forEach(function (k) { var x = $(k); if (x && !x.hidden) x.hidden = true; }); });

  var css = document.createElement('style');
  css.textContent = [
    '#cc-card{margin:14px 0 0}',
    '.hpx-cc{border:1px solid rgba(230,245,200,.28);background:rgba(255,255,255,.06);border-radius:14px;padding:12px 14px;color:#fff;max-width:720px}',
    '.hpx-cc-h{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.hpx-cc-h b{font-size:16px}.hpx-cc-h span{color:#e6f5c8;font-size:14px}',
    '.hpx-cc-s{display:flex;flex-wrap:wrap;gap:6px 18px;margin:8px 0 10px;font-size:14.5px;color:#e6f5c8}.hpx-cc-s b{color:#fff}',
    '.hpx-cc-b{display:flex;flex-wrap:wrap;gap:8px}.hpx-cc-b .btn[disabled]{opacity:.55}.hpx-light{color:#fff!important;border-color:rgba(255,255,255,.5)!important;background:none!important}',
    '.hpx-cc-n{margin:10px 0 0;font-size:13px;color:#e6f5c8;line-height:1.45}',
    '.hpx-f{display:block;margin:0 0 10px;font-size:14px}.hpx-f input,.hpx-f select{display:block;width:100%;margin-top:4px;min-height:44px;padding:0 12px;border:1.5px solid var(--ln);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit;font-size:16px}',
    '.hpx-f summary{cursor:pointer;min-height:36px;display:flex;align-items:center;color:var(--mut)}',
    '.hpx-g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}',
    '.hpx-tb{max-width:820px!important}.hpx-row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:6px 0 12px}.hpx-row label{font-size:14px}.hpx-row input,.hpx-row select{display:block;min-height:44px;margin-top:4px;padding:0 10px;border:1.5px solid var(--ln);border-radius:10px;background:var(--bg);color:var(--ink);font-size:16px}',
    '.hpx-sum{margin:0 0 12px;padding-left:18px;font-size:14px;line-height:1.6}',
    '.hpx-nkf{border:1px solid var(--ln);border-radius:14px;padding:14px;margin:0 0 16px;background:var(--pan)}.hpx-day{margin:16px 0 6px;font-size:14.5px}.hpx-nkl{list-style:none;margin:0;padding:0}.hpx-nki{display:flex;gap:8px;justify-content:space-between;border-bottom:1px solid var(--ln);padding:8px 0}.hpx-nki small{display:block;color:var(--mut);font-size:13px;margin-top:2px}.hpx-tep a{margin-right:10px}.hpx-sums{margin-bottom:8px;font-size:14px}.hpx-badt{color:var(--corT)}',
    '.hpx-tw{overflow-x:auto}.hpx-t{width:100%;border-collapse:collapse;font-size:14px}.hpx-t th,.hpx-t td{border:1px solid var(--ln);padding:6px 8px;text-align:left;vertical-align:top}.hpx-t th{background:var(--pan)}.hpx-t small{display:block;color:var(--mut);font-size:12.5px}.hpx-t small.hpx-bad{color:var(--corT)}.hpx-t small.hpx-warn{color:#b26a00}',
    '.hpx-push{margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(200,241,105,.12);border:1px solid var(--ln)}.hpx-push p{margin:4px 0 8px;font-size:13.5px;line-height:1.45}.hpx-push .btn,.hpx-set .seg .btn{margin-right:6px;margin-bottom:6px}'
  ].join('\n');
  document.head.appendChild(css);

  /* =====================================================================
     NHẮC CHẤM CÔNG BẰNG THÔNG BÁO ĐIỆN THOẠI (Web Push mặc định qua qlda-push)
     Mặc định bật: lần chạm đầu trên máy sẽ hỏi quyền thông báo gốc, không hiện banner.
     Lịch 07:45 và 16:45 (Thứ 2 – Thứ 7) do pg_cron trên Supabase gửi tự động.
     Khi app đang mở, máy cũng tự nhắc trong app đúng hai mốc đó.
     ===================================================================== */
  var PUSH_API = 'https://fkccxzworbmxonqtqnnl.supabase.co/functions/v1/qlda-push';
  var DEFAULT_VAPID = 'BBmVjIB2_YFZohtVP7EZzfksGxw4-5O0Bl3tFtraQJg40UVtHZOFiRk8_Ga0bTJR-YA7XbTkx9c6N02d5vdzC4s';
  var PUSH = { vapid: DEFAULT_VAPID, st: '', endpoint: '' };
  function pushOk() { return 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window; }
  function standalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - String(base64String || '').length % 4) % 4);
    var base64 = (String(base64String || '') + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }
  function pushOffKey() { return 'hp-push-off-' + ((A && A.user && A.user.uid) || ''); }
  function pushAckKey() { return 'hp-push-ack-' + ((A && A.user && A.user.uid) || ''); }
  function pushOptOut() { try { return localStorage.getItem(pushOffKey()) === '1'; } catch (e) { return false; } }
  function pushSetOptOut(on) { try { if (on) localStorage.setItem(pushOffKey(), '1'); else localStorage.removeItem(pushOffKey()); } catch (e) {} }
  function pushReadAck() { try { return JSON.parse(localStorage.getItem(pushAckKey()) || 'null'); } catch (e) { return null; } }
  function pushWriteAck(endpoint) { try { localStorage.setItem(pushAckKey(), JSON.stringify({ endpoint: String(endpoint || ''), t: Date.now(), ok: 1 })); } catch (e) {} }
  function pushClearAck() { try { localStorage.removeItem(pushAckKey()); } catch (e) {} }
  function pushUi() {
    try { pushBox(); } catch (e) {}
    try { if (hp() && hp().rSet) hp().rSet(); } catch (e) {}
  }
  async function pushApi(body) {
    var r = await fetch(PUSH_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    var j = {};
    try { j = await r.json(); } catch (e) { j = {}; }
    return j || {};
  }
  function pushKeySame(sub, vapid) {
    try {
      var cur = sub && sub.options && sub.options.applicationServerKey;
      if (!cur) return true;
      var a = new Uint8Array(cur), b = urlBase64ToUint8Array(vapid);
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    } catch (e) { return true; }
  }
  async function pushLoad() {
    PUSH.vapid = DEFAULT_VAPID;
    pushUi();
    try {
      var r = await fetch(PUSH_API, { cache: 'no-store' });
      var j = await r.json();
      if (j && j.vapidPublicKey) PUSH.vapid = String(j.vapidPublicKey);
    } catch (e) {}
    pushUi();
    pushAsk();
    if (pushOk() && Notification.permission === 'granted' && !pushOptOut()) pushEnsure();
    else pushAutoArm();
  }
  async function pushEnsure() {
    if (!pushOk() || !A || pushOptOut()) return false;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    var ack = pushReadAck();
    var ok = await pushToken(false);
    if (!ok) {
      pushClearAck();
      setTimeout(function () { if (Notification.permission === 'granted' && !pushOptOut()) pushToken(false); }, 1800);
      return false;
    }
    if (!ack || !ack.ok || (PUSH.endpoint && ack.endpoint && ack.endpoint !== PUSH.endpoint)) {
      try { await pushApi({ action: 'subscribe', uid: A.user.uid, ten: String((myInfo() && myInfo().ten) || '').slice(0, 80), ios: isIOS(), subscription: (await (await navigator.serviceWorker.ready).pushManager.getSubscription()).toJSON() }); } catch (e) {}
    }
    return true;
  }
  function pushAutoKey() { return 'hp-push-auto-' + ((A && A.user && A.user.uid) || ''); }
  function pushAutoArm() {
    if (!A || !pushOk() || pushOptOut()) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
    try { if (localStorage.getItem(pushAutoKey()) === '1') return; } catch (e) {}
    var done = false;
    var go = function () {
      if (done) return;
      done = true;
      try { document.removeEventListener('pointerdown', go, true); } catch (e) {}
      try { document.removeEventListener('click', go, true); } catch (e) {}
      try { localStorage.setItem(pushAutoKey(), '1'); } catch (e) {}
      pushToken(true);
    };
    document.addEventListener('pointerdown', go, { once: true, capture: true });
    document.addEventListener('click', go, { once: true, capture: true });
  }
  function pushState() {
    if (!PUSH.vapid) PUSH.vapid = DEFAULT_VAPID;
    if (isIOS() && !standalone()) return 'canthem';
    if (!pushOk()) return 'khonghotro';
    if (Notification.permission === 'denied') return 'tuchoi';
    if (PUSH.st === 'loi') return 'loi';
    if (Notification.permission === 'granted' && !pushOptOut() && (PUSH.st === 'ok' || PUSH.endpoint)) return 'bat';
    return 'chuabat';
  }
  function pushMsgOf(st) {
    return {
      canthem: 'Trên iPhone, ' + ((typeof addrNow === 'function' ? addrNow().xung : 'bạn') || 'bạn') + ' bấm Chia sẻ → Thêm vào Màn hình chính rồi mở từ biểu tượng app để bật thông báo.',
      khonghotro: 'Trình duyệt này chưa nhận được thông báo. Trên iPhone cần iOS 16.4 trở lên và mở app từ màn hình chính.',
      tuchoi: 'Máy đang chặn thông báo của app. Vào Cài đặt điện thoại > Thông báo > QLDA Hợp Phát, bật Cho phép thông báo, rồi mở lại app.',
      bat: 'Đã bật: điện thoại sẽ nhắc chấm công lúc 07:45 và 16:45 (Thứ 2 – Thứ 7), kể cả khi không mở app.',
      loi: 'Chưa đăng ký được máy này để nhận nhắc. Bạn bấm Bật nhắc lại sau ít phút.',
      chuabat: 'Bật để điện thoại nhắc chấm công lúc 07:45 và 16:45 (Thứ 2 – Thứ 7), kể cả khi không mở app.'
    }[st] || '';
  }
  function pushDeviceMsg(st) {
    if (st === 'canthem') return 'Trên iPhone, ' + ((addrNow().xung) || 'bạn') + ' bấm Chia sẻ → Thêm vào Màn hình chính rồi mở từ biểu tượng app để bật thông báo.';
    if (st === 'bat') return 'Thiết bị này đã bật nhận thông báo';
    if (st === 'tuchoi' || st === 'khonghotro' || st === 'loi') return pushMsgOf(st);
    return 'Bấm nút bên dưới để cho phép máy này nhận thông báo';
  }
  function pushSetHtml() {
    var st = A ? pushState() : 'chuabat';
    var btns = '';
    if (st === 'chuabat' || st === 'loi') btns = '<button type="button" class="btn neon sm" data-hpx="push-on">🔔 Bật nhắc trên máy này</button>';
    if (st === 'bat') btns = '<button type="button" class="btn neon sm" data-hpx="push-test">🧪 Thử thông báo</button><button type="button" class="btn line sm" data-hpx="push-off">Tắt trên máy này</button>';
    return '<section class="hpx-set"><h3>Nhắc chấm công trên điện thoại</h3>' +
      '<p class="mut sm" style="margin:0 0 8px">Đã bật mặc định · Tự chủ động nhắc chấm công lúc 07:45 và 16:45 (Thứ 2 – Thứ 7)</p>' +
      '<p class="mut sm" style="margin:0 0 8px">' + esc(pushDeviceMsg(st)) + '</p>' +
      (btns ? '<div class="seg">' + btns + '</div>' : '') + '</section>';
  }
  function pushBox() {
    var box = $('#cc-card'); if (!box || !A) return;
    var el = box.querySelector('.hpx-push'); if (!el) { el = document.createElement('div'); el.className = 'hpx-push'; box.appendChild(el); }
    var st = pushState();
    el.innerHTML = '<b>Nhắc chấm công trên điện thoại</b><p>' + esc(pushMsgOf(st)) + '</p>' +
      (st === 'chuabat' || st === 'loi' ? '<button type="button" class="btn neon sm" data-hpx="push-on">Bật nhắc</button>' : '') +
      (st === 'bat' ? '<button type="button" class="btn line sm hpx-light" data-hpx="push-test">Thử thông báo</button><button type="button" class="btn line sm hpx-light" data-hpx="push-off">Tắt trên máy này</button>' : '');
  }
  function pushAsk() {
    var d = $('#hpx-pask'); if (d) d.remove();
  }
  async function pushToken(ask) {
    if (!pushOk() || !A) return false;
    if (!PUSH.vapid) PUSH.vapid = DEFAULT_VAPID;
    try {
      if (ask) { var perm = await Notification.requestPermission(); if (perm !== 'granted') { PUSH.st = ''; pushUi(); return false; } }
      if (Notification.permission !== 'granted') return false;
      if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' });
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription();
      if (sub && !pushKeySame(sub, PUSH.vapid)) { try { await sub.unsubscribe(); } catch (e) {} sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(PUSH.vapid) });
      PUSH.endpoint = sub.endpoint;
      var info = myInfo();
      var ten = String(info.ten || '').trim();
      if (!ten || ten.indexOf('@') >= 0) {
        try {
          var h = hp();
          var pid = h && h.myPid && h.myPid();
          if (pid && h.pname) ten = String(h.pname(pid) || ten);
        } catch (e2) {}
      }
      var saved = await pushApi({ action: 'subscribe', uid: A.user.uid, ten: String(ten || info.ten || '').slice(0, 80), ios: isIOS(), subscription: sub.toJSON() });
      if (!saved || saved.ok === false) throw new Error('subscribe');
      pushSetOptOut(false);
      pushWriteAck(sub.endpoint);
      PUSH.st = 'ok'; pushUi(); return true;
    } catch (e) { PUSH.st = 'loi'; pushClearAck(); pushUi(); return false; }
  }
  async function pushOn() {
    pushAsk();
    pushSetOptOut(false);
    var ok = await pushToken(true);
    if (ok) { toast('Đã bật nhắc chấm công lúc 07:45 và 16:45'); pushTest(); }
    else if (Notification.permission === 'denied') toast(pushMsgOf('tuchoi'));
  }
  async function pushOff() {
    var endpoint = PUSH.endpoint || '';
    try {
      var reg = await navigator.serviceWorker.getRegistration();
      var sub = reg && await reg.pushManager.getSubscription();
      if (sub) { endpoint = sub.endpoint || endpoint; try { await sub.unsubscribe(); } catch (e) {} }
    } catch (e) {}
    try { if (endpoint) await pushApi({ action: 'unsubscribe', endpoint: endpoint }); } catch (e) {}
    PUSH.endpoint = ''; PUSH.st = '';
    pushClearAck();
    pushSetOptOut(true);
    pushUi();
    toast('Đã tắt nhắc trên máy này');
  }
  async function pushLocalNote() {
    try {
      var reg = await navigator.serviceWorker.getRegistration() || await navigator.serviceWorker.ready;
      var Aaddr = addrNow();
      if (reg) await reg.showNotification('QLDA Hợp Phát', { body: 'Đến giờ chấm công rồi nhé, ' + (Aaddr.goi || 'bạn') + '!', icon: 'app-icons/icon-192.png', badge: 'app-icons/icon-192.png', tag: 'qlda-cc' });
    } catch (e) {}
  }
  async function pushTest() {
    try {
      if (PUSH.endpoint && A && A.user) {
        var j = await pushApi({ action: 'test', uid: A.user.uid, endpoint: PUSH.endpoint });
        if (j && j.ok) { toast('Đã gửi thông báo thử về máy!'); return; }
      }
    } catch (e) {}
    await pushLocalNote();
  }

  /* Nhắc trong app lúc 07:45 và 16:45, mặc định bật. Tắt bằng localStorage hp-cc-remind-off = 1. */
  var CC_REMIND = { timer: null, last: null, now: null, rec: null };
  function ccRemindOff() { try { return localStorage.getItem('hp-cc-remind-off') === '1'; } catch (e) { return false; } }
  function ccRemindDow(d) {
    var n = vnParts(d).ngay;
    return new Date(n + 'T12:00:00+07:00').getUTCDay();
  }
  function ccRemindMark(today, slot) { return 'hp-ccrem-' + today + '-' + slot; }
  function ccRemindMarked(today, slot) { try { return localStorage.getItem(ccRemindMark(today, slot)) === '1'; } catch (e) { return false; } }
  function ccRemindSetMark(today, slot) { try { localStorage.setItem(ccRemindMark(today, slot), '1'); } catch (e) {} }
  async function ccRemindHas(loai, today) {
    if (CC_REMIND.rec) return loai === 'vao' ? !!CC_REMIND.rec.vao : !!CC_REMIND.rec.ra;
    var uid = A && A.user && A.user.uid; if (!uid) return false;
    if (CCMINE.has(today + '_' + uid + '_' + loai)) return true;
    try {
      var s = await db().collection('chamcong').doc(today + '_' + uid + '_' + loai).get();
      return !!(s && s.exists);
    } catch (e) { return false; }
  }
  function ccRemindSpeak(text) {
    try { if (window.HPVoice && !HPVoice.muted()) HPVoice.speak(text); } catch (e) {}
  }
  async function ccRemindTick(opt) {
    opt = opt || {};
    var now = opt.now || CC_REMIND.now || new Date();
    if (!(now instanceof Date)) now = new Date(now);
    var out = { fired: '', skipped: '', today: '', min: 0, dow: 0 };
    CC_REMIND.last = out;
    if (!A || !A.user) { out.skipped = 'login'; return out; }
    if (ccRemindOff()) { out.skipped = 'off'; return out; }
    var p = vnParts(now), today = p.ngay, min = p.min, dow = ccRemindDow(now);
    out.today = today; out.min = min; out.dow = dow;
    if (!(dow >= 1 && dow <= 6)) { out.skipped = 'sunday'; return out; }
    var sang = min >= (7 * 60 + 45) && min <= (8 * 60 + 15);
    var chieu = min >= (16 * 60 + 45) && min <= (17 * 60 + 15);
    if (sang) {
      if (ccRemindMarked(today, 'sang')) { out.skipped = 'marked-sang'; return out; }
      if (await ccRemindHas('vao', today)) { out.skipped = 'vao'; return out; }
      ccRemindSetMark(today, 'sang');
      var sangA = addrNow();
      toast('⏰ Đến giờ chấm công sáng (07:45) rồi ạ, ' + (sangA.goi || 'bạn') + '!');
      ccRemindSpeak('Đã đến 7 giờ 45 phút, mời ' + (sangA.xung || 'bạn') + ' chấm công vào ca nhé.');
      out.fired = 'sang';
      return out;
    }
    if (chieu) {
      if (ccRemindMarked(today, 'chieu')) { out.skipped = 'marked-chieu'; return out; }
      if (await ccRemindHas('ra', today)) { out.skipped = 'ra'; return out; }
      ccRemindSetMark(today, 'chieu');
      var chieuA = addrNow();
      toast('⏰ Đến giờ chấm công chiều (16:45) rồi ạ, ' + (chieuA.goi || 'bạn') + '!');
      ccRemindSpeak('Đã đến 16 giờ 45 phút, mời ' + (chieuA.xung || 'bạn') + ' chấm công ra ca nhé.');
      out.fired = 'chieu';
      return out;
    }
    out.skipped = 'window';
    return out;
  }
  function ccRemindStart() {
    if (CC_REMIND.timer) return;
    ccRemindTick();
    CC_REMIND.timer = setInterval(function () { ccRemindTick(); }, 60000);
  }
  window.__HP_TEST_CC_REMIND = {
    tick: ccRemindTick,
    start: ccRemindStart,
    last: function () { return CC_REMIND.last; },
    setNow: function (d) { CC_REMIND.now = d ? new Date(d) : null; },
    setRec: function (rec) { CC_REMIND.rec = rec || null; },
    setUser: function (a) { A = a; },
    loadPush: function () { return pushLoad(); },
    ask: pushAsk,
    autoArm: pushAutoArm
  };

  /* Việc mới: chuông kiểu Zalo + thẻ nổi khi đang mở app */
  var TASK_ALERT = { ctx: null, osc: [], hideTimer: 0, lastId: '', banner: null };
  function taskSoundMuted() {
    try { if (window.HPVoice && HPVoice.muted && HPVoice.muted()) return true; } catch (e) {}
    try { if (localStorage.getItem('kvvoice') === '0') return true; } catch (e2) {}
    try { if (localStorage.getItem('hp-vmute') === '1') return true; } catch (e3) {}
    return false;
  }
  function stopTaskChime() {
    try {
      (TASK_ALERT.osc || []).forEach(function (n) { try { n.stop(); } catch (e) {} try { n.disconnect(); } catch (e2) {} });
    } catch (e3) {}
    TASK_ALERT.osc = [];
    try { if (TASK_ALERT.ctx && TASK_ALERT.ctx.state === 'running') TASK_ALERT.ctx.suspend(); } catch (e4) {}
  }
  function playTaskChime() {
    if (taskSoundMuted()) return false;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!TASK_ALERT.ctx) TASK_ALERT.ctx = new AC();
      var ctx = TASK_ALERT.ctx;
      try {
        (TASK_ALERT.osc || []).forEach(function (n) { try { n.stop(); } catch (e) {} });
      } catch (e0) {}
      TASK_ALERT.osc = [];
      if (ctx.state === 'suspended') ctx.resume();
      function tone(freq, t0, dur) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + dur + 0.02);
        TASK_ALERT.osc.push(o);
      }
      var now = ctx.currentTime;
      tone(880, now, 0.16);
      tone(1318, now + 0.18, 0.22);
      TASK_ALERT.played = Date.now();
      return true;
    } catch (e) { return false; }
  }
  function hideTaskBanner() {
    var el = TASK_ALERT.banner || document.getElementById('hp-task-banner');
    if (el) el.hidden = true;
    if (TASK_ALERT.hideTimer) { clearTimeout(TASK_ALERT.hideTimer); TASK_ALERT.hideTimer = 0; }
  }
  function ensureTaskBanner() {
    injectTaskCss();
    var el = document.getElementById('hp-task-banner');
    if (el) { TASK_ALERT.banner = el; return el; }
    el = document.createElement('div');
    el.id = 'hp-task-banner';
    el.hidden = true;
    el.setAttribute('role', 'status');
    el.innerHTML = '<div class="hp-tb-in"><div class="hp-tb-txt"><b id="hp-tb-from">🔔 Việc mới</b><span id="hp-tb-title"></span><small id="hp-tb-han"></small></div><div class="hp-tb-act"><button type="button" id="hp-tb-open">Xem ngay</button><button type="button" id="hp-tb-x" aria-label="Đóng">×</button></div></div>';
    document.body.appendChild(el);
    el.querySelector('#hp-tb-x').onclick = function (e) { e.preventDefault(); hideTaskBanner(); };
    el.querySelector('#hp-tb-open').onclick = function (e) {
      e.preventDefault();
      var id = el.getAttribute('data-task') || '';
      hideTaskBanner();
      if (id) location.hash = '#viec=' + id;
      try { window.__HP && window.__HP.openTaskHash && window.__HP.openTaskHash(); } catch (err) {}
    };
    TASK_ALERT.banner = el;
    return el;
  }
  function showTaskBanner(info) {
    info = info || {};
    var el = ensureTaskBanner();
    var from = info.fromName || info.from || 'Quản trị';
    el.querySelector('#hp-tb-from').textContent = '🔔 Việc mới từ ' + from;
    el.querySelector('#hp-tb-title').textContent = info.title || info.noiDung || 'Bạn vừa được giao việc mới';
    el.querySelector('#hp-tb-han').textContent = info.deadline || info.han ? ('Hạn nộp: ' + (info.deadline || info.han)) : '';
    el.setAttribute('data-task', info.taskId || info.id || '');
    el.hidden = false;
    el.classList.remove('out');
    void el.offsetWidth;
    el.classList.add('in');
    if (TASK_ALERT.hideTimer) clearTimeout(TASK_ALERT.hideTimer);
    TASK_ALERT.hideTimer = setTimeout(hideTaskBanner, 9000);
    TASK_ALERT.lastId = info.taskId || info.id || '';
  }
  function onNewTask(ev) {
    ev = ev || {};
    var t = ev.task || ev;
    var id = ev.id || t.taskId || t.id || '';
    if (id && TASK_ALERT.lastId === id && TASK_ALERT.banner && !TASK_ALERT.banner.hidden) return;
    var from = t.fromName || t.giaoBoi || '';
    try {
      var h = hp();
      if (!from || from === 'anh' || from === 'sep') from = 'Gia Ân';
      else if (h && h.pname && h.S && h.S.pp && h.S.pp.has(from)) from = h.pname(from);
    } catch (e) {}
    playTaskChime();
    showTaskBanner({
      taskId: id,
      title: t.noiDung || t.title || '',
      deadline: t.han || t.deadline || '',
      fromName: from
    });
  }
  function injectTaskCss() {
    if (document.getElementById('hp-task-css')) return;
    var css = document.createElement('style');
    css.id = 'hp-task-css';
    css.textContent = '#hp-task-banner{position:fixed;left:max(10px,env(safe-area-inset-left,0px));right:max(10px,env(safe-area-inset-right,0px));top:max(10px,env(safe-area-inset-top,0px));z-index:220;display:flex;justify-content:center;pointer-events:none}#hp-task-banner[hidden]{display:none!important}#hp-task-banner .hp-tb-in{pointer-events:auto;display:flex;gap:10px;align-items:center;width:min(560px,100%);padding:12px 12px 12px 14px;border-radius:16px;background:#0b3a31;color:#fff;box-shadow:0 12px 32px rgba(0,0,0,.28);transform:translateY(-120%);transition:transform .28s ease}#hp-task-banner.in .hp-tb-in{transform:translateY(0)}#hp-task-banner .hp-tb-txt{flex:1;min-width:0}#hp-task-banner b{display:block;font-size:13px;color:#c8f169}#hp-task-banner span{display:block;font-size:15px;font-weight:700;margin-top:2px}#hp-task-banner small{display:block;margin-top:2px;color:#e6f5c8;font-size:12.5px}#hp-task-banner button{min-height:36px;border:0;border-radius:999px;padding:0 12px;font:700 13px Inter,system-ui,sans-serif}#hp-tb-open{background:#c8f169;color:#0b3a31}#hp-tb-x{background:transparent;color:#fff;font-size:22px;padding:0 8px}';
    document.head.appendChild(css);
  }
  async function pushResubIfNamed() {
    try {
      if (!A || !A.user) return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || pushOptOut()) return;
      await pushEnsure();
    } catch (e) {}
  }

  async function boot() {
    try { if (window.__fbMembers) A = await window.__fbMembers(); } catch (e) {}
    if (!A) return;
    var tries = 0; while (!hp() && tries++ < 100) await new Promise(function (r) { setTimeout(r, 100); });
    if (AIC == null) await loadAic();
    if (A.admin && CFG == null) await loadCfg();
    if (hp() && hp().S && !hp().S.ai) applyAi();
    setTimeout(function () { try { if (hp() && hp().S && !hp().S.ai) applyAi(); } catch (e) {} }, 1200);
    setTimeout(function () { try { if (hp() && hp().S && !hp().S.ai) applyAi(); } catch (e) {} }, 4000);
    try { if (window.__HP && window.__HP.lawFetch) window.__HP.lawFetch(false); } catch (e) {}
    injectTaskCss();
    ccLoad();
    pushLoad();
    ccRemindStart();
    setTimeout(pushResubIfNamed, 2500);
    setTimeout(pushResubIfNamed, 8000);
    try { window.addEventListener('hp-auth-ready', function () { setTimeout(pushResubIfNamed, 800); try { window.__HP && window.__HP.kvSyncHome && window.__HP.kvSyncHome(); } catch (e) {} }); } catch (e) {}
    try { document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') setTimeout(pushResubIfNamed, 400); }); } catch (e) {}
    try { window.addEventListener('pageshow', function () { setTimeout(pushResubIfNamed, 500); }); } catch (e) {}
  }

  window.HPX = { setHtml: setHtml, sampleFor: sampleFor, ccCard: ccCard, nkHtml: nkHtml, builtinAi: BUILTIN_AI, builtinTest: builtinTest, onNewTask: onNewTask, notifyTask: onNewTask, playTaskChime: playTaskChime, stopTaskChime: stopTaskChime, showTaskBanner: showTaskBanner, hideTaskBanner: hideTaskBanner, taskSoundMuted: taskSoundMuted, pushEnsure: pushEnsure, pushResub: pushResubIfNamed, _mg: { open: mgOpen, go: mgGo }, _xl: { read: xlRead, parse: xlParse, rows: function () { return XL.rows; }, give: xlGive, template: xlTemplate, exp: xlExport }, _t: { dist: dist, vnParts: vnParts, makeAi: makeAi, punch: punch, setA: function (a) { A = a; }, setCfg: function (c) { CFG = c; } }, _upd: { isBusy: isBusy, wantUpdate: wantUpdate, tryApply: tryApply, pending: function () { return PEND; }, reloading: function () { return RELOADING; }, check: checkVersion } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(); swWatch(); }); else { boot(); swWatch(); }
})();
