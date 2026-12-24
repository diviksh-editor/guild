/* Guild — timeline editor. A cut opens as layers on one shared timeline: video,
   image, PNG overlay, line animation, captions, voice, music. Every layer is a
   row with its own in and out, and one playhead runs them together.
   It replaces the settings panel behind the Edit button; if anything here
   throws, the panel underneath stays on screen and still works. */
(function () {
  'use strict';
  var LS = 'guild.tl.v2';
  var WORD = 0.42;      /* seconds per word, the pace the renderer uses */
  var CAPWORDS = 4;
  var MINPPS = 22, MAXPPS = 90;

  var TRACKS = [
    { id: 'video', label: 'Video', kind: 'clip' },
    { id: 'image', label: 'Image', kind: 'media' },
    { id: 'png', label: 'PNG', kind: 'media' },
    { id: 'line', label: 'Line', kind: 'fx' },
    { id: 'caption', label: 'Caption', kind: 'cap' },
    { id: 'voice', label: 'Voice', kind: 'audio' },
    { id: 'music', label: 'Music', kind: 'audio' }
  ];

  var state = null, t = 0, playing = false, raf = 0, lastMs = 0, sel = null;
  var nodes = {};            /* blockId -> element */
  var capSig = '';           /* what the preview caption last showed */

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function hash(s) { var h = 5381; s = String(s || ''); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'k' + (h >>> 0).toString(36); }
  function readMap() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function saveMap(m) { try { localStorage.setItem(LS, JSON.stringify(m)); } catch (e) {} }
  function persist() {
    if (!state) return;
    var m = readMap();
    var slim = JSON.parse(JSON.stringify(state));
    /* audio data URLs stay in memory: they would blow the phone's quota */
    ['voice', 'music'].forEach(function (k) {
      (slim.tracks[k].blocks || []).forEach(function (b) { if (b.src && b.src.indexOf('data:') === 0) b.src = ''; });
    });
    m[state.key] = slim;
    saveMap(m);
  }
  function fmt(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function byStart(a, b) { return a.start - b.start; }
  function prof() { try { return (window.GuildEditProfile && window.GuildEditProfile()) || {}; } catch (e) { return {}; } }
  function uid(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100).toString(36); }

  /* the caption-like line of the delivered cut */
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

  function emptyTracks() {
    var o = {};
    TRACKS.forEach(function (tr) { o[tr.id] = { blocks: [] }; });
    return o;
  }

  function build(text) {
    var key = hash(String(text || 'cut'));
    var map = readMap();
    if (map[key] && map[key].tracks) { map[key].key = key; return map[key]; }
    var p = prof();
    var src = captionSource(text);
    var words = src.split(' ').filter(Boolean).slice(0, 60);
    if (!words.length) words = ['cut'];

    var caps = [], i = 0, at = 0.4;
    while (i < words.length) {
      var take = Math.min(CAPWORDS, words.length - i);
      var d = take * WORD;
      caps.push({ id: 'c' + caps.length, text: words.slice(i, i + take).join(' '), words: words.slice(i, i + take), start: r2(at), dur: r2(d), src: '' });
      at += d + 0.06;
      i += take;
    }
    var dur = r2(at + 0.5);

    var tr = emptyTracks();
    tr.video.blocks = [{ id: uid('v'), start: 0, dur: dur, label: 'Cut', src: '' }];
    tr.caption.blocks = caps;
    tr.line.blocks = [{ id: uid('l'), start: caps[0].start, dur: r2(caps[caps.length - 1].start + caps[caps.length - 1].dur - caps[0].start), label: 'Pop', fx: (p.style && p.style.entrance) || 'pop' }];
    if (p.music_gain_db != null || (p.music && p.music.on)) tr.music.blocks = [{ id: uid('m'), start: 0, dur: dur, label: 'Bed', src: '' }];
    if (p.image && p.image.data) tr.image.blocks = [{ id: uid('i'), start: 0, dur: dur, label: p.image.name || 'Image', src: p.image.data }];

    var st = { key: key, dur: dur, pps: 0, tracks: tr };
    map[key] = st; saveMap(map);
    return st;
  }

  /* ---------- screen ---------- */
  function paint() {
    var wrap = $('edBody');
    if (!wrap) return;
    wrap.innerHTML = '';
    nodes = {}; capSig = '';

    var p = prof();
    var caps = p.captions || { size: 64, color: '#FFFFFF', box: true, position: 'bottom', upper: false };
    var aspect = p.size || [1080, 1920];

    var box = el('div', 'tlwrap');
    var au = document.createElement('audio');
    au.id = 'tlAudio';
    au.preload = 'auto';
    au.style.display = 'none';
    box.appendChild(au);

    /* preview */
    var prev = el('div', 'tlprev');
    var frame = el('div', 'tlframe');
    var pw = 116, ph = Math.round(pw * aspect[1] / aspect[0]);
    frame.style.width = pw + 'px';
    frame.style.height = ph + 'px';
    var ov = el('div', 'tlov');
    ov.id = 'tlOv';
    frame.appendChild(ov);
    var capEl = el('span', 'tlcap');
    capEl.id = 'tlCap';
    var fs = Math.max(9, Math.round((caps.size || 64) / 1080 * pw * 1.9));
    capEl.style.fontSize = fs + 'px';
    capEl.style.color = caps.color || '#fff';
    capEl.style.textTransform = caps.upper ? 'uppercase' : 'none';
    capEl.style.background = caps.box ? '#000' : 'transparent';
    capEl.style.padding = caps.box ? '3px 5px' : '0';
    if (caps.position === 'center') { capEl.style.top = '50%'; capEl.style.transform = 'translateY(-50%)'; }
    else if (caps.position === 'top') { capEl.style.top = '12%'; }
    else { capEl.style.bottom = '14%'; }
    frame.appendChild(capEl);
    prev.appendChild(frame);
    box.appendChild(prev);

    /* transport */
    var bar = el('div', 'tlbar');
    var play = el('button', 'tlplay', '▶');
    play.id = 'tlPlay'; play.type = 'button';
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

    TRACKS.forEach(function (tr) {
      var row = el('div', 'tltrack');
      row.dataset.track = tr.id;
      row.appendChild(el('span', 'tltag', tr.label));
      var lane = el('div', 'tllane');
      lane.id = 'lane-' + tr.id;
      row.appendChild(lane);
      inner.appendChild(row);
    });

    var head = el('div', 'tlhead');
    head.id = 'tlHead';
    inner.appendChild(head);

    scroll.appendChild(inner);
    box.appendChild(scroll);

    var selBox = el('div', 'tlsel');
    selBox.id = 'tlSel';
    selBox.hidden = true;
    box.appendChild(selBox);

    var tools = el('div', 'tltools');
    var split = el('button', '', 'Split'); split.type = 'button';
    split.addEventListener('click', splitBlock);
    var addc = el('button', '', 'Add caption'); addc.type = 'button';
    addc.addEventListener('click', function () { addBlock('caption'); });
    var job = el('button', '', 'Copy job'); job.type = 'button';
    job.addEventListener('click', copyJob);
    var sett = el('button', '', 'Settings'); sett.type = 'button';
    sett.addEventListener('click', showPanel);
    tools.appendChild(split); tools.appendChild(addc); tools.appendChild(job); tools.appendChild(sett);
    box.appendChild(tools);

    box.appendChild(el('p', 'ednote', 'One playhead runs every layer. Tap the timeline to scrub, tap a block to trim it. Effects are asked for in the chat with Reel.'));

    wrap.appendChild(box);

    if (!state.pps) setPps(Math.max(MINPPS, Math.min(MAXPPS, Math.floor((scroll.clientWidth || 350) / state.dur))), true);
    layout();
    bindScrub(scroll);
    draw();
  }

  function setPps(v, quiet) {
    state.pps = Math.max(MINPPS, Math.min(MAXPPS, Math.round(v)));
    persist();
    if (!quiet) { layout(); draw(); }
  }

  function layout() {
    var pps = state.pps, inner = $('tlInner'), ruler = $('tlRuler');
    if (!inner || !ruler) return;
    inner.style.width = Math.ceil(state.dur * pps) + 24 + 'px';

    ruler.innerHTML = '';
    var step = pps >= 60 ? 1 : (pps >= 34 ? 2 : 4);
    for (var s = 0; s <= state.dur; s += step) {
      var tick = el('i'); tick.style.left = (s * pps) + 'px'; ruler.appendChild(tick);
      var lab = el('b', '', s + 's'); lab.style.left = (s * pps + 2) + 'px'; ruler.appendChild(lab);
    }

    nodes = {};
    TRACKS.forEach(function (tr) {
      var lane = $('lane-' + tr.id);
      if (!lane) return;
      lane.innerHTML = '';
      var blocks = (state.tracks[tr.id].blocks || []).slice().sort(byStart);
      blocks.forEach(function (b) {
        var node = el('div', 'tlblk ' + tr.kind, (tr.kind === 'cap' ? (b.text || 'line') : (b.label || tr.label)));
        node.style.left = (b.start * pps) + 'px';
        node.style.width = Math.max(14, b.dur * pps - 1) + 'px';
        node.dataset.id = b.id;
        node.dataset.track = tr.id;
        node.addEventListener('click', function (ev) { ev.stopPropagation(); pick(tr.id, b.id); });
        lane.appendChild(node);
        nodes[b.id] = node;
      });
      if (!blocks.length) {
        var add = el('button', 'tladd', '+ ' + tr.label);
        add.type = 'button';
        add.addEventListener('click', function (ev) { ev.stopPropagation(); addBlock(tr.id); });
        lane.appendChild(add);
      }
    });
  }

  function activeIn(trackId) {
    var list = state.tracks[trackId].blocks || [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (t >= b.start && t < b.start + b.dur) return b;
    }
    return null;
  }

  function draw() {
    var pps = state.pps;
    var head = $('tlHead');
    if (head) head.style.left = (t * pps) + 'px';

    TRACKS.forEach(function (tr) {
      var on = activeIn(tr.id);
      (state.tracks[tr.id].blocks || []).forEach(function (b) {
        var node = nodes[b.id];
        if (!node) return;
        var cls = 'tlblk ' + tr.kind + ((on && on.id === b.id) ? ' on' : '') + ((sel && sel.id === b.id) ? ' pick' : '');
        if (node.className !== cls) node.className = cls;
      });
    });

    var time = $('tlTime');
    if (time) time.textContent = fmt(t) + ' / ' + fmt(state.dur);

    /* image / png overlays sit over the frame while their block is live */
    var ov = $('tlOv');
    if (ov) {
      var top = activeIn('png') || activeIn('image');
      var sig = top ? top.id : '';
      if (ov.dataset.sig !== sig) {
        ov.dataset.sig = sig;
        ov.innerHTML = '';
        if (top) {
          if (top.src) {
            var im = document.createElement('img');
            im.src = top.src; im.alt = top.label || 'overlay';
            ov.appendChild(im);
          } else {
            ov.appendChild(el('span', 'tlovph', top.label || 'overlay'));
          }
        }
      }
    }

    /* captions: rebuild only when the live line or the live word changes */
    var capEl = $('tlCap');
    if (capEl) {
      var c = activeIn('caption');
      var k = c ? Math.min(c.words.length - 1, Math.max(0, Math.floor((t - c.start) / WORD))) : -1;
      var sig2 = c ? c.id + ':' + k + ':' + (c.text || '') : '';
      if (sig2 !== capSig) {
        capSig = sig2;
        capEl.innerHTML = '';
        if (!c) { capEl.style.display = 'none'; }
        else {
          capEl.style.display = 'inline-block';
          var p = prof();
          var accent = (p.style && p.style.accent) || '#FFD400';
          var fx = activeIn('line');
          if (fx) capEl.classList.add('anim-' + (fx.fx || 'pop'));
          else capEl.classList.remove('anim-pop', 'anim-fade');
          c.words.forEach(function (w, i) {
            var sp = el('span', i === k ? 'on' : '', w);
            if (i === k) sp.style.color = accent;
            capEl.appendChild(sp);
          });
        }
      }
    }
    if (playing) { syncAudio(false); keepVisible(); }
  }

  function keepVisible() {
    var sc = $('tlScroll');
    if (!sc) return;
    var x = t * state.pps;
    if (x < sc.scrollLeft + 20 || x > sc.scrollLeft + sc.clientWidth - 30) sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.55);
  }

  /* ---------- playhead ---------- */
  function bindScrub(sc) {
    var down = false;
    function at(ev) {
      var r = sc.getBoundingClientRect();
      t = Math.max(0, Math.min(state.dur, (ev.clientX - r.left + sc.scrollLeft) / state.pps));
      draw();
      if (!playing) syncAudio(true);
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

  /* the voice or music block under the playhead, if it has a file */
  function liveAudio() {
    var list = ['voice', 'music'];
    for (var i = 0; i < list.length; i++) {
      var b = activeIn(list[i]);
      if (b && b.src) return b;
    }
    return null;
  }
  function syncAudio(restart) {
    var au = $('tlAudio');
    if (!au) return;
    var b = liveAudio();
    try {
      if (!b) { au.pause(); au.removeAttribute('src'); au.dataset.block = ''; return; }
      if (au.dataset.block !== b.id) { au.dataset.block = b.id; au.src = b.src; restart = true; }
      var want = Math.max(0, t - b.start);
      if (restart || Math.abs((au.currentTime || 0) - want) > 0.25) au.currentTime = want;
      if (playing && au.paused) { var pr = au.play(); if (pr && pr.catch) pr.catch(function () {}); }
      if (!playing && !au.paused) au.pause();
    } catch (e) {}
  }

  function toggle() { playing ? stop() : play(); }
  function play() {
    if (playing) return;
    if (t >= state.dur - 0.02) t = 0;
    playing = true; lastMs = 0;
    var btn = $('tlPlay');
    if (btn) { btn.textContent = '❚❚'; btn.setAttribute('aria-label', 'Pause'); }
    syncAudio(true);
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    try { var au = $('tlAudio'); if (au) au.pause(); } catch (e) {}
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
  function blockOf(trackId, id) {
    return (state.tracks[trackId].blocks || []).filter(function (b) { return b.id === id; })[0] || null;
  }

  function pick(trackId, id) {
    sel = { track: trackId, id: id };
    var box = $('tlSel');
    if (!box) return;
    var b = blockOf(trackId, id);
    if (!b) return;
    var tr = TRACKS.filter(function (x) { return x.id === trackId; })[0] || { label: trackId, kind: 'clip' };
    box.innerHTML = '';
    box.hidden = false;
    box.appendChild(el('div', 'tlselh', tr.label + ' · ' + fmt(b.start) + ' – ' + fmt(b.start + b.dur)));

    var name = document.createElement('input');
    name.type = 'text';
    name.setAttribute('aria-label', tr.label + ' block');
    name.value = (tr.kind === 'cap') ? b.text : (b.label || '');
    name.addEventListener('input', function () {
      if (tr.kind === 'cap') { b.text = name.value; b.words = name.value.split(' ').filter(Boolean); capSig = ''; }
      else b.label = name.value;
      var node = nodes[b.id];
      if (node && tr.kind !== 'cap') node.textContent = b.label;
      persist(); draw();
    });
    box.appendChild(name);

    if (tr.kind === 'fx') {
      var fx = document.createElement('div');
      fx.className = 'tlseg';
      [['pop', 'Pop'], ['fade', 'Fade'], ['none', 'None']].forEach(function (o) {
        var btn = el('button', (b.fx || 'pop') === o[0] ? 'on' : '', o[1]);
        btn.type = 'button';
        btn.addEventListener('click', function () { b.fx = o[0]; capSig = ''; persist(); pick(trackId, id); draw(); });
        fx.appendChild(btn);
      });
      box.appendChild(fx);
    }

    if (tr.kind === 'media') {
      var lbl = el('label', 'tlfile', b.src ? 'Replace file' : 'Choose file');
      var inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      inp.hidden = true;
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        if (f.size > 3 * 1024 * 1024) { if (window.GuildToast) window.GuildToast('Keep it under 3 MB'); return; }
        var rd = new FileReader();
        rd.onload = function () { b.src = String(rd.result); b.label = f.name; persist(); layout(); pick(trackId, id); draw(); };
        rd.readAsDataURL(f);
      });
      lbl.appendChild(inp);
      box.appendChild(lbl);
    }

    if (tr.kind === 'audio') {
      var albl = el('label', 'tlfile', b.src ? 'Replace audio' : 'Choose audio');
      var ainp = document.createElement('input');
      ainp.type = 'file';
      ainp.accept = 'audio/*';
      ainp.hidden = true;
      ainp.addEventListener('change', function () {
        var f = ainp.files && ainp.files[0];
        if (!f) return;
        if (f.size > 4 * 1024 * 1024) { if (window.GuildToast) window.GuildToast('Keep it under 4 MB'); return; }
        var rd = new FileReader();
        rd.onload = function () {
          b.src = String(rd.result);
          b.label = f.name;
          var node = nodes[b.id];
          if (node) node.textContent = b.label;
          pick(trackId, id); draw(); syncAudio(true);
        };
        rd.readAsDataURL(f);
      });
      albl.appendChild(ainp);
      box.appendChild(albl);
    }

    var row = el('div', 'tlbtns');
    var startB = el('button', 'tlmini', 'Start here'); startB.type = 'button';
    startB.addEventListener('click', function () {
      var end = b.start + b.dur;
      b.start = r2(Math.min(t, end - 0.2));
      b.dur = r2(end - b.start);
      persist(); layout(); pick(trackId, id); draw();
    });
    var endB = el('button', 'tlmini', 'End here'); endB.type = 'button';
    endB.addEventListener('click', function () {
      b.dur = r2(Math.max(0.2, t - b.start));
      persist(); layout(); pick(trackId, id); draw();
    });
    var del = el('button', 'tlmini', 'Delete'); del.type = 'button';
    del.addEventListener('click', function () {
      state.tracks[trackId].blocks = state.tracks[trackId].blocks.filter(function (x) { return x.id !== b.id; });
      sel = null; box.hidden = true; persist(); layout(); draw();
    });
    row.appendChild(startB); row.appendChild(endB); row.appendChild(del);
    box.appendChild(row);
    draw();
  }

  function addBlock(trackId) {
    var tr = TRACKS.filter(function (x) { return x.id === trackId; })[0];
    if (!tr) return;
    var b = { id: uid(trackId[0]), start: r2(t), dur: 2, label: tr.label, src: '' };
    if (tr.kind === 'cap') { b.text = 'new line'; b.words = ['new', 'line']; b.dur = 1.2; }
    if (tr.kind === 'fx') b.fx = 'pop';
    state.tracks[trackId].blocks.push(b);
    state.tracks[trackId].blocks.sort(byStart);
    if (b.start + b.dur > state.dur) state.dur = r2(b.start + b.dur + 0.2);
    persist(); layout(); pick(trackId, b.id); draw();
  }

  function splitBlock() {
    var at = r2(t);
    var hit = null, hitTrack = null;
    TRACKS.forEach(function (tr) {
      if (hit) return;
      (state.tracks[tr.id].blocks || []).forEach(function (b) {
        if (!hit && at > b.start + 0.2 && at < b.start + b.dur - 0.2) { hit = b; hitTrack = tr.id; }
      });
    });
    if (!hit) { if (window.GuildToast) window.GuildToast('Put the playhead inside a block first'); return; }
    var a = { id: hit.id, start: hit.start, dur: r2(at - hit.start), label: hit.label, text: hit.text, words: hit.words, src: hit.src, fx: hit.fx };
    var b2 = { id: uid('s'), start: at, dur: r2(hit.start + hit.dur - at), label: (hit.label || '') + ' 2', text: hit.text, words: hit.words, src: hit.src, fx: hit.fx };
    state.tracks[hitTrack].blocks = state.tracks[hitTrack].blocks.filter(function (x) { return x.id !== hit.id; }).concat([a, b2]).sort(byStart);
    persist(); layout(); draw();
    if (window.GuildToast) window.GuildToast('Split at ' + fmt(at));
  }

  /* the renderer's job, built from the tracks */
  function job() {
    var p = prof() || {};
    var caps = (state.tracks.caption.blocks || []).slice().sort(byStart);
    var scenes = (state.tracks.video.blocks || []).slice().sort(byStart).map(function (b) {
      var txt = caps.filter(function (c) { return c.start >= b.start && c.start < b.start + b.dur; })
        .map(function (c) { return c.text; }).join(' ');
      return { image_url: b.src || '', text: txt, min_seconds: b.dur, zoom: p.zoom || 'in' };
    });
    var music = (state.tracks.music.blocks || [])[0] || null;
    return {
      job_id: state.key,
      fps: p.fps || 30,
      size: p.size || [1080, 1920],
      captions: p.captions || {},
      style: p.style || {},
      voice: p.voice || '',
      voice_rate: p.voice_rate || '+0%',
      music_url: (music && music.src) || '',
      music_gain_db: p.music_gain_db == null ? -20 : p.music_gain_db,
      scenes: scenes,
      overlays: (state.tracks.image.blocks || []).concat(state.tracks.png.blocks || []).map(function (b) {
        return { url: b.src || '', label: b.label || '', start: b.start, end: r2(b.start + b.dur) };
      })
    };
  }

  function copyJob() {
    var text = JSON.stringify(job(), null, 2);
    function done(ok) { if (window.GuildToast) window.GuildToast(ok ? 'Job copied' : 'Copy failed'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta); done(ok);
    }
  }

  function showPanel() {
    stop();
    if (window.GuildEditPaint) window.GuildEditPaint();
    var wrap = $('edBody');
    if (!wrap) return;
    var back = el('button', 'btn wide', 'Back to timeline');
    back.type = 'button';
    back.addEventListener('click', function () { if (window.GuildTimelineOpen) window.GuildTimelineOpen(); });
    wrap.insertBefore(back, wrap.firstChild);
  }

  /* ---------- entry ---------- */
  function open(text) {
    state = build(text);
    t = (state.tracks.caption.blocks[0] && state.tracks.caption.blocks[0].start) || 0;
    sel = null; playing = false;
    paint();
  }
  window.GuildTimelineOpen = function (text) {
    try { if (!text && state) { paint(); return; } open(text); }
    catch (e) { if (window.GuildEditPaint) window.GuildEditPaint(); }
  };
  window.GuildTimelineSeek = function (s) {
    if (!state) return null;
    t = Math.max(0, Math.min(state.dur, Number(s) || 0));
    draw();
    return t;
  };
  window.GuildTimelineState = function () { return state; };
  window.GuildTimelineJob = function () { return job(); };

  /* Wrap the panel editor: it paints first, so a failure here leaves it up. */
  var panelOpen = window.GuildEditOpen;
  window.GuildEditOpen = function (jobText) {
    if (panelOpen) panelOpen(jobText);
    try { open(jobText); } catch (e) { if (window.GuildEditPaint) window.GuildEditPaint(); }
  };
})();
