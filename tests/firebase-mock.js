/* In-memory Firebase compat mock for Playwright. Role comes from window.__HP_TEST_ROLE. */
(function () {
  'use strict';
  var role = 'owner';
  try { role = String(window.__HP_TEST_ROLE || localStorage.getItem('hp-test-role') || 'owner'); } catch (e) {}
  var delayMs = 0;
  try { delayMs = +(window.__HP_TEST_DELAY_MS || localStorage.getItem('hp-test-delay') || 0) || 0; } catch (eD) { delayMs = 0; }
  function later(fn) { setTimeout(fn, delayMs); }

  var USERS = {
    owner: { uid: 'uid-owner', email: 'giaangroup@gmail.com', displayName: 'Gia Ân', emailVerified: true },
    thi: { uid: 'uid-thi', email: 'chau.thi.thi@hopphat.test', displayName: 'Châu Thi Thi', emailVerified: true },
    unclaimed: { uid: 'uid-new', email: 'moi.vao@hopphat.test', displayName: 'Người Mới', emailVerified: true }
  };
  var user = USERS[role] || USERS.owner;

  var store = {
    members: {},
    blocked: {},
    people: {
      'gia-an': { ten: 'Gia Ân', vaiTro: 'Chủ trì', thuTu: 1, uid: 'uid-owner', email: 'giaangroup@gmail.com' },
      'chau-thi-thi': { ten: 'Châu Thi Thi', vaiTro: 'Chuyên viên', thuTu: 5, uid: role === 'thi' ? 'uid-thi' : '', email: role === 'thi' ? 'chau.thi.thi@hopphat.test' : '', linhVat: 'buom' },
      'le-hang': { ten: 'Lê Hằng', vaiTro: 'Chuyên viên', thuTu: 6 },
      'ba-thuyen': { ten: 'Bá Thuyên', vaiTro: 'KTS', thuTu: 2 }
    },
    projects: {
      'pj-demo': { ten: 'Nhà phố mẫu', trangThai: 'Đang làm', thamGia: ['gia-an', 'chau-thi-thi'], chuTri: 'gia-an', goi: {} }
    },
    caps: { 'uid-owner': { r: 4 } },
    who: {},
    config: { chamcong: { lat: 10.76778, lng: 106.69172, banKinh: 100, gioVao: '08:00', gioRa: '17:00' }, ai: {} },
    lawNews: {},
    chat: {},
    kho: {},
    presence: {},
    rings: {},
    chamcong: {},
    files: {},
    secret: {},
    aiuse: {},
    push: {},
    nhatky: {},
    inbox: {}
  };
  store.members[user.email] = { email: user.email, uid: user.uid, ten: user.displayName, t: Date.now() };
  store.inbox[user.uid] = { tasks: {}, msgs: {} };
  store.inbox['uid-owner'] = store.inbox['uid-owner'] || { tasks: {}, msgs: {} };
  store.inbox['uid-thi'] = store.inbox['uid-thi'] || { tasks: {}, msgs: {} };
  store.inbox['cho'] = { tasks: {}, msgs: {} };
  if (role === 'thi') {
    store.who['uid-thi'] = { pid: 'chau-thi-thi' };
    store.inbox['uid-thi'].tasks['t-thi-1'] = { nguoi: 'chau-thi-thi', noiDung: 'Hoàn thiện hồ sơ PCCC', han: '2026-12-28', xong: false, pct: 40, tao: Date.now() };
  }
  if (role === 'owner') {
    store.who['uid-owner'] = { pid: 'gia-an' };
    store.inbox['uid-thi'].tasks['t-thi-1'] = { nguoi: 'chau-thi-thi', noiDung: 'Hoàn thiện hồ sơ PCCC', han: '2026-12-28', xong: false, pct: 40, tao: Date.now() };
  }

  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function pathGet(path) {
    var parts = path.split('/').filter(Boolean);
    var cur = store;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }
  function pathSet(path, val, merge) {
    var parts = path.split('/').filter(Boolean);
    var cur = store;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    var last = parts[parts.length - 1];
    if (val === null) { delete cur[last]; return; }
    if (merge && cur[last] && typeof cur[last] === 'object') cur[last] = Object.assign({}, cur[last], val);
    else cur[last] = val;
  }

  var listeners = [];
  function notify(prefix) {
    listeners.forEach(function (L) {
      if (!prefix || L.path === prefix || L.path.indexOf(prefix) === 0 || prefix.indexOf(L.path) === 0) {
        try { L.fire(); } catch (e) {}
      }
    });
  }

  function snapDoc(id, data) {
    return {
      id: id,
      exists: data != null,
      data: function () { return data == null ? undefined : clone(data); },
      metadata: { fromCache: false }
    };
  }
  function snapQuery(path, docs) {
    var list = docs.map(function (d) { return snapDoc(d.id, d.data); });
    return {
      docs: list,
      empty: !list.length,
      size: list.length,
      metadata: { fromCache: false },
      forEach: function (fn) { list.forEach(fn); },
      docChanges: function () { return list.map(function (d) { return { type: 'added', doc: d }; }); }
    };
  }

  function collectionDocs(path) {
    var cur = pathGet(path) || {};
    return Object.keys(cur).filter(function (k) { return cur[k] && typeof cur[k] === 'object' && !Array.isArray(cur[k]); }).map(function (id) {
      return { id: id, data: cur[id] };
    });
  }

  function Query(path, filters, order, lim) {
    this.path = path;
    this.filters = filters || [];
    this.order = order || null;
    this.lim = lim || 0;
  }
  Query.prototype.where = function (field, op, value) {
    return new Query(this.path, this.filters.concat([{ field: field, op: op, value: value }]), this.order, this.lim);
  };
  Query.prototype.orderBy = function (field, dir) { return new Query(this.path, this.filters, { field: field, dir: dir }, this.lim); };
  Query.prototype.limit = function (n) { return new Query(this.path, this.filters, this.order, n); };
  Query.prototype._docs = function () {
    var docs = collectionDocs(this.path);
    var self = this;
    docs = docs.filter(function (d) {
      return self.filters.every(function (f) {
        var v = d.data ? d.data[f.field] : undefined;
        if (f.op === '==') return v === f.value;
        if (f.op === 'array-contains') return Array.isArray(v) && v.indexOf(f.value) !== -1;
        if (f.op === '>') return v > f.value;
        return true;
      });
    });
    if (this.order) {
      var f = this.order.field, dir = this.order.dir === 'desc' ? -1 : 1;
      docs.sort(function (a, b) { return ((a.data[f] || 0) - (b.data[f] || 0)) * dir; });
    }
    if (this.lim) docs = docs.slice(0, this.lim);
    return docs;
  };
  Query.prototype.get = function () {
    var docs = this._docs();
    return Promise.resolve(snapQuery(this.path, docs));
  };
  Query.prototype.onSnapshot = function (opt, next, err) {
    if (typeof opt === 'function') { err = next; next = opt; }
    var self = this;
    var fire = function () {
      try { next(snapQuery(self.path, self._docs())); } catch (e) { if (err) err(e); }
    };
    listeners.push({ path: this.path, fire: fire });
    later(fire);
    return function () { listeners = listeners.filter(function (L) { return L.fire !== fire; }); };
  };

  function Doc(path) { this.path = path; this.id = path.split('/').pop(); }
  Doc.prototype.get = function () {
    var data = pathGet(this.path);
    var exists = data != null && typeof data === 'object';
    return Promise.resolve(snapDoc(this.id, exists ? data : null));
  };
  Doc.prototype.set = function (val, opt) {
    pathSet(this.path, clone(val), opt && opt.merge);
    notify(this.path);
    notify(this.path.split('/').slice(0, -1).join('/'));
    return Promise.resolve();
  };
  Doc.prototype.update = function (val) { return this.set(val, { merge: true }); };
  Doc.prototype.delete = function () { pathSet(this.path, null); notify(this.path); return Promise.resolve(); };
  Doc.prototype.onSnapshot = function (opt, next, err) {
    if (typeof opt === 'function') { err = next; next = opt; }
    var self = this;
    var fire = function () {
      var data = pathGet(self.path);
      var exists = data != null && typeof data === 'object';
      try { next(snapDoc(self.id, exists ? data : null)); } catch (e) { if (err) err(e); }
    };
    listeners.push({ path: this.path, fire: fire });
    later(fire);
    return function () { listeners = listeners.filter(function (L) { return L.fire !== fire; }); };
  };
  Doc.prototype.collection = function (name) { return new Query(this.path + '/' + name); };

  function Collection(path) { Query.call(this, path); }
  Collection.prototype = Object.create(Query.prototype);
  Collection.prototype.doc = function (id) { return new Doc(this.path + '/' + (id || ('id' + Math.random().toString(36).slice(2, 8)))); };
  Collection.prototype.add = function (val) {
    var id = 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return this.doc(id).set(val).then(function () { return { id: id }; });
  };

  var db = {
    collection: function (name) { return new Collection(name); },
    batch: function () {
      var ops = [];
      return {
        set: function (ref, val, opt) { ops.push(function () { return ref.set(val, opt); }); },
        delete: function (ref) { ops.push(function () { return ref.delete(); }); },
        commit: function () { return Promise.all(ops.map(function (fn) { return fn(); })); }
      };
    },
    enablePersistence: function () { return Promise.resolve(); }
  };

  var authListeners = [];
  var auth = {
    currentUser: user,
    onAuthStateChanged: function (cb) {
      authListeners.push(cb);
      later(function () { cb(user); });
      return function () {};
    },
    signInWithPopup: function () { return Promise.resolve({ user: user }); },
    signInWithRedirect: function () { return Promise.resolve(); },
    getRedirectResult: function () { return Promise.resolve({ user: user }); },
    signOut: function () { user = null; auth.currentUser = null; authListeners.forEach(function (cb) { cb(null); }); return Promise.resolve(); }
  };
  user.getIdToken = function () { return Promise.resolve('test-token'); };

  window.firebase = {
    initializeApp: function () { return {}; },
    auth: function () { return auth; },
    firestore: function () { return db; },
    messaging: function () { return { getToken: function () { return Promise.resolve(''); } }; }
  };
  window.firebase.auth.GoogleAuthProvider = function () { this.setCustomParameters = function () {}; };
  window.firebase.firestore.FieldValue = { increment: function (n) { return { __inc: n }; } };

  window.__HP_TEST_STORE = store;
})();
