/* QLDA Hợp Phát – bản độc lập: phần bổ sung
   1) Trợ lý AI Claude bằng khóa riêng của quản trị (cổng nạp khóa trong Cài đặt).
   2) Báo "Có bản mới, chạm để cập nhật".
   3) Chấm công vào/ra theo vị trí công ty, bảng tháng, xuất CSV.
   Khóa Claude không bao giờ nằm trong mã này: quản trị dán trong Cài đặt, lưu ở Firestore secret/claude (chỉ quản trị đọc/ghi). */
(function () {
  'use strict';
  var API = 'https://api.anthropic.com/v1/messages';
  var MODELS = 'https://api.anthropic.com/v1/models?limit=1';
  var DEF_MODEL = 'claude-sonnet-5-5';
  var DEF_LIMIT = 60;
  var TZ = 'Asia/Ho_Chi_Minh';
  // Tọa độ gần đúng của 275B Phạm Ngũ Lão (lấy theo số 275E sát vách). Quản trị chỉnh lại trong Cài đặt.
  var DEF_CC = { lat: 10.76778, lng: 106.69172, banKinh: 100, gioVao: '08:00', gioRa: '17:00', choTre: 5, diaChi: '275B Phạm Ngũ Lão, P. Bến Thành, TP.HCM' };

  var H = null;            // các hàm của app, lấy từ window.__HP
  var A = null;            // { fb, user, admin, email }
  var CFG = null;          // cấu hình khóa Claude (chỉ quản trị)
  var USE_FB = true;       // dùng cơ chế dự phòng của máy chủ Claude
  var CC = Object.assign({}, DEF_CC), CCMINE = new Map(), CCSUB = null, CCAUTO = false;
  var UPD = { v: null, show: false }, CCLAST = '';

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
  function usageRef() { return db().collection('secret').doc('use-' + vnParts().ngay.replace(/-/g, '')); }
  async function usedToday() { try { var s = await usageRef().get(); return s.exists ? (+s.data().n || 0) : 0; } catch (e) { return 0; } }
  async function takeTurn() {
    var lim = +CFG.limit || DEF_LIMIT, n = await usedToday();
    if (n >= lim) throw err('Hôm nay trợ lý đã dùng hết ' + lim + ' lượt theo giới hạn anh đặt. Anh tăng giới hạn trong Cài đặt hoặc dùng lại vào ngày mai.');
    await usageRef().set({ n: FV().increment(1), ngay: vnParts().ngay }, { merge: true });
  }

  async function callApi(body) {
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
  function apiErr(st, m) {
    if (st === 401 || st === 403) return err('Khóa Claude không đúng hoặc đã bị thu hồi. Anh vào Cài đặt kiểm tra lại khóa.');
    if (st === 429) return err('Claude đang giới hạn tốc độ vì gọi nhiều quá, anh thử lại sau ít phút.', 'rate_limited');
    if (/credit|balance|billing/i.test(m)) return err('Tài khoản Claude của anh đã hết tiền nạp hoặc chạm hạn mức chi tiêu. Anh kiểm tra trong trang quản lý Claude Console.');
    if (st === 404 && /model/i.test(m)) return err('Mã model trong Cài đặt không đúng. Anh để trống ô model để dùng mặc định.');
    if (st >= 500) return err('Máy chủ Claude đang bận, anh thử lại sau ít phút.');
    return err('Claude chưa trả lời được (lỗi ' + st + ').');
  }
  function textOf(j) { return (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('').trim(); }
  function checkStop(j) { if (j.stop_reason === 'refusal') throw err('Trợ lý không thực hiện yêu cầu này. Anh thử diễn đạt lại.'); }

  var SYS = 'Bạn là trợ lý AI trong app quản lý dự án của Công ty CP Tư vấn Thiết kế Đầu tư Xây dựng Hợp Phát (HP). Luôn trả lời bằng tiếng Việt, gọi quản trị là anh Gia Ân. Chỉ dùng dữ liệu app cung cấp, không bịa số liệu, ngày hay việc.';

  function makeAi() {
    var ai = async function (prompt, o) {
      o = o || {};
      var tools = Array.isArray(o.tools) ? o.tools : [];
      var defs = tools.map(function (t) { return { name: t.name, description: t.description || '', input_schema: t.inputSchema || t.input_schema || { type: 'object', properties: {} } }; });
      var msgs = [{ role: 'user', content: String(prompt) }], j = null;
      for (var round = 0; round < 5; round++) {
        var body = { max_tokens: 8000, system: SYS, messages: msgs, output_config: { effort: tools.length ? 'low' : 'medium' } };
        if (defs.length) body.tools = defs;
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
      var j = await callApi({ max_tokens: 12000, system: SYS + ' Trả lời CHỈ bằng một đối tượng JSON hợp lệ đúng cấu trúc được yêu cầu, không thêm chữ nào khác, không bọc trong dấu ```.', messages: [{ role: 'user', content: String(prompt) }], output_config: { effort: 'medium' } });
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
    h.S.ai = (A && A.admin && hasKey()) ? makeAi() : null;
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
    if (!a.admin) return null;
    await loadCfg();
    return hasKey() ? makeAi() : null;
  }

  /* =====================================================================
     2) BÁO BẢN MỚI
     ===================================================================== */
  function updBar(on) {
    var el = $('#hpx-upd');
    if (!on) { if (el) el.remove(); return; }
    if (el) return;
    el = document.createElement('button');
    el.id = 'hpx-upd'; el.type = 'button';
    el.textContent = 'Có bản mới, chạm để cập nhật';
    el.onclick = doUpdate;
    document.body.appendChild(el);
  }
  async function doUpdate() {
    var el = $('#hpx-upd'); if (el) el.textContent = 'Đang cập nhật…';
    try {
      var reg = await navigator.serviceWorker.getRegistration();
      if (reg) { await reg.update().catch(function () {}); if (reg.waiting) { reg.waiting.postMessage({ kind: 'skip' }); setTimeout(function () { location.reload(); }, 1500); return; } }
    } catch (e) {}
    location.reload();
  }
  async function checkVersion(manual) {
    try {
      var r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      var v = (await r.json()).v;
      if (UPD.v == null) { UPD.v = v; if (manual) toast('App đang ở bản mới nhất (' + v + ').'); return; }
      if (v !== UPD.v) { updBar(true); return; }
      if (manual) toast('App đang ở bản mới nhất (' + v + ').');
    } catch (e) { if (manual) toast('Chưa kiểm tra được bản mới, anh kiểm tra mạng.'); }
    try { var reg = await navigator.serviceWorker.getRegistration(); if (reg) reg.update().catch(function () {}); } catch (e) {}
  }
  function swWatch() {
    checkVersion(false);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkVersion(false); });
    setInterval(function () { checkVersion(false); }, 30 * 60 * 1000);
    if (!('serviceWorker' in navigator)) return;
    var hadCtl = !!navigator.serviceWorker.controller, reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadCtl && !reloading) { reloading = true; location.reload(); } });
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg) return;
      if (reg.waiting && navigator.serviceWorker.controller) updBar(true);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) updBar(true); });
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
    return { uid: A.user.uid, email: A.email, pid: pid || '', ten: ten || A.email };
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
  function recNote(r) {
    if (!r) return '';
    if (r.loai === 'vao') return r.lech > 0 ? 'trễ ' + r.lech + ' phút' : 'đúng giờ';
    return r.lech > 0 ? 'về sớm ' + r.lech + ' phút' : 'đủ giờ';
  }
  function ccCard() {
    var box = $('#cc-card'); if (!box || !A) return;
    var n = vnParts().ngay, uid = A.user.uid;
    var v = CCMINE.get(n + '_' + uid + '_vao'), r = CCMINE.get(n + '_' + uid + '_ra');
    box.innerHTML = '<div class="hpx-cc"><div class="hpx-cc-h"><b>Chấm công hôm nay</b><span>' + wd(n) + ', ' + fdv(n) + '</span></div>' +
      '<div class="hpx-cc-s"><span>Vào: <b>' + (v ? esc(recGio(v)) + '</b> · ' + esc(recNote(v)) : 'chưa</b>') + '</span><span>Ra: <b>' + (r ? esc(recGio(r)) + '</b> · ' + esc(recNote(r)) : 'chưa</b>') + '</span></div>' +
      '<div class="hpx-cc-b"><button type="button" class="btn neon sm" data-hpx="cc-vao"' + (v ? ' disabled' : '') + '>Chấm công vào</button><button type="button" class="btn neon sm" data-hpx="cc-ra">Chấm công ra</button><button type="button" class="btn line sm hpx-light" data-hpx="cc-bang">Bảng chấm công</button></div>' +
      '<p class="hpx-cc-n" id="hpx-cc-msg">' + esc(CCLAST || 'App chỉ lấy vị trí một lần lúc bạn bấm chấm công, không theo dõi liên tục và không lưu tọa độ của bạn, chỉ lưu khoảng cách tới công ty.') + '</p></div>';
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
    var lech = 0, mark = hm2min(loai === 'vao' ? CC.gioVao : CC.gioRa), cho = +CC.choTre || 0;
    if (mark != null) lech = loai === 'vao' ? Math.max(0, p.min - mark - cho) : Math.max(0, mark - p.min);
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
    G.forEach(function (x) { var s = sum.get(x.uid) || { ten: x.ten, ngay: 0, tre: 0, som: 0 }; s.ngay++; if (x.vao && x.vao.lech > 0) s.tre++; if (x.ra && x.ra.lech > 0) s.som++; sum.set(x.uid, s); });
    el.innerHTML = '<div class="box hpx-tb"><div class="sh-top"><h2>Bảng chấm công</h2><span class="sp"></span><button class="btn line sm" data-hpx="cc-x">Đóng</button></div>' +
      '<div class="hpx-row"><label>Tháng <input type="month" id="hpx-m" value="' + esc(TB.m) + '"></label>' +
      (A.admin ? '<label>Người <select id="hpx-who"><option value="all">Cả đội</option>' + Array.from(people.entries()).map(function (e) { return '<option value="' + esc(e[0]) + '"' + (TB.who === e[0] ? ' selected' : '') + '>' + esc(e[1]) + '</option>'; }).join('') + '</select></label>' : '') +
      '<button class="btn sm" data-hpx="cc-csv"' + (G.length ? '' : ' disabled') + '>Xuất CSV</button></div>' +
      (sum.size ? '<ul class="hpx-sum">' + Array.from(sum.values()).map(function (s) { return '<li><b>' + esc(s.ten) + '</b>: ' + s.ngay + ' ngày công, trễ ' + s.tre + ' lần, về sớm ' + s.som + ' lần</li>'; }).join('') + '</ul>' : '') +
      '<div class="hpx-tw"><table class="hpx-t"><thead><tr><th>Ngày</th>' + (A.admin ? '<th>Người</th>' : '') + '<th>Vào</th><th>Ra</th><th>Giờ</th></tr></thead><tbody>' +
      (G.length ? G.map(function (x) {
        return '<tr><td>' + wd(x.ngay) + ' ' + fdv(x.ngay) + '</td>' + (A.admin ? '<td>' + esc(x.ten) + '</td>' : '') +
          '<td>' + (x.vao ? esc(recGio(x.vao)) + '<small class="' + (x.vao.lech > 0 ? 'hpx-bad' : '') + '">' + esc(recNote(x.vao)) + '</small>' : '–') + '</td>' +
          '<td>' + (x.ra ? esc(recGio(x.ra)) + '<small class="' + (x.ra.lech > 0 ? 'hpx-bad' : '') + '">' + esc(recNote(x.ra)) + '</small>' : '–') + '</td><td>' + hours(x) + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="mut">Chưa có lượt chấm công nào trong tháng này.</td></tr>') +
      '</tbody></table></div><p class="mut sm">Giờ làm: vào ' + esc(CC.gioVao) + ', ra ' + esc(CC.gioRa) + ', cho phép trễ ' + (+CC.choTre || 0) + ' phút. Chỉ ghi nhận khi ở trong bán kính ' + (+CC.banKinh || 100) + ' m quanh công ty.' + (A.admin ? '' : ' Bạn chỉ xem được giờ công của mình.') + '</p></div>';
  }
  function csv() {
    var G = grouped(), q = function (s) { s = String(s == null ? '' : s); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var L = [['Ngày', 'Người', 'Email', 'Giờ vào', 'Ghi chú vào', 'Cách công ty lúc vào (m)', 'Giờ ra', 'Ghi chú ra', 'Cách công ty lúc ra (m)', 'Số giờ'].map(q).join(',')];
    G.forEach(function (x) {
      L.push([x.ngay, x.ten, (x.vao || x.ra || {}).email, x.vao ? recGio(x.vao) : '', recNote(x.vao), x.vao ? x.vao.kc : '', x.ra ? recGio(x.ra) : '', recNote(x.ra), x.ra ? x.ra.kc : '', hours(x)].map(q).join(','));
    });
    var blob = new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'cham-cong-' + TB.m + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  /* =====================================================================
     CÀI ĐẶT (chèn vào hộp Cài đặt của app)
     ===================================================================== */
  var SETINFO = { used: null };
  function setHtml() {
    if (!A) return '';
    var ver = '<section><h3>Cập nhật app</h3><p class="mut sm" style="margin:0 0 8px">Khi có bản mới, app hiện dòng "Có bản mới, chạm để cập nhật" ở cuối màn hình. Bản hiện tại: ' + esc(UPD.v || 'chưa rõ') + '.</p><div class="seg"><button data-hpx="upd-check">Kiểm tra bản mới</button></div></section>';
    if (!A.admin) return '<section><h3>Trợ lý AI</h3><p class="mut sm" style="margin:0">Trợ lý AI Claude chỉ chạy trên máy anh Gia Ân để giữ an toàn cho khóa. Trên máy bạn, Kiến Vàng vẫn giao và ghi việc theo cách cục bộ.</p></section>' + ver;
    var k = hasKey(), lim = (CFG && +CFG.limit) || DEF_LIMIT, model = (CFG && CFG.model) || '';
    var ai = '<section class="hpx-set"><h3>Trợ lý AI Claude</h3>' +
      '<p class="mut sm" style="margin:0 0 8px">' + (k ? 'Đang bật · khóa kết thúc bằng …' + esc(CFG.key.slice(-4)) + ' · hôm nay đã dùng <span id="hpx-used">' + (SETINFO.used == null ? '…' : SETINFO.used) + '</span>/' + lim + ' lượt.' : 'Chưa có khóa. Trợ lý AI đang tắt, Kiến Vàng dùng cách cục bộ.') + '</p>' +
      '<label class="hpx-f">Khóa Claude (bắt đầu bằng sk-ant-)<input type="password" id="hpx-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (k ? 'Dán khóa mới để thay' : 'Dán khóa vào đây') + '"></label>' +
      '<label class="hpx-f">Giới hạn lượt gọi mỗi ngày<input type="number" id="hpx-lim" min="1" max="2000" value="' + lim + '"></label>' +
      '<details class="hpx-f"><summary>Nâng cao</summary><label class="hpx-f">Mã model (để trống là dùng Claude Sonnet mới nhất)<input id="hpx-model" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(model) + '" placeholder="' + DEF_MODEL + '"></label></details>' +
      '<div class="seg"><button data-hpx="key-save">Lưu</button><button data-hpx="key-test">Kiểm tra khóa</button>' + (k ? '<button data-hpx="key-del">Xóa khóa</button>' : '') + '</div>' +
      '<p class="mut sm" id="hpx-key-msg" style="margin:0">Khóa chỉ lưu trong kho dữ liệu riêng của quản trị, không nằm trong mã app, chỉ máy anh dùng. Mỗi lượt gọi tính tiền vào tài khoản Claude của anh; anh nên đặt hạn mức chi tiêu hằng tháng trong Claude Console.</p></section>';
    var cc = '<section class="hpx-set"><h3>Chấm công</h3>' +
      '<div class="hpx-g2"><label class="hpx-f">Vĩ độ<input id="hpx-lat" inputmode="decimal" value="' + esc(CC.lat) + '"></label><label class="hpx-f">Kinh độ<input id="hpx-lng" inputmode="decimal" value="' + esc(CC.lng) + '"></label>' +
      '<label class="hpx-f">Bán kính (m)<input id="hpx-r" type="number" min="20" max="2000" value="' + esc(CC.banKinh) + '"></label><label class="hpx-f">Cho phép trễ (phút)<input id="hpx-tre" type="number" min="0" max="120" value="' + esc(CC.choTre) + '"></label>' +
      '<label class="hpx-f">Giờ vào<input id="hpx-gv" type="time" value="' + esc(CC.gioVao) + '"></label><label class="hpx-f">Giờ ra<input id="hpx-gr" type="time" value="' + esc(CC.gioRa) + '"></label></div>' +
      '<div class="seg"><button data-hpx="cc-here">Lấy vị trí hiện tại làm tâm</button><button data-hpx="cc-save">Lưu cài đặt chấm công</button></div>' +
      '<p class="mut sm" id="hpx-cc-set-msg" style="margin:0">Tâm mặc định lấy theo bản đồ địa chỉ 275E Phạm Ngũ Lão sát vách. Khi anh đang ở công ty, bấm "Lấy vị trí hiện tại làm tâm" rồi Lưu để chính xác hơn.</p></section>';
    if (SETINFO.used == null && k) usedToday().then(function (n) { SETINFO.used = n; var m = $('#hpx-used'); if (m) m.textContent = n; });
    return ai + cc + ver;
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
    var lat = parseFloat($('#hpx-lat').value), lng = parseFloat($('#hpx-lng').value), r = parseInt($('#hpx-r').value, 10), tre = parseInt($('#hpx-tre').value, 10) || 0, gv = $('#hpx-gv').value, gr = $('#hpx-gr').value;
    if (!(lat > 8 && lat < 24 && lng > 102 && lng < 110)) { setMsg('#hpx-cc-set-msg', 'Tọa độ chưa đúng (phải nằm trong Việt Nam).'); return; }
    if (!(r >= 20 && r <= 2000)) { setMsg('#hpx-cc-set-msg', 'Bán kính từ 20 đến 2000 m.'); return; }
    if (hm2min(gv) == null || hm2min(gr) == null) { setMsg('#hpx-cc-set-msg', 'Anh nhập giờ vào và giờ ra.'); return; }
    var d = { lat: lat, lng: lng, banKinh: r, choTre: Math.max(0, Math.min(120, tre)), gioVao: gv, gioRa: gr, diaChi: CC.diaChi || DEF_CC.diaChi };
    try { await db().collection('config').doc('chamcong').set(d); CC = Object.assign({}, DEF_CC, d); toast('Đã lưu cài đặt chấm công'); ccCard(); }
    catch (e) { setMsg('#hpx-cc-set-msg', 'Chưa lưu được. Anh kiểm tra đã dán luật bảo mật mới trong Firebase chưa.'); }
  }

  /* =====================================================================
     SỰ KIỆN, KHỞI ĐỘNG
     ===================================================================== */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-hpx]'); if (!b) { if (e.target && e.target.id === 'hpx-cc') e.target.hidden = true; return; }
    var k = b.getAttribute('data-hpx');
    if (k === 'cc-vao') punch('vao');
    else if (k === 'cc-ra') punch('ra');
    else if (k === 'cc-bang') ccOpen();
    else if (k === 'cc-x') $('#hpx-cc').hidden = true;
    else if (k === 'cc-csv') csv();
    else if (k === 'key-save') keySave();
    else if (k === 'key-test') keyTest();
    else if (k === 'key-del') keyDel();
    else if (k === 'cc-here') ccHere();
    else if (k === 'cc-save') ccSave();
    else if (k === 'upd-check') checkVersion(true);
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'hpx-m' && /^\d{4}-\d{2}$/.test(e.target.value)) { TB.m = e.target.value; ccFetch(); }
    else if (e.target.id === 'hpx-who') { TB.who = e.target.value; ccTable(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('#hpx-cc') && !$('#hpx-cc').hidden) $('#hpx-cc').hidden = true; });

  var css = document.createElement('style');
  css.textContent = [
    '#hpx-upd{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:120;min-height:48px;padding:0 20px;border:0;border-radius:999px;background:#c8f169;color:#00463c;font:700 15px Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,30,24,.35);max-width:calc(100vw - 32px)}',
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
    '.hpx-tw{overflow-x:auto}.hpx-t{width:100%;border-collapse:collapse;font-size:14px}.hpx-t th,.hpx-t td{border:1px solid var(--ln);padding:6px 8px;text-align:left;vertical-align:top}.hpx-t th{background:var(--pan)}.hpx-t small{display:block;color:var(--mut);font-size:12.5px}.hpx-t small.hpx-bad{color:var(--corT)}'
  ].join('\n');
  document.head.appendChild(css);

  async function boot() {
    try { if (window.__fbMembers) A = await window.__fbMembers(); } catch (e) {}
    if (!A) return;
    var tries = 0; while (!hp() && tries++ < 100) await new Promise(function (r) { setTimeout(r, 100); });
    if (A.admin && CFG == null) await loadCfg();
    if (hp() && hp().S && !hp().S.ai && A.admin && hasKey()) applyAi();
    ccLoad();
  }

  window.HPX = { setHtml: setHtml, sampleFor: sampleFor, ccCard: ccCard, _t: { dist: dist, vnParts: vnParts, makeAi: makeAi, punch: punch, setA: function (a) { A = a; }, setCfg: function (c) { CFG = c; } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(); swWatch(); }); else { boot(); swWatch(); }
})();
