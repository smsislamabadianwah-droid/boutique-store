/* backend.js — connects the site to Firebase (database + login) and to Cloudinary or
   Firebase Storage (photos and videos). You normally do not need to edit this file:
   put your keys in config.js instead. */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {}, SITE = window.APP_SITE || 'store';
  var fbc = CFG.firebase || {};
  var configured = !!(fbc.apiKey && fbc.projectId && !/PASTE/i.test(fbc.apiKey + fbc.projectId));

  function onReady(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  function showProblem(msg) {
    onReady(function () {
      var n = document.getElementById('note'); if (n) { n.textContent = msg; n.classList.remove('hide'); }
      var g = document.getElementById('gate'); if (g && SITE === 'admin') { g.textContent = msg; g.classList.remove('hide'); }
    });
  }
  if (!window.firebase) { window.APP_BACKEND = { use: async function () { return null; } }; showProblem('Could not load Firebase. Please check your internet connection and reload.'); return; }
  if (!configured) { window.APP_BACKEND = { use: async function () { return null; } }; showProblem('Setup needed: add your Firebase keys in config.js (see README.md).'); return; }

  firebase.initializeApp(fbc);
  var fs = firebase.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) {}
  var auth = firebase.auth();

  /* ---------- login ---------- */
  var gate = function () { return document.getElementById('gate'); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function showLogin() {
    onReady(function () {
      var g = gate(); if (!g) return; g.classList.remove('hide');
      g.innerHTML = '<form id="loginForm" novalidate style="width:min(400px,92vw);background:#fff;border:1px solid var(--line);border-radius:12px;padding:28px;color:var(--ink)">' +
        '<div style="font-weight:600;letter-spacing:.14em;text-transform:uppercase;font-size:13px">' + esc((CFG.storeName || 'Store') + ' admin') + '</div>' +
        '<h1 style="font-size:28px;margin:8px 0 4px">Sign in</h1><p class="mute" style="margin:0 0 6px;font-size:15px">Only the store admin can sign in here.</p>' +
        '<label for="lgEmail">Email</label><input id="lgEmail" type="email" autocomplete="username" required>' +
        '<label for="lgPass">Password</label><input id="lgPass" type="password" autocomplete="current-password" required>' +
        '<p class="err" id="lgErr"></p><button class="btn dark" id="lgBtn" style="width:100%">Sign in</button>' +
        '<button type="button" class="link" id="lgReset" style="margin-top:14px;font-size:14px">Forgot password?</button></form>';
      var f = document.getElementById('loginForm'), err = function (m) { document.getElementById('lgErr').textContent = m; };
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var em = document.getElementById('lgEmail').value.trim(), pw = document.getElementById('lgPass').value, b = document.getElementById('lgBtn');
        if (!em || !pw) return err('Please enter your email and password.');
        b.disabled = true; b.textContent = 'Signing in…';
        auth.signInWithEmailAndPassword(em, pw).catch(function (e) {
          b.disabled = false; b.textContent = 'Sign in';
          var c = e && e.code || '';
          err(/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(c) ? 'Email or password is wrong.' : /too-many-requests/.test(c) ? 'Too many tries. Please wait a few minutes.' : /network/.test(c) ? 'No internet connection.' : 'Could not sign in: ' + (e && e.message || c));
        });
      });
      document.getElementById('lgReset').addEventListener('click', function () {
        var em = document.getElementById('lgEmail').value.trim(); if (!em) return err('Type your email first, then tap Forgot password.');
        auth.sendPasswordResetEmail(em).then(function () { err('A reset link was sent to ' + em + '.'); }, function () { err('Could not send the reset email. Check the address.'); });
      });
    });
  }
  window.APP_SIGNOUT = function () { return auth.signOut().then(function () { location.reload(); }); };
  window.APP_NOT_ADMIN = function () {
    var g = gate(); if (!g) return; g.classList.remove('hide');
    g.innerHTML = '<div style="text-align:center;color:var(--ink)"><p style="font-size:17px">This account is not the store admin.</p><button class="btn" id="lgOut">Sign out</button></div>';
    document.getElementById('lgOut').addEventListener('click', window.APP_SIGNOUT);
  };

  var userReady = new Promise(function (resolve) {
    var tried = false;
    auth.onAuthStateChanged(function (u) {
      if (SITE === 'store') {
        if (u) return resolve(u);
        if (!tried) { tried = true; auth.signInAnonymously().catch(function (e) { console.error('Anonymous sign-in failed. Turn on Anonymous in Firebase Authentication.', e); resolve(null); }); }
      } else {
        if (u && !u.isAnonymous) { var g = gate(); if (g) g.textContent = 'Opening admin…'; resolve(u); }
        else { if (u && u.isAnonymous) auth.signOut(); showLogin(); }
      }
    });
  });

  /* ---------- database ---------- */
  function mapErr(e) {
    var c = e && e.code || '';
    return { code: c === 'permission-denied' ? 'invalid_argument' : c === 'resource-exhausted' ? 'resource_exhausted' : c === 'invalid-argument' ? 'invalid_argument' : 'unavailable', message: String(e && e.message || e) };
  }
  function guard(p) { return p.catch(function (e) { console.error(e); throw mapErr(e); }); }
  function wDoc(s) { return { id: s.id, exists: !!s.exists, data: function () { return s.data(); }, metadata: { fromCache: !!s.metadata.fromCache, hasPendingWrites: !!s.metadata.hasPendingWrites } }; }
  function wQ(s) { return { docs: s.docs.map(wDoc), size: s.size, empty: s.empty, metadata: { fromCache: !!s.metadata.fromCache, hasPendingWrites: !!s.metadata.hasPendingWrites }, docChanges: function () { return []; } }; }
  function docRef(path) {
    var r = fs.doc(path);
    return {
      id: r.id, path: path,
      get: function () { return guard(r.get().then(wDoc)); },
      set: function (d) { return guard(r.set(d)); },
      update: function (d) { return guard(r.update(d)); },
      delete: function () { return guard(r.delete()); },
      onSnapshot: function (n, er) { return r.onSnapshot(function (s) { n(wDoc(s)); }, function (e) { console.error(e); if (er) er(mapErr(e)); }); },
      collection: function (p) { return colRef(path + '/' + p); }
    };
  }
  function query(q) {
    return {
      where: function (f, o, v) { return query(q.where(f, o, v)); },
      orderBy: function (f, d) { return query(q.orderBy(f, d || 'asc')); },
      limit: function (n) { return query(q.limit(n)); },
      get: function () { return guard(q.get().then(wQ)); },
      onSnapshot: function (n, er) { return q.onSnapshot(function (s) { n(wQ(s)); }, function (e) { console.error(e); if (er) er(mapErr(e)); }); }
    };
  }
  function colRef(path) {
    var c = fs.collection(path), base = query(c);
    base.path = path;
    base.doc = function (id) { return docRef(id ? path + '/' + id : c.doc().path); };
    base.add = function (d) { return guard(c.add(d).then(function (r) { return docRef(r.path); })); };
    return base;
  }
  var DB = { doc: docRef, collection: colRef };

  /* ---------- admin check ---------- */
  var adminP = null;
  function isAdmin() {
    if (SITE !== 'admin') return Promise.resolve(false);
    return adminP || (adminP = fs.collection('orders').limit(1).get().then(function () { return true; }, function (e) {
      if (!(e && e.code === 'permission-denied')) console.error(e); return false;
    }));
  }

  /* ---------- photos and videos ---------- */
  function rid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
  var ASSETS = {
    upload: async function (file, opt) {
      var type = (opt && opt.type) || file.type || 'application/octet-stream';
      var prov = String(CFG.mediaProvider || 'cloudinary').toLowerCase();
      if (prov === 'firebase') {
        if (!firebase.storage) throw { code: 'capability_disabled', message: 'Firebase Storage script missing' };
        var name = rid() + '-' + String(file.name || 'file').replace(/[^A-Za-z0-9._-]/g, '_').slice(-60);
        var snap = await firebase.storage().ref('media/' + name).put(file, { contentType: type, cacheControl: 'public,max-age=31536000' });
        var url = await snap.ref.getDownloadURL();
        return { id: url, url: url, sizeBytes: file.size, contentType: type };
      }
      var c = CFG.cloudinary || {};
      if (!c.cloudName || !c.uploadPreset || /PASTE/i.test(c.cloudName + c.uploadPreset)) throw { code: 'capability_disabled', message: 'Add your Cloudinary cloudName and uploadPreset in config.js' };
      var fd = new FormData(); fd.append('file', file); fd.append('upload_preset', c.uploadPreset); if (c.folder) fd.append('folder', c.folder);
      var r = await fetch('https://api.cloudinary.com/v1_1/' + encodeURIComponent(c.cloudName) + '/auto/upload', { method: 'POST', body: fd });
      var j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok || !j.secure_url) throw { code: r.status === 413 || /too large|exceeds/i.test(j.error && j.error.message || '') ? 'too_large' : 'upstream_error', message: (j.error && j.error.message) || 'Upload failed' };
      return { id: j.secure_url, url: j.secure_url, sizeBytes: j.bytes || file.size, contentType: type };
    },
    list: async function () { return { assets: [], usage: {} }; },
    delete: async function () { return { deleted: false }; }
  };

  /* ---------- file downloads (reports) ---------- */
  var DL = {
    save: async function (req) {
      var data = req.data, b = data instanceof Blob ? data : new Blob([data]);
      var u = URL.createObjectURL(b), a = document.createElement('a');
      a.href = u; a.download = req.filename || 'download'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
      return { status: 'saved' };
    }
  };

  /* ---------- visitor counting ---------- */
  window.APP_INC = function (path, fields) {
    var inc = firebase.firestore.FieldValue.increment, obj = {};
    Object.keys(fields).forEach(function (k) {
      var ks = k.split('.'), o = obj;
      for (var i = 0; i < ks.length - 1; i++) { o = o[ks[i]] = o[ks[i]] || {}; }
      o[ks[ks.length - 1]] = inc(fields[k]);
    });
    return userReady.then(function (u) { if (u) return fs.doc(path).set(obj, { merge: true }); });
  };
  // The admin's own browser is not counted (both sites share the same github.io address).
  if (SITE === 'admin') userReady.then(function (u) { if (u) isAdmin().then(function (ok) { if (ok) { try { localStorage.setItem('bt_admin', '1'); } catch (e) {} } }); });
  // Optional Google Analytics on the store
  var gaId = String(CFG.googleAnalyticsId || '');
  var notMe = true; try { notMe = localStorage.getItem('bt_admin') !== '1'; } catch (e) {}
  if (SITE === 'store' && /^G-[A-Z0-9]{4,20}$/.test(gaId) && notMe) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date()); window.gtag('config', gaId);
    var gs = document.createElement('script'); gs.async = true; gs.src = 'https://www.googletagmanager.com/gtag/js?id=' + gaId; document.head.appendChild(gs);
  }

  /* ---------- AI writer (admin only): Google Gemini, key kept in an admin-only document ---------- */
  if (SITE === 'admin') {
    var aiDoc = fs.doc('private/ai'), aiCache = null;
    window.APP_AI_STATE = { hasKey: false, model: 'gemini-flash-latest' };
    var loadAI = function () {
      return aiCache || (aiCache = aiDoc.get().then(function (s) {
        var d = s.exists ? s.data() : {}; window.APP_AI_STATE = { hasKey: !!d.key, model: d.model || 'gemini-flash-latest' }; return d;
      }, function () { aiCache = null; return {}; }));
    };
    userReady.then(function (u) { if (u) isAdmin().then(function (ok) { if (ok) loadAI(); }); });
    window.APP_AI_SAVE = async function (o) {
      var cur = await loadAI(), d = { key: (o.key || cur.key || '').trim(), model: (o.model || 'gemini-flash-latest').trim() };
      await aiDoc.set(d); aiCache = Promise.resolve(d); window.APP_AI_STATE = { hasKey: !!d.key, model: d.model };
    };
    window.APP_AI = async function (prompt) {
      var s = await loadAI();
      if (!s.key) throw { code: 'no_key', message: 'No Gemini key' };
      var model = s.model || 'gemini-flash-latest', r;
      try {
        r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.key },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } })
        });
      } catch (e) { throw { code: 'upstream_error', message: String(e) }; }
      var j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok) {
        var m = (j.error && j.error.message) || ('HTTP ' + r.status); console.error('Gemini:', m);
        throw { code: r.status === 429 ? 'rate_limited' : (r.status === 400 && /key/i.test(m)) || r.status === 401 || r.status === 403 ? 'bad_key' : 'upstream_error', message: m };
      }
      var t = ((j.candidates || [])[0] || {}).content; t = t && t.parts ? t.parts.map(function (x) { return x.text || ''; }).join('') : '';
      try { return JSON.parse(t); } catch (e) {}
      var a = t.indexOf('{'), z = t.lastIndexOf('}');
      if (a >= 0 && z > a) { try { return JSON.parse(t.slice(a, z + 1)); } catch (e) {} }
      throw { code: 'invalid_json', message: 'AI reply was not JSON' };
    };
  }

  var api = {
    db: async function () { await userReady; return DB; },
    user: async function () {
      var u = await userReady;
      return { id: async function () { return u ? u.uid : null; }, me: async function () { return { id: u ? u.uid : null }; },
        isOwner: isAdmin, canEdit: isAdmin, can: async function () { return null; } };
    },
    assets: async function () { return SITE === 'admin' && (await isAdmin()) ? ASSETS : null; },
    downloads: async function () { return DL; }
  };
  window.APP_BACKEND = { use: async function (n) { return api[n] ? api[n]() : null; } };
})();
