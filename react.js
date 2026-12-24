/* Guild — reactions inside the app.
   One tiny state API: window.GuildReact('quill', 'thinking').
   States: idle | thinking | done | angry | sad | listening.
   Where a Flow clip exists (anvil, compass, lens, quill) the real clip plays in
   the avatar circle; every other agent, and every idle state, uses the light
   CSS rig so the app stays small on a slow connection. */
(function () {
  'use strict';

  var FACE = {
    anvil:   { w: 263, h: 365, eyes: [{ x: 42.48, y: 34.50, w: 17.11, h: 8.77 }, { x: 68.58, y: 32.29, w: 16.35, h: 11.78 }], c: '#e32424' },
    compass: { w: 327, h: 238, eyes: [{ x: 34.82, y: 38.17, w: 13.76, h: 16.39 }, { x: 63.92, y: 34.80, w: 13.46, h: 16.39 }], c: '#3a6fcd' },
    quill:   { w: 272, h: 317, eyes: [{ x: 26.39, y: 33.65, w: 13.97, h: 8.83 }, { x: 47.80, y: 24.78, w: 15.81, h: 10.73 }], c: '#ed7c07' },
    lens:    { w: 303, h: 309, eyes: [{ x: 32.89, y: 37.82, w: 15.84, h: 13.27 }, { x: 55.29, y: 40.86, w: 14.85, h: 13.59 }], c: '#a757c9' },
    reel:    { w: 386, h: 271, eyes: [{ x: 40.86, y: 30.63, w: 13.21, h: 14.02 }, { x: 59.59, y: 26.93, w: 12.69, h: 16.61 }], c: '#fb6a8e' },
    echo:    { w: 233, h: 358, eyes: [{ x: 51.11, y: 29.29, w: 21.46, h: 10.61 }, { x: 80.98, y: 27.82, w: 19.31, h: 12.01 }], c: '#60da7f' },
    reed:    { w: 291, h: 304, eyes: [{ x: 27.55, y: 29.32, w: 13.40, h: 11.51 }, { x: 49.77, y: 20.63, w: 15.81, h: 12.17 }], c: '#fdad36' },
    assay:   { w: 280, h: 305, eyes: [{ x: 39.60, y: 24.53, w: 17.50, h: 15.74 }, { x: 65.16, y: 27.04, w: 17.14, h: 16.07 }], c: '#58baee' }
  };
  var CLIP = { anvil: 1, compass: 1, lens: 1, quill: 1 };
  var STATE = {};

  var CSS = [
    '.rw{position:relative;display:block;width:48px;height:48px;flex:none;border-radius:0;overflow:hidden;background:transparent}',
    '.rw>img{width:100%;height:100%;object-fit:contain;display:block;border-radius:0}',
    '.rw>i{position:absolute;display:block;pointer-events:none}',
    '.rw>.rv{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;border-radius:0;display:none;background:transparent}',
    '.rw.playing>img{opacity:0}',
    '.rw.playing>.rv{display:block}',
    '.rw .lid{background:var(--rc,#333);border-radius:50%;transform:scaleY(0);transform-origin:50% 0;opacity:.97}',
    '.rw .blush{background:radial-gradient(circle,rgba(214,40,40,.95),rgba(214,40,40,0) 72%);border-radius:50%;opacity:0;mix-blend-mode:multiply}',
    '.rw .brow{background:#33261f;border-radius:99px;opacity:0;transform:translateY(1px)}',
    '.rw .tear{opacity:0;background:linear-gradient(180deg,#8fd0f2,#4aa6dc);border-radius:50% 50% 60% 60%}',
    '.rw .fx,.rw .fx::before,.rw .fx::after{opacity:0}',
    '.rw .fx::before,.rw .fx::after{content:"";position:absolute;width:5px;height:5px;background:#f0b429;border-radius:1px;transform:rotate(45deg)}',
    '.rw .fx::before{left:6px;top:2px}',
    '.rw .fx::after{right:5px;top:0}',
    /* idle: breathe + rare blink */
    '[data-react="c-idle"]{animation:gbreath 5s ease-in-out infinite}',
    '@keyframes gbreath{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-.6px) scale(1.012)}}',
    '[data-react="c-idle"] .lid{animation:gblink 5.6s ease-in-out infinite}',
    '@keyframes gblink{0%,92%,100%{transform:scaleY(0)}95%{transform:scaleY(.92)}}',
    /* thinking: slow nod, half lids, brows up */
    '[data-react="c-thinking"]{animation:gthink 2.4s ease-in-out infinite}',
    '@keyframes gthink{0%,100%{transform:translateY(0) rotate(-1.2deg)}50%{transform:translateY(-1.4px) rotate(1.6deg)}}',
    '[data-react="c-thinking"] .lid{animation:gslow 3.4s ease-in-out infinite}',
    '@keyframes gslow{0%,100%{transform:scaleY(.28)}50%{transform:scaleY(.52)}}',
    '[data-react="c-thinking"] .brow{opacity:.75;animation:gbrowup 2.4s ease-in-out infinite}',
    '@keyframes gbrowup{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.6px)}}',
    /* done: quick happy bounce + blush + sparkles */
    '[data-react="c-done"]{animation:ghappy 1.6s cubic-bezier(.34,.8,.4,1) 3}',
    '@keyframes ghappy{0%,100%{transform:translateY(0)}30%{transform:translateY(-2.6px) scale(1.03)}60%{transform:translateY(0) scale(.995)}}',
    '[data-react="c-done"] .blush{animation:gblush 1.6s ease-in-out 3}',
    '@keyframes gblush{0%,25%{opacity:0}45%,70%{opacity:.8}100%{opacity:0}}',
    '[data-react="c-done"] .fx::before,[data-react="c-done"] .fx::after{animation:gspark 1.6s ease-in-out 3}',
    '@keyframes gspark{0%,30%{opacity:0;transform:rotate(45deg) scale(.3)}50%{opacity:1;transform:rotate(45deg) scale(1)}75%,100%{opacity:0;transform:rotate(45deg) scale(.4)}}',
    '[data-react="c-done"] .lid{animation:gsquint 1.6s ease-in-out 3}',
    '@keyframes gsquint{0%,30%{transform:scaleY(0)}50%,70%{transform:scaleY(.55)}100%{transform:scaleY(0)}}',
    /* angry: small shake, angry brows, hot blush */
    '[data-react="c-angry"]{animation:ggussa .9s ease-in-out infinite}',
    '@keyframes ggussa{0%,100%{transform:translateX(0)}25%{transform:translateX(-1.2px)}75%{transform:translateX(1.2px)}}',
    '[data-react="c-angry"] .brow{opacity:.92;animation:gbrowangry .9s ease-in-out infinite}',
    '@keyframes gbrowangry{0%,100%{transform:rotate(14deg) translate(1px,1px)}50%{transform:rotate(-14deg) translate(-1px,1px)}}',
    '[data-react="c-angry"] .blush{opacity:.85;background:radial-gradient(circle,rgba(226,60,60,.8),rgba(226,60,60,0) 70%)}',
    '[data-react="c-angry"] .lid{transform:scaleY(.3)}',
    /* sad: sinks, lids low, tear falls */
    '[data-react="c-sad"]{animation:gsad 4.4s ease-in-out infinite}',
    '@keyframes gsad{0%,100%{transform:translateY(1.6px) scale(.985)}50%{transform:translateY(1.1px) scale(.99)}}',
    '[data-react="c-sad"] .lid{transform:scaleY(.42)}',
    '[data-react="c-sad"] .tear{animation:gtear 3.2s ease-in infinite}',
    '@keyframes gtear{0%{opacity:0;transform:translateY(0) scale(.6)}20%{opacity:.95;transform:translateY(0) scale(1)}80%{opacity:.9;transform:translateY(9px) scale(1)}100%{opacity:0;transform:translateY(12px) scale(.9)}}',
    /* listening: leans in, brows up */
    '[data-react="c-listening"]{animation:glisten 3.2s ease-in-out infinite}',
    '@keyframes glisten{0%,100%{transform:rotate(-1deg) scale(1)}50%{transform:rotate(1.4deg) scale(1.02)}}',
    '[data-react="c-listening"] .brow{opacity:.8;transform:translateY(-1.6px)}',
    /* happy: the bounce with blush and sparkles, no squint */
    '[data-react="c-happy"]{animation:ghappy2 1.5s cubic-bezier(.34,.8,.4,1) infinite}',
    '@keyframes ghappy2{0%,100%{transform:translateY(0) scale(1)}30%{transform:translateY(-3px) scale(1.04)}62%{transform:translateY(0) scale(.99)}}',
    '[data-react="c-happy"] .blush{animation:gblush2 1.5s ease-in-out infinite}',
    '@keyframes gblush2{0%,18%{opacity:0}45%,74%{opacity:.85}100%{opacity:0}}',
    '[data-react="c-happy"] .fx::before,[data-react="c-happy"] .fx::after{animation:gspark2 1.5s ease-in-out infinite}',
    '@keyframes gspark2{0%,24%{opacity:0;transform:rotate(45deg) scale(.3)}50%{opacity:1;transform:rotate(45deg) scale(1.1)}80%,100%{opacity:0;transform:rotate(45deg) scale(.4)}}',
    '[data-react="c-happy"] .lid{animation:gblink2 1.5s ease-in-out infinite}',
    '@keyframes gblink2{0%,46%,100%{transform:scaleY(0)}}60%{transform:scaleY(.62)}',
    '@media (prefers-reduced-motion: reduce){.rw,.rw *{animation:none !important}}'
  ].join('');

  var style = document.createElement('style');
  style.id = 'reactcss';
  style.textContent = CSS;
  document.head.appendChild(style);

  /* image box -> square cover box: y positions shift when the picture is tall */
  function geom(id, eye) {
    var f = FACE[id];
    if (!f) return null;
    var a = f.h / f.w;
    var x = eye.x, y = eye.y, w = eye.w, h = eye.h;
    /* object-fit: contain in a square box. A tall picture fills the height, so
       only x and w shrink; a wide picture fills the width, so only y and h shrink. */
    if (a >= 1) { x = 50 + (x - 50) / a; w = w / a; }
    else { y = 50 + (y - 50) * a; h = h * a; }
    return { x: x, y: y, w: w, h: h };
  }

  function build(img, id) {
    if (!img || img.__rw) return img && img.__rw;
    var f = FACE[id];
    var wrap = document.createElement('span');
    wrap.className = 'rw';
    wrap.setAttribute('data-react', 'c-idle');
    img.parentNode.insertBefore(wrap, img);
    wrap.appendChild(img);
    img.__rw = wrap;
    wrap.__agent = id;
    wrap.__img = img;
    if (!f) return wrap;
    wrap.style.setProperty('--rc', f.c);
    f.eyes.forEach(function (eye, i) {
      var g = geom(id, eye);
      if (!g) return;
      var lid = document.createElement('i');
      lid.className = 'lid l' + i;
      lid.style.left = (g.x - g.w * 0.58) + '%';
      lid.style.top = (g.y - g.h * 0.56) + '%';
      lid.style.width = (g.w * 1.16) + '%';
      lid.style.height = (g.h * 1.14) + '%';
      wrap.appendChild(lid);
      var bl = document.createElement('i');
      bl.className = 'blush b' + i;
      bl.style.left = (g.x - g.w * 0.34) + '%';
      bl.style.top = (g.y + g.h * 0.66) + '%';
      bl.style.width = (g.w * 0.95) + '%';
      bl.style.height = (g.h * 0.8) + '%';
      wrap.appendChild(bl);
      var br = document.createElement('i');
      br.className = 'brow r' + i;
      br.style.left = (g.x - g.w * 0.62) + '%';
      br.style.top = (g.y - g.h * 1.02) + '%';
      br.style.width = (g.w * 1.24) + '%';
      br.style.height = Math.max(1.6, g.h * 0.3) + '%';
      wrap.appendChild(br);
    });
    var first = geom(id, f.eyes[0]);
    if (first) {
      var tear = document.createElement('i');
      tear.className = 'tear';
      tear.style.left = (first.x + first.w * 0.25) + '%';
      tear.style.top = (first.y + first.h * 1.05) + '%';
      tear.style.width = (first.w * 0.42) + '%';
      tear.style.height = (first.h * 0.62) + '%';
      wrap.appendChild(tear);
    }
    var fx = document.createElement('i');
    fx.className = 'fx';
    fx.style.inset = '0';
    wrap.appendChild(fx);
    return wrap;
  }

  function clearVideo(wrap) {
    if (wrap.__vid) {
      try { wrap.__vid.pause(); } catch (e) {}
      wrap.__vid.removeAttribute('src');
      if (wrap.__vid.parentNode) wrap.__vid.parentNode.removeChild(wrap.__vid);
      wrap.__vid = null;
    }
    wrap.classList.remove('playing');
  }

  function playClip(wrap, id, st) {
    if (wrap.classList && wrap.classList.contains('noclip')) { clearVideo(wrap); return false; }
    if (!CLIP[id] || st === 'idle') { clearVideo(wrap); return false; }
    /* the Flow clips carry their own white backdrop — on the dark call stage they
       would show as a white box, so the call uses the CSS rig instead */
    if (wrap.closest && wrap.closest('.ctile')) { clearVideo(wrap); return false; }
    var src = 'chars/flow/' + id + '-' + st + '.mp4';
    if (wrap.__vid && wrap.__vid.__src === src) return true;
    clearVideo(wrap);
    var v = document.createElement('video');
    v.className = 'rv';
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    v.poster = 'chars/flow/' + id + '-' + st + '.jpg';
    v.__src = src;
    var ok = function () { wrap.classList.add('playing'); };
    v.addEventListener('loadeddata', ok);
    v.addEventListener('playing', ok);
    v.addEventListener('error', function () { clearVideo(wrap); wrap.setAttribute('data-react', 'c-' + st); });
    v.src = src;
    wrap.appendChild(v);
    wrap.__vid = v;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
    /* slow or blocked: keep the light CSS rig instead of a frozen frame */
    setTimeout(function () { if (wrap.__vid === v && !wrap.classList.contains('playing')) clearVideo(wrap); }, 4000);
    return true;
  }

  var LABEL = { idle: '', thinking: 'thinking', done: 'done', angry: 'angry', sad: 'sad', listening: 'listening' };

  function tagFor(wrap, id, st) {
    var card = wrap.closest ? wrap.closest('.card') : null;
    if (!card) return;
    var tag = card.querySelector('.tag');
    if (!tag) return;
    if (!tag.__base) tag.__base = tag.textContent;
    var want = (st && st !== 'idle' && LABEL[st]) ? LABEL[st] : tag.__base;
    if (tag.textContent !== want) tag.textContent = want;   /* guard: DOM writes re-fire the observer */
    if (want !== tag.__base) tag.classList.add('react');
    else tag.classList.remove('react');
  }

  function apply(wrap, id, st) {
    st = st || 'idle';
    if (wrap.__st === st && wrap.getAttribute('data-react') === 'c-' + st) return;  /* no loop */
    wrap.__st = st;
    wrap.setAttribute('data-react', 'c-' + st);
    tagFor(wrap, id, st);
    var playing = playClip(wrap, id, st);
    if (!playing) wrap.setAttribute('data-react', 'c-' + st);
  }

  function all(selector, fn) {
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) fn(nodes[i], i);
  }

  /* public: build the rig on any image (the overlay does this at full size) */
  window.GuildRig = function (img, id) { return build(img, id); };
  window.GuildRigState = function (wrap, id, st) { if (wrap) apply(wrap, id, st || 'idle'); };

  /* the ten real desks, and nothing else: a caller can hand this function any
     string, so the id is checked here and never pasted into a selector raw */
  var REACT_IDS = { anvil: 1, compass: 1, quill: 1, lens: 1, reel: 1, echo: 1, reed: 1, assay: 1, tally: 1, finder: 1 };
  var REACT_STATES = { idle: 1, thinking: 1, done: 1, angry: 1, sad: 1, listening: 1 };

  /* public: set one agent's reaction */
  window.GuildReact = function (id, st) {
    var aid = String(id == null ? '' : id).toLowerCase().replace(/[^a-z]/g, '');
    if (!REACT_IDS[aid]) return;
    var s = String(st == null ? 'idle' : st).toLowerCase().replace(/[^a-z]/g, '');
    if (!REACT_STATES[s]) s = 'idle';
    STATE[aid] = s;
    var els;
    try {
      els = document.querySelectorAll('.card[data-agent="' + aid + '"] img.cav, .ctile[data-agent="' + aid + '"] img.cav, #deskAv');
    } catch (e) { return; }
    for (var i = 0; i < els.length; i++) {
      var img = els[i];
      if (img.id === 'deskAv' && img.__agent && img.__agent !== aid) continue;
      try {
        var wrap = build(img, aid);
        if (wrap) apply(wrap, aid, STATE[aid]);
      } catch (e2) {}
    }
  };

  /* public: clear every reaction back to idle after a delay */
  window.GuildReactReset = function (delay) {
    setTimeout(function () {
      all('.rw', function (w) {
        clearVideo(w);
        w.__st = 'idle';
        w.setAttribute('data-react', 'c-idle');
        tagFor(w, w.__agent, 'idle');
        var card = w.closest ? w.closest('.card') : null;
        if (card) { card.classList.remove('working'); card.classList.remove('done'); }
      });
      Object.keys(STATE).forEach(function (k) { STATE[k] = 'idle'; });
    }, delay || 0);
  };

  /* the desk header follows the open agent */
  window.GuildReactDesk = function (id) {
    var av = document.getElementById('deskAv');
    if (!av) return;
    var wrap = build(av, id);
    if (!wrap) return;
    if (wrap.__agent !== id) {
      clearVideo(wrap);
      if (wrap.parentNode) {
        wrap.parentNode.replaceChild(av, wrap);
        av.__rw = null;
        wrap = build(av, id);
      }
    }
    if (wrap) apply(wrap, id, STATE[id] || 'idle');
  };

  /* cards are rebuilt on every render — put the reaction back */
  function refresh() {
    all('.card[data-agent], .ctile[data-agent]', function (card) {
      var id = card.getAttribute('data-agent');
      var img = card.querySelector('img.cav');
      if (!img) return;
      var st = STATE[id] || 'idle';
      var wrap = build(img, id);
      if (wrap && wrap.__agent === id) apply(wrap, id, st);
    });
  }

  var crew = document.getElementById('crew');
  if (crew && window.MutationObserver) {
    new MutationObserver(refresh).observe(crew, { childList: true, subtree: true });
  }
  var deskAv = document.getElementById('deskAv');
  if (deskAv && window.MutationObserver) {
    new MutationObserver(function () { window.GuildReactDesk(deskAv.__agent || 'anvil'); })
      .observe(deskAv, { attributes: true, attributeFilter: ['src'] });
  }
  document.addEventListener('DOMContentLoaded', refresh);
  refresh();

  /* test hook: ?react=quill:thinking,compass:done — for screenshots and demos */
  var m = /[?&]react=([^&]+)/.exec(location.search || '');
  /* off unless debug is switched on, and only for known agents: a crafted value
     used to reach the DOM as a selector and throw */
  var REACT_OK = REACT_IDS;
  if (m && window.GuildDbgOn && window.GuildDbgOn()) {
    m[1].split(',').forEach(function (pair) {
      var bits = pair.split(':');
      var id = String(bits[0] || '').replace(/[^a-z]/gi, '');
      var st = String(bits[1] || 'idle').replace(/[^a-z]/gi, '');
      if (REACT_OK[id]) setTimeout(function () { try { window.GuildReact(id, st || 'idle'); } catch (e) {} }, 400);
    });
  }
})();
