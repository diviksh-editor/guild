/* Guild — timeline editor. A cut opens as tracks on a timeline: a clip track
   and a caption track, each edited on its own, with a playhead that runs them
   together. It replaces the settings panel behind the Edit button; if anything
   in here fails, the panel underneath stays on screen and still works. */
(function () {
  'use strict';
  var LS = 'guild.tl.v1';
  var WORD = 0.42;      /* seconds per word, the pace the renderer uses */
  var CAPWORDS = 4;     /* words in one caption block */
  var MINPPS = 26, MAXPPS = 90;

  var state = null, t = 0, playing = false, raf = 0, lastMs = 0, sel = null;
  var els = { cap: [], clip: [] };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function hash(s) { var h = 5381; s = String(s || ''); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'k' + (h >>> 0).toString(36); }
  function readMap() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function saveMap(m) { try { localStorage.setItem(LS, JSON.stringify(m)); } catch (e) {} }
  function fmt(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }

  /* The words the caption track is built from: the most caption-like line of the
     delivered cut, falling back to the whole message. */
  function captionSource(text) {
    var raw = String(text || '').replace(/\r/g, '');
    var lines = raw.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var best = '';
    for (var i = lines.length - 1; i >= 0; i--) {
      var L = lines[i];
      if (/https?:\/\//i.test(L)) continue;
      if (L.length > 90) continue;
      if (/[:#]/.test(L)) continue;
      best = L; break;
    }
    if (!best) best = raw.replace(/https?:\/\/\S+/g, ' ');
    return best.replace(/\s+/g, ' ').trim();
  }

  function build(text) {
    var key = hash(String(text || 'cut'));
    var map = readMap();
    if (map[key] && map[key].caps && map[key].clips) { map[key].key = key; return map[key]; }
    var src = captionSource(text);
    var words = src.split(' ').filter(Boolean).slice(0, 60);
    if (!words.length) words = ['cut'];
    var caps = [], i = 0, at = 0.4;
    while (i < words.length) {
      var take = Math.min(CAPWORDS, words.length - i);
      var d = take * WORD;
      caps.push({
        id: 'c' + caps.length,
        text: words.slice(i, i + take).join(' '),
        words: words.slice(i, i + take),
        start: +at.toFixed(2),
        dur: +d.toFixed(2)
      });
      at += d + 0.06;
      i += take;
    }
    var dur = +(at + 0.5).toFixed(2);
    var st = { key: key, dur: dur, pps: 0, clips: [{ id: 'v0', start: 0, dur: dur, label: 'Cut' }], caps: caps };
    map[key] = st; saveMap(map);
    return st;
  }

  function persist() { if (!state) return; var m = readMap(); m[state.key] = state; saveMap(m); }

  function prof() { try { return (window.GuildEditProfile && window.GuildEditProfile()) || null; } catch (e) { return null; } }

  /* ---------- build the screen ---------- */
  function paint() {
    var wrap = $('edBody');
    if (!wrap) return;
    wrap.innerHTML = '';
    els.cap = []; els.clip = [];

    var p = prof();
    var caps = (p && p.captions) || { on: true, size: 64, color: '#FFFFFF', box: true, position: 'bottom', upper: false };
    var aspect = (p && p.size) || [1080, 1920];

    var box = el('div', 'tlwrap');

    /* preview */
    var prev = el('div', 'tlprev');
    var frame = el('div', 'tlframe');
    var pw = 168, ph = Math.round(pw * aspect[1] / aspect[0]);
    frame.style.width = pw + 'px';
    frame.style.height = ph + 'px';
    var capEl = el('span', 'tlcap');
    capEl.id = 'tlCap';
    var fs = Math.max(9, Math.round((caps.size || 64) / 1080 * pw * 1.9));
    capEl.style.fontSize = fs + 'px';
    capEl.style.color = caps.color || '#fff';
    capEl.style.textTransform = caps.upper ? 'uppercase' : 'none';
    capEl.style.background = caps.box ? '#000' : 'transparent';
    capEl.style.padding = caps.box ? '3px 6px' : '0';
    if (caps.position === 'center') { capEl.style.top = '50%'; capEl.style.transform = 'translateY(-50%)'; }
    else if (caps.position === 'top') { capEl.style.top = '12%'; }
    else { capEl.style.bottom = '14%'; }
    frame.appendChild(capEl);
    prev.appendChild(frame);
    box.appendChild(prev);

    /* transport */
    var bar = el('div', 'tlbar');
    var play = el('button', 'tlplay', '▶');
    play.id = 'tlPlay';
    play.type = 'button';
    play.setAttribute('aria-label', 'Play');
    play.addEventListener('click', toggle);
    var time = el('span', 'tltime', '0:00 / ' + fmt(state.dur));
    time.id = 'tlTime';
    var zoom = el('div', 'tlzoom');
    var zo = el('button', '', '−'); zo.type = 'button'; zo.setAttribute('aria-label', 'Zoom out');
    zo.addEventListener('click', function () { setPps(state.pps - 12); });
    var zi = el('button', '', '+'); zi.type = 'button'; zi.setAttribute('aria-label', 'Zoom in');
    zi.addEventListener('click', function () { setPps(state.pps + 12); });
    zoom.appendChild(zo); zoom.appendChild(zi);
    bar.appendChild(play); bar.appendChild(time); bar.appendChild(zoom);
    box.appendChild(bar);

    /* timeline */
    var scroll = el('div', 'tlscroll');
    scroll.id = 'tlScroll';
    var inner = el('div', 'tlinner');
    inner.id = 'tlInner';
    var ruler = el('div', 'tlruler');
    ruler.id = 'tlRuler';
    inner.appendChild(ruler);

    var clipTrack = el('div', 'tltrack');
    clipTrack.appendChild(el('span', 'tltag', 'Clip'));
    var clipRow = el('div', 'tlrow');
    clipRow.id = 'tlClips';
    clipRow.style.position = 'absolute';
    clipRow.style.inset = '0';
    clipTrack.appendChild(clipRow);
    inner.appendChild(clipTrack);

    var capTrack = el('div', 'tltrack');
    capTrack.appendChild(el('span', 'tltag', 'Caption'));
    var capRow = el('div', 'tlrow');
    capRow.id = 'tlCaps';
    capRow.style.position = 'absolute';
    capRow.style.inset = '0';
    capTrack.appendChild(capRow);
    inner.appendChild(capTrack);

    var head = el('div', 'tlhead');
    head.id = 'tlHead';
    inner.appendChild(head);

    scroll.appendChild(inner);
    box.appendChild(scroll);

    /* what is selected */
    var selBox = el('div', 'tlsel');
    selBox.id = 'tlSel';
    selBox.hidden = true;
    box.appendChild(selBox);

    /* tools */
    var tools = el('div', 'tltools');
    var split = el('button', '', 'Split clip'); split.type = 'button';
    split.addEventListener('click', splitClip);
    var addc = el('button', '', 'Add caption'); addc.type = 'button';
    addc.addEventListener('click', addCaption);
    var sett = el('button', '', 'Settings'); sett.type = 'button';
    sett.addEventListener('click', showPanel);
    tools.appendChild(split); tools.appendChild(addc); tools.appendChild(sett);
    box.appendChild(tools);

    var note = el('p', 'ednote', 'Tracks move together on the playhead. Tap the timeline to scrub, drag to move the playhead. Effects are asked for in the chat with Reel.');
    box.appendChild(note);

    wrap.appendChild(box);

    if (!state.pps) setPps(Math.max(MINPPS, Math.min(MAXPPS, Math.floor((scroll.clientWidth || 350) / state.dur))), true);
    layout();
    bindScrub(scroll);
    draw();
  }

  function setPps(v, quiet) {
    state.pps = Math.max(MINPPS, Math.min(MAXPPS, Math.round(v)));
    persist();
    if (!quiet) layout(), draw();
  }

  /* blocks and ruler get their geometry from pps */
  function layout() {
    var pps = state.pps, inner = $('tlInner'), ruler = $('tlRuler');
    if (!inner || !ruler) return;
    var w = Math.ceil(state.dur * pps) + 24;
    inner.style.width = w + 'px';

    ruler.innerHTML = '';
    var step = pps >= 60 ? 1 : 2;
    for (var s = 0; s <= state.dur; s += step) {
      var tick = el('i');
      tick.style.left = (s * pps) + 'px';
      ruler.appendChild(tick);
      var lab = el('b', '', s + 's');
      lab.style.left = (s * pps + 2) + 'px';
      ruler.appendChild(lab);
    }

    var clipRow = $('tlClips'), capRow = $('tlCaps');
    clipRow.innerHTML = ''; capRow.innerHTML = '';
    els.clip = []; els.cap = [];

    state.clips.forEach(function (c) {
      var b = el('div', 'tlblk clip', c.label || 'Cut');
      b.style.left = (c.start * pps) + 'px';
      b.style.width = Math.max(18, c.dur * pps - 2) + 'px';
      b.dataset.id = c.id;
      b.addEventListener('click', function (ev) { ev.stopPropagation(); pick('clip', c.id); });
      clipRow.appendChild(b);
      els.clip.push({ id: c.id, node: b });
    });

    state.caps.forEach(function (c) {
      var b = el('div', 'tlblk cap', c.text);
      b.style.left = (c.start * pps) + 'px';
      b.style.width = Math.max(14, c.dur * pps - 1) + 'px';
      b.dataset.id = c.id;
      b.addEventListener('click', function (ev) { ev.stopPropagation(); pick('cap', c.id); });
      capRow.appendChild(b);
      els.cap.push({ id: c.id, node: b });
    });

    var head = $('tlHead');
    if (head) head.style.height = '100%';
  }

  function activeCap() {
    for (var i = 0; i < state.caps.length; i++) {
      var c = state.caps[i];
      if (t >= c.start && t < c.start + c.dur) return c;
    }
    return null;
  }

  function draw() {
    var pps = state.pps;
    var head = $('tlHead');
    if (head) head.style.left = (t * pps) + 'px';

    els.clip.forEach(function (b) {
      var c = state.clips.filter(function (x) { return x.id === b.id; })[0];
      if (!c) return;
      var on = t >= c.start && t < c.start + c.dur;
      b.node.className = 'tlblk clip' + (on ? ' on' : '') + (sel && sel.kind === 'clip' && sel.id === c.id ? ' pick' : '');
    });
    els.cap.forEach(function (b) {
      var c = state.caps.filter(function (x) { return x.id === b.id; })[0];
      if (!c) return;
      var on = t >= c.start && t < c.start + c.dur;
      b.node.className = 'tlblk cap' + (on ? ' on' : '') + (sel && sel.kind === 'cap' && sel.id === c.id ? ' pick' : '');
    });

    var time = $('tlTime');
    if (time) time.textContent = fmt(t) + ' / ' + fmt(state.dur);

    var capEl = $('tlCap');
    if (capEl) {
      var c = activeCap();
      capEl.innerHTML = '';
      if (!c) { capEl.style.display = 'none'; }
      else {
        capEl.style.display = 'inline-block';
        var k = Math.floor((t - c.start) / WORD);
        if (k < 0) k = 0;
        if (k > c.words.length - 1) k = c.words.length - 1;
        var pr = prof();
        var accent = (pr && pr.style && pr.style.accent) || '#FFD400';
        c.words.forEach(function (w, i) {
          var sp = el('span', '', w + ' ');
          if (i === k) sp.style.color = accent;
          capEl.appendChild(sp);
        });
      }
    }
    if (playing) keepVisible();
  }

  function keepVisible() {
    var sc = $('tlScroll');
    if (!sc) return;
    var x = t * state.pps;
    if (x < sc.scrollLeft + 20 || x > sc.scrollLeft + sc.clientWidth - 30) {
      sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.55);
    }
  }

  /* ---------- playhead ---------- */
  function bindScrub(sc) {
    var down = false;
    function at(ev) {
      var r = sc.getBoundingClientRect();
      var x = ev.clientX - r.left + sc.scrollLeft;
      t = Math.max(0, Math.min(state.dur, x / state.pps));
      draw();
    }
    function start(ev) {
      down = true; stop();
      if (sc.setPointerCapture && ev.pointerId != null) { try { sc.setPointerCapture(ev.pointerId); } catch (e) {} }
      at(ev);
    }
    function move(ev) { if (down) at(ev); }
    function end() { down = false; }
    if (window.PointerEvent) {
      sc.addEventListener('pointerdown', start);
      sc.addEventListener('pointermove', move);
      sc.addEventListener('pointerup', end);
      sc.addEventListener('pointercancel', end);
    } else {
      sc.addEventListener('mousedown', start);
      sc.addEventListener('mousemove', move);
      sc.addEventListener('mouseup', end);
      sc.addEventListener('touchstart', function (ev) { start(ev.touches[0]); }, { passive: true });
      sc.addEventListener('touchmove', function (ev) { move(ev.touches[0]); }, { passive: true });
      sc.addEventListener('touchend', end);
    }
  }

  function toggle() { playing ? stop() : play(); }
  function play() {
    if (playing) return;
    if (t >= state.dur - 0.02) t = 0;
    playing = true; lastMs = 0;
    var btn = $('tlPlay');
    if (btn) { btn.textContent = '❚❚'; btn.setAttribute('aria-label', 'Pause'); }
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    var btn = $('tlPlay');
    if (btn) { btn.textContent = '▶'; btn.setAttribute('aria-label', 'Play'); }
  }
  function tick(ms) {
    if (!playing) return;
    if (!lastMs) lastMs = ms;
    var dt = Math.min(0.1, (ms - lastMs) / 1000);
    lastMs = ms;
    t += dt;
    if (t >= state.dur) { t = state.dur; draw(); stop(); return; }
    draw();
    raf = requestAnimationFrame(tick);
  }

  /* ---------- editing ---------- */
  function pick(kind, id) {
    sel = { kind: kind, id: id };
    var box = $('tlSel');
    if (!box) return;
    box.innerHTML = '';
    box.hidden = false;
    if (kind === 'cap') {
      var c = state.caps.filter(function (x) { return x.id === id; })[0];
      if (!c) return;
      var lbl = el('div', 'tlselh', 'Caption · ' + fmt(c.start) + ' – ' + fmt(c.start + c.dur));
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.value = c.text;
      inp.setAttribute('aria-label', 'Caption text');
      inp.addEventListener('input', function () {
        c.text = inp.value;
        c.words = inp.value.split(' ').filter(Boolean);
        var b = els.cap.filter(function (x) { return x.id === c.id; })[0];
        if (b) b.node.textContent = c.text;
        persist(); draw();
      });
      var del = el('button', 'tlmini', 'Delete');
      del.type = 'button';
      del.addEventListener('click', function () {
        state.caps = state.caps.filter(function (x) { return x.id !== c.id; });
        sel = null; box.hidden = true; persist(); layout(); draw();
      });
      box.appendChild(lbl); box.appendChild(inp); box.appendChild(del);
    } else {
      var k = state.clips.filter(function (x) { return x.id === id; })[0];
      if (!k) return;
      var lbl2 = el('div', 'tlselh', 'Clip · ' + fmt(k.start) + ' – ' + fmt(k.start + k.dur));
      var inp2 = document.createElement('input');
      inp2.type = 'text';
      inp2.value = k.label || 'Cut';
      inp2.setAttribute('aria-label', 'Clip name');
      inp2.addEventListener('input', function () {
        k.label = inp2.value;
        var b = els.clip.filter(function (x) { return x.id === k.id; })[0];
        if (b) b.node.textContent = k.label;
        persist();
      });
      box.appendChild(lbl2); box.appendChild(inp2);
    }
    draw();
  }

  function splitClip() {
    var at = Math.round(t * 100) / 100;
    var hit = state.clips.filter(function (c) { return at > c.start + 0.2 && at < c.start + c.dur - 0.2; })[0];
    if (!hit) { if (window.GuildToast) window.GuildToast('Put the playhead inside a clip first'); return; }
    var a = { id: hit.id, start: hit.start, dur: +(at - hit.start).toFixed(2), label: hit.label };
    var b = { id: 'v' + Date.now().toString(36), start: at, dur: +(hit.start + hit.dur - at).toFixed(2), label: hit.label + ' 2' };
    state.clips = state.clips.filter(function (c) { return c.id !== hit.id; }).concat([a, b]);
    state.clips.sort(function (x, y) { return x.start - y.start; });
    persist(); layout(); draw();
    if (window.GuildToast) window.GuildToast('Clip split at ' + fmt(at));
  }

  function addCaption() {
    var at = Math.round(t * 100) / 100;
    var c = { id: 'c' + Date.now().toString(36), text: 'new line', words: ['new', 'line'], start: at, dur: 1.2 };
    state.caps.push(c);
    state.caps.sort(function (x, y) { return x.start - y.start; });
    persist(); layout(); draw(); pick('cap', c.id);
  }

  function showPanel() {
    stop();
    if (window.GuildEditPaint) window.GuildEditPaint();
    var wrap = $('edBody');
    if (!wrap) return;
    var back = el('button', 'btn wide', 'Back to timeline');
    back.type = 'button';
    back.addEventListener('click', function () { if (window.GuildTimelineOpen) window.GuildTimelineOpen(); });
    wrap.insertBefore(back, wrap.firstChild ? wrap.firstChild.nextSibling : null);
  }

  /* ---------- entry ---------- */
  function open(text) {
    state = build(text);
    t = (state.caps[0] && state.caps[0].start) || 0;
    sel = null; playing = false;
    paint();
  }
  /* move the playhead to a time, in seconds — used by the transport and by tests */
  window.GuildTimelineSeek = function (s) {
    if (!state) return null;
    t = Math.max(0, Math.min(state.dur, Number(s) || 0));
    draw();
    return t;
  };
  window.GuildTimelineState = function () { return state; };
  window.GuildTimelineOpen = function (text) {
    try { if (!text && state) { paint(); return; } open(text); }
    catch (e) { if (window.GuildEditPaint) window.GuildEditPaint(); }
  };

  /* Wrap the panel editor: it paints first, so a failure here leaves it up. */
  var panelOpen = window.GuildEditOpen;
  window.GuildEditOpen = function (jobText) {
    if (panelOpen) panelOpen(jobText);
    try { open(jobText); } catch (e) { if (window.GuildEditPaint) window.GuildEditPaint(); }
  };
})();
