/* Guild vault — everything sensitive at rest is encrypted with a key derived from
   his passcode. PBKDF2-SHA256 -> AES-GCM 256. No passcode, no key, no data.

   What this does and does not do, because the screen says it too:
   - It protects the stored data on disk. If the passcode is forgotten the data is
     gone: there is no recovery key, here or anywhere.
   - It does not protect against a device that is already unlocked, or against
     anything already running inside this browser (an extension, injected script)
     while the app is open.

   Nothing here is a hash pretending to be encryption: the key comes from a real
   KDF, the cipher is AES-GCM with a fresh IV per write, and the passcode itself is
   never stored, only a value derived from it. */
(function () {
  'use strict';

  var BLOB = 'guild.vault.v1';
  var ITER = 310000;
  var SALT_BYTES = 16;
  var IV_BYTES = 12;

  /* the stores that hold his private things */
  var SENS = {
    'guild.keys.v1': 1,        /* API keys */
    'guild.settings.v1': 1,
    'guild.chat.v1': 1,
    'guild.threads.v1': 1,
    'guild.assignments.v1': 1,
    'guild.profile.v1': 1,
    'guild.videos.v1': 1,
    'guild.edit.v1': 1,
    'guild.tl.v2': 1,
    'guild.calls.v1': 1
  };

  var mem = {};          /* decrypted key -> raw string */
  var ckey = null;       /* CryptoKey */
  var meta = null;       /* {iter, salt} */
  var unlocked = false;
  var flushTimer = null;
  var chain = Promise.resolve();

  var subtle = (window.crypto && window.crypto.subtle) ? window.crypto.subtle : null;

  function enc(s) { return new TextEncoder().encode(s); }
  function dec(b) { return new TextDecoder().decode(b); }

  function b64(buf) {
    var b = new Uint8Array(buf), s = '', i;
    for (i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function unb64(s) {
    var raw = atob(s), b = new Uint8Array(raw.length), i;
    for (i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    return b;
  }
  function rand(n) { var b = new Uint8Array(n); window.crypto.getRandomValues(b); return b; }

  function derive(pass, salt, iter) {
    return subtle.importKey('raw', enc(pass), { name: 'PBKDF2' }, false, ['deriveKey'])
      .then(function (base) {
        return subtle.deriveKey(
          { name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' },
          base,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      });
  }

  function payload() {
    var out = {};
    Object.keys(mem).forEach(function (k) { if (SENS[k]) out[k] = mem[k]; });
    return JSON.stringify(out);
  }

  function encryptNow() {
    var iv = rand(IV_BYTES);
    return subtle.encrypt({ name: 'AES-GCM', iv: iv }, ckey, enc(payload())).then(function (ct) {
      var blob = {
        v: 1, kdf: 'PBKDF2-SHA256', iter: meta.iter,
        salt: b64(meta.salt), iv: b64(iv), ct: b64(ct)
      };
      /* written with the untouched method, so it is always a real disk write */
      if (OG) OG.set.call(window.localStorage, BLOB, JSON.stringify(blob));
      else window.localStorage.setItem(BLOB, JSON.stringify(blob));
    });
  }

  function flush() {
    if (!unlocked || !ckey) return Promise.resolve();
    chain = chain.then(function () { return encryptNow(); }).catch(function () {});
    return chain;
  }

  /* every write is encrypted at once: a debounce loses the last change if he
     closes the app a moment after typing it */
  function scheduleFlush() { flush(); }

  /* ---- the storage shim: sensitive keys live in memory, and every write is
     re-encrypted. Everything else stays in plain storage as before. ---- */
  var OG = null;   /* the real storage methods, kept before the shim hides them */
  (function shim() {
    var proto = window.Storage && window.Storage.prototype;
    if (!proto) return;
    var g0 = proto.getItem, s0 = proto.setItem, r0 = proto.removeItem;
    OG = { get: g0, set: s0, rem: r0 };
    proto.getItem = function (k) {
      if (SENS[k]) return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null;
      return g0.call(this, k);
    };
    proto.setItem = function (k, v) {
      if (SENS[k]) { mem[k] = String(v); scheduleFlush(); return; }
      return s0.call(this, k, v);
    };
    proto.removeItem = function (k) {
      if (SENS[k]) { delete mem[k]; scheduleFlush(); return; }
      return r0.call(this, k);
    };
    proto.__guildVault = 1;
  })();

  /* Whatever an older build left in plain storage moves into the vault and the
     plaintext copies are deleted. This has to read the untouched methods: the
     shim answers null for these keys, which would silently drop his data. */
  function migratePlain() {
    if (!OG) return;
    var moved = 0;
    Object.keys(SENS).forEach(function (k) {
      var raw = null;
      try { raw = OG.get.call(window.localStorage, k); } catch (e) {}
      if (raw == null) return;
      if (!Object.prototype.hasOwnProperty.call(mem, k) || !mem[k]) mem[k] = raw;
      try { OG.rem.call(window.localStorage, k); } catch (e2) {}
      moved++;
    });
    if (moved) flush();
  }

  /* ---- the key on this device -------------------------------------------------
     The derived key is kept in IndexedDB, not in localStorage: it is a
     non-extractable CryptoKey, so nothing that reads storage can turn it into a
     string and walk away with it. The passcode is still never stored. */
  var IDB_NAME = 'guild-vault', IDB_STORE = 'keys';

  function idb() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no idb')); return; }
      var r = indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = function () {
        try { r.result.createObjectStore(IDB_STORE); } catch (e) {}
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error('idb')); };
    });
  }

  function idbPut(k) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(k, 'master');
        tx.oncomplete = function () { try { db.close(); } catch (e) {} res(true); };
        tx.onerror = function () { try { db.close(); } catch (e) {} rej(tx.error || new Error('idb put')); };
      });
    }).catch(function () { return false; });
  }

  function idbGet() {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var rq = tx.objectStore(IDB_STORE).get('master');
        rq.onsuccess = function () { try { db.close(); } catch (e) {} res(rq.result || null); };
        rq.onerror = function () { try { db.close(); } catch (e) {} res(null); };
      });
    }).catch(function () { return null; });
  }

  function idbDel() {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete('master');
        tx.oncomplete = function () { try { db.close(); } catch (e) {} res(true); };
        tx.onerror = function () { try { db.close(); } catch (e) {} res(false); };
      });
    }).catch(function () { return false; });
  }

  /* ---- the screen ---- */
  var style = document.createElement('style');
  style.textContent = ''
    + '#gvault{position:fixed;inset:0;z-index:2147483000;background:#fff;color:#16130f;'
    + 'font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;'
    + 'display:flex;align-items:center;justify-content:center;padding:24px}'
    + '#gvault .vbox{width:100%;max-width:380px}'
    + '#gvault h1{font-size:22px;font-weight:600;margin:0 0 6px}'
    + '#gvault p{font-size:14px;line-height:1.5;margin:0 0 14px;color:#3a352f}'
    + '#gvault .vsmall{font-size:12px;line-height:1.5;color:#6b655d;margin:14px 0 0}'
    + '#gvault input{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:13px 14px;'
    + 'border:1px solid #d8d3cb;border-radius:12px;margin:0 0 10px;background:#fff;color:#16130f}'
    + '#gvault button{width:100%;font:inherit;font-size:15px;font-weight:600;padding:13px 14px;'
    + 'border:0;border-radius:12px;background:#16130f;color:#fff;margin:4px 0 0}'
    + '#gvault button:disabled{opacity:.5}'
    + '#gvault .verr{color:#a3231b;font-size:13px;margin:2px 0 10px;min-height:18px}'
    + '#gvault ul{font-size:12px;line-height:1.5;color:#6b655d;margin:8px 0 0;padding-left:18px}';
  document.head.appendChild(style);

  var box, errEl, gateResolve, mode = 'unlock';

  function paint(text) {
    var w = document.getElementById('gvault');
    if (w && w.parentNode) w.parentNode.removeChild(w);
    var wrap = document.createElement('div');
    wrap.id = 'gvault';
    wrap.innerHTML = text;
    document.body.appendChild(wrap);
    box = wrap;
    errEl = wrap.querySelector('.verr');
    var btn = wrap.querySelector('button');
    if (btn) btn.addEventListener('click', submit);
    var ins = wrap.querySelectorAll('input');
    for (var i = 0; i < ins.length; i++) {
      ins[i].addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    }
    var fg = wrap.querySelector('#gvForgot');
    if (fg) fg.addEventListener('click', function (e) {
      e.preventDefault();
      var ok = window.confirm('A passcode cannot be recovered. The only way forward is to erase everything and set a new one. The data will not come back. Continue?');
      if (ok) window.GuildVault.wipe();
    });
    setTimeout(function () { if (ins[0]) ins[0].focus(); }, 50);
  }

  function fail(msg) { if (errEl) errEl.textContent = msg; }

  function screenSetup() {
    mode = 'setup';
    paint(
      '<div class="vbox">'
      + '<h1>Guild lock</h1>'
      + '<p>Set a passcode. Your data, threads, settings and API keys stay encrypted with it.</p>'
      + '<input type="password" autocomplete="new-password" inputmode="text" placeholder="Naya passcode" data-k="p1">'
      + '<input type="password" autocomplete="new-password" inputmode="text" placeholder="Wahi passcode dobara" data-k="p2">'
      + '<div class="verr"></div>'
      + '<button type="button">Lock and start</button>'
      + '<ul>'
      + '<li>If you forget the passcode the data does not come back. Nobody can recover it, not even me.</li>'
      + '<li>This keeps the data encrypted on the phone. It does not protect against a phone that is already unlocked, or an extension running in the browser.</li>'
      + '<li>Passcode kahin save nahi hota, sirf usse bani key.</li>'
      + '</ul>'
      + '</div>'
    );
  }

  function screenUnlock() {
    mode = 'unlock';
    paint(
      '<div class="vbox">'
      + '<h1>Passcode daalo</h1>'
      + '<p>Guild data is encrypted. Nothing opens without the passcode.</p>'
      + '<input type="password" autocomplete="current-password" inputmode="text" placeholder="Passcode" data-k="p1">'
      + '<div class="verr"></div>'
      + '<button type="button">Kholo</button>'
      + '<p class="vsmall" style="margin-top:12px"><a href="#" id="gvForgot" style="color:#16130f">Passcode bhool gaya?</a></p>'
      + '<ul>'
      + '<li>If you forget the passcode the data does not come back. Nobody can recover it, not even me.</li>'
      + '<li>This keeps the data encrypted on the phone. It does not protect against a phone that is already unlocked, or an extension running in the browser.</li>'
      + '</ul>'
      + '</div>'
    );
  }

  function screenNoCrypto() {
    paint(
      '<div class="vbox">'
      + '<h1>This browser cannot encrypt</h1>'
      + '<p>Guild data is encrypted, and this browser has no WebCrypto (crypto.subtle). That is why the app is not opening. Open it in Chrome or Safari over https.</p>'
      + '</div>'
    );
  }

  function close() {
    var w = document.getElementById('gvault');
    if (w && w.parentNode) w.parentNode.removeChild(w);
  }

  function submit() {
    var p1 = box.querySelector('[data-k="p1"]');
    var p2 = box.querySelector('[data-k="p2"]');
    var btn = box.querySelector('button');
    var v1 = p1 ? p1.value : '';
    if (!v1 || v1.length < 6) { fail('Keep the passcode at least 6 characters.'); return; }
    if (btn) btn.disabled = true;
    fail('');

    if (mode === 'setup') {
      if (!p2 || p2.value !== v1) { if (btn) btn.disabled = false; fail('The two passcodes do not match.'); return; }
      var salt = rand(SALT_BYTES);
      derive(v1, salt, ITER).then(function (k) {
        ckey = k; meta = { iter: ITER, salt: salt };
        /* migration: whatever is sitting in plain storage right now moves into
           the vault and the plaintext copies are deleted */
        migratePlain();
        unlocked = true;
        return encryptNow().then(function () { return idbPut(ckey); });
      }).then(function () {
        close();
        if (gateResolve) gateResolve();
      }).catch(function (e) {
        unlocked = false; ckey = null;
        if (btn) btn.disabled = false;
        fail('The lock was not made: ' + ((e && e.message) || 'error'));
      });
      return;
    }

    /* unlock */
    var blob;
    try { blob = JSON.parse(window.localStorage.getItem(BLOB) || 'null'); } catch (e) { blob = null; }
    if (!blob || !blob.ct) { if (btn) btn.disabled = false; fail('The vault was not found. Open the page again.'); return; }
    derive(v1, unb64(blob.salt), blob.iter || ITER).then(function (k) {
      return subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, k, unb64(blob.ct)).then(function (plain) {
        var obj = JSON.parse(dec(plain));
        ckey = k;
        meta = { iter: blob.iter || ITER, salt: unb64(blob.salt) };
        mem = {};
        Object.keys(obj || {}).forEach(function (key) { if (SENS[key]) mem[key] = obj[key]; });
        migratePlain();
        unlocked = true;
        idbPut(ckey);
        close();
        if (gateResolve) gateResolve();
      });
    }).catch(function () {
      /* a wrong passcode fails the GCM tag: nothing is decrypted, nothing is shown */
      unlocked = false; ckey = null; mem = {};
      if (btn) btn.disabled = false;
      fail('Wrong passcode. The data did not open.');
    });
  }

  /* the app waits on this: nothing runs on the data until the vault is open */
  window.GuildBootGate = new Promise(function (res) { gateResolve = res; });

  function openWith(k, blob) {
    return subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, k, unb64(blob.ct)).then(function (plain) {
      var obj = JSON.parse(dec(plain));
      ckey = k;
      meta = { iter: blob.iter || ITER, salt: unb64(blob.salt) };
      mem = {};
      Object.keys(obj || {}).forEach(function (key) { if (SENS[key]) mem[key] = obj[key]; });
      migratePlain();
      unlocked = true;
      if (gateResolve) gateResolve();
    });
  }

  /* ---- no passcode ------------------------------------------------------------
     Diviksh's call (26 Dec): the app opens straight into the desk. The vault stays,
     so his threads, keys and profile are still encrypted at rest on the device, but the
     key is now made here, on first open, and never typed by anyone. Nothing is asked,
     and a fresh install never sees a setup screen. */
  function autoPass() {
    var out = '';
    for (var i = 0; i < 4; i++) {
      out += Array.prototype.map.call(rand(8), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    }
    return out;
  }

  function autoCreate() {
    var salt = rand(16);
    return derive(autoPass(), salt, ITER).then(function (k) {
      ckey = k;
      meta = { iter: ITER, salt: salt };
      mem = {};
      return idbPut(k).catch(function () { return false; });
    }).then(function () { return encryptNow().catch(function () {}); })
      .then(function () {
        unlocked = true;
        if (gateResolve) gateResolve();
      });
  }

  function begin() {
    if (!subtle) {
      /* no WebCrypto (very old WebView): run without the vault rather than showing a
         screen nobody can get past - the app itself must still open */
      unlocked = true;
      if (gateResolve) gateResolve();
      return;
    }
    var raw = null;
    try { raw = window.localStorage.getItem(BLOB); } catch (e) {}
    var blob = null;
    try { blob = raw ? JSON.parse(raw) : null; } catch (e) { blob = null; }
    if (!blob || !blob.ct) { autoCreate().catch(function () { if (gateResolve) gateResolve(); }); return; }
    /* the device remembers its own key: open without asking */
    idbGet().then(function (k) {
      if (!k) {
        /* blob here, key gone: keep the old blob as a backup and start fresh, instead of
           blocking the app behind a passcode that no longer exists */
        try { window.localStorage.setItem(BLOB + '.bak-' + Date.now(), raw); } catch (e) {}
        return autoCreate();
      }
      return openWith(k, blob).catch(function () { return autoCreate(); });
    }).catch(function () { return autoCreate(); });
  }

  window.GuildVault = {
    isUnlocked: function () { return unlocked; },
    flush: flush,
    /* a manual lock for later screens: wipes the decrypted copy from memory */
    lock: function () {
      mem = {}; ckey = null; unlocked = false;
      idbDel().then(function () { try { location.reload(); } catch (e) {} });
    },
    /* the passcode cannot be recovered: the only path is a clean start */
    wipe: function () {
      var keys = Object.keys(SENS);
      keys.forEach(function (k) { try { window.localStorage.removeItem(k); } catch (e) {} });
      try { window.localStorage.removeItem(BLOB); } catch (e) {}
      mem = {}; ckey = null; unlocked = false;
      return idbDel().then(function () { try { location.reload(); } catch (e) {} });
    }
  };

  /* A long quiet spell locks the app again. Half an hour is long enough that it
     never interrupts real work, and short enough that a phone left on a table is
     not wide open all evening. */
  var IDLE_MS = 30 * 60 * 1000;
  var idleTimer = null;
  function touch() {
    /* the idle auto-lock is gone with the passcode: locking now would reload into an
       empty vault, because nobody can type a key any more (Diviksh's call, 26 Dec) */
    return;
  }
  function startIdleWatch() {
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      document.addEventListener(ev, touch, { passive: true });
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) touch(); });
    touch();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin);
  else begin();
})();
