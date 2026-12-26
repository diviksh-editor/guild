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
    /* a video file lives in IndexedDB, not in the saved state: the block keeps
       the pointer, and the object URL is rebuilt when the timeline opens */
    (slim.tracks.video.blocks || []).forEach(function (b) { if (b.src && b.src.indexOf('blob:') === 0) b.src = ''; });
    m[state.key] = slim;
    saveMap(m);
  }
  function fmt(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function byStart(a, b) { return a.start - b.start; }
  /* the preset decides typeface and structure; the colours come from the
     project's own colour settings, so changing a colour in the panel reaches the
     export instead of being overridden by the preset */
  function preset() {
    var p = null;
    try { p = (window.GuildPresetById && window.GuildPresetById(state && state.capStyle)) || null; } catch (e) { p = null; }
    if (!p) return null;
    var q = null;
    try { q = JSON.parse(JSON.stringify(p)); } catch (e) { q = p; }
    q.cap = q.cap || {};
    var c = (state && state.colors) || {};
    if (c.text) { q.cap.color = c.text; q.style = q.style || {}; q.style.base = c.text; }
    if (c.hi) { q.cap.highlight = c.hi; q.style = q.style || {}; q.style.accent = c.hi; }
    return q;
  }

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
    /* the writer's own scaffolding is not dialogue: "Suno, main script bana raha
       hoon:" and "Beat 3:" were being burned into the video as captions */
    best = best.replace(/^(?:suno|theek hai|ok|yeh lo|here)[^:]{0,60}:\s*/i, '');
    best = best.replace(/\b(?:hook|beat\s*\d+|scene\s*\d+)\s*:\s*/gi, '');
    best = best.replace(/[\u201c\u201d"]/g, '');
    return best.replace(/\s+/g, ' ').trim();
  }

  /* split into spoken lines: sentence ends first, commas inside a long sentence,
     and never a line longer than seven words */
  function captionLines(words) {
    var sents = [], cur = [];
    words.forEach(function (w) {
      cur.push(w);
      if (/[.!?\u0964]$/.test(w)) { sents.push(cur); cur = []; }
    });
    if (cur.length) sents.push(cur);
    var out = [];
    sents.forEach(function (sen) {
      var chunk = [];
      sen.forEach(function (w) {
        chunk.push(w);
        var endsComma = /,$/.test(w);
        if (chunk.length >= 7 || (endsComma && chunk.length >= 3)) { out.push(chunk); chunk = []; }
      });
      if (chunk.length) out.push(chunk);
    });
    return out;
  }

  function emptyTracks() {
    var o = {};
    TRACKS.forEach(function (tr) { o[tr.id] = { blocks: [] }; });
    return o;
  }

  function build(text) {
    var key = hash(String(text || 'cut'));
    var map = readMap();
    if (map[key] && map[key].tracks) {
      map[key].key = key;
      if (!map[key].capStyle) map[key].capStyle = 's1';
      if (!map[key].colors) map[key].colors = { text: '#FFFFFF', hi: '#FFD400' };
      return map[key];
    }
    var p = prof();
    var src = captionSource(text);
    var words = src.split(' ').filter(Boolean).slice(0, 60);
    if (!words.length) words = ['cut'];

    /* Captions break where a person would pause: at the end of a sentence, and
       inside a long sentence at a comma. A fixed four-word cut produced lines
       like "Kahaan hai wohaan jaa", which is not a line anyone says. */
    var lines = captionLines(words);
    var caps = [], at = 0.4;
    lines.forEach(function (ln) {
      var d = ln.length * WORD;
      caps.push({ id: 'c' + caps.length, text: ln.join(' '), words: ln.slice(0), start: r2(at), dur: r2(d), src: '' });
      at += d + 0.06;
    });
    /* the last caption holds to the end: a dead tail with no words on screen
       looks like the video broke, not like it ended */
    var dur = r2(at + 0.4);
    if (caps.length) {
      var lastC = caps[caps.length - 1];
      var endWant = r2(dur - 0.2);
      if (lastC.start + lastC.dur < endWant) lastC.dur = r2(endWant - lastC.start);
    }

    var tr = emptyTracks();
    tr.video.blocks = [{ id: uid('v'), start: 0, dur: dur, label: 'Cut', src: '' }];
    tr.caption.blocks = caps;
    /* a music block with no file is a block that cannot sound: it is only added when
       there is a real track behind it (driven on the served page, 26 Dec 11:43am) */
    if (p.music && p.music.src) tr.music.blocks = [{ id: uid('m'), start: 0, dur: dur, label: p.music.name || 'Music', src: p.music.src }];
    if (p.image && p.image.data) tr.image.blocks = [{ id: uid('i'), start: 0, dur: dur, label: p.image.name || 'Image', src: p.image.data }];

    var st = { key: key, dur: dur, pps: 0, tracks: tr, capStyle: 's1', colors: { text: '#FFFFFF', hi: '#FFD400' } };
    map[key] = st; saveMap(map);
    return st;
  }

  /* ---------- screen ---------- */
  /* ---------- screen ----------
     Redesigned (main, 26 Dec 11:45am, his "koi professional editor app jaisa nahi lag
     raha"): a dark shell that uses the whole screen - top bar, a big centred 9:16
     preview, a transport with frame step, a zoom slider, the timeline across the
     bottom, tools in a row, and an inspector on the side that shows only what is
     selected. On a phone the same pieces stack instead of shrinking. */
  function doExport() {
    if (!window.GuildRender) { if (window.GuildToast) window.GuildToast('Export is not loaded'); return; }
    var hasMedia = false;
    try {
      var vt = (state && state.tracks && state.tracks.video && state.tracks.video.blocks) || [];
      var it = (state && state.tracks && state.tracks.image && state.tracks.image.blocks) || [];
      var ct = (state && state.tracks && state.tracks.caption && state.tracks.caption.blocks) || [];
      hasMedia = (vt.length + it.length + ct.length) > 0;
    } catch (e) { hasMedia = false; }
    if (!hasMedia) { if (window.GuildToast) window.GuildToast('The timeline is empty - add a video or an image first'); return; }
    try {
      var job = (window.GuildTimelineJob ? window.GuildTimelineJob() : {});
      var h = Number(state.outH) || 1080;
      job.size = [Math.round(h * 9 / 16), h];
      window.GuildRender.open({ job: job, tracks: state.tracks, preset: preset(), duration: state.dur });
    } catch (e) {
      if (window.GuildToast) window.GuildToast('Export did not open: ' + String((e && e.message) || e).slice(0, 60));
      if (window.GuildDbg) window.GuildDbg('export open: ' + String((e && e.message) || e).slice(0, 120));
    }
  }

  /* the caption size follows the preview's real width, so the same line looks the
     same whether the preview is 220px on a phone or 380px on a desktop */
  function syncPreview() {
    var f = document.querySelector('.tlframe');
    var cap = $('tlCap');
    if (!f || !cap) return;
    var pc = ((preset() || {}).cap) || (prof().captions) || { size: 64 };
    var w = f.clientWidth || 220;
    /* CapCut's caption is big and heavy against the frame width, not a small subtitle
       (main, 26 Dec 12:47pm) */
    cap.style.fontSize = Math.max(10, Math.round((pc.size || 64) / 1080 * w * 1.1)) + 'px';
    cap.style.fontWeight = '800';
    cap.style.letterSpacing = '-0.01em';
  }

  /* The app's own editor panel paints into #edBody, and it repaints after we do - which
     wiped the whole timeline (the editor opened and showed the old panel; found 26 Dec
     12:18pm). The editor now mounts into its own full-screen host on <body>, so nothing
     the app repaints can take it away. */
  function edHost() {
    var h = document.getElementById('guildEdHost');
    if (!h) {
      h = document.createElement('div');
      h.id = 'guildEdHost';
      document.body.appendChild(h);
    }
    h.style.display = 'block';
    return h;
  }
  function closeEd() {
    var h = document.getElementById('guildEdHost');
    if (h) h.style.display = 'none';
    var b = document.getElementById('edBack') || document.querySelector('#editScreen .back, .edhead .back');
    if (b) b.click();
  }
  window.GuildEdClose = closeEd;

  function paint() {
    var wrap = edHost();
    if (!wrap) return;
    wrap.innerHTML = '';
    nodes = {}; capSig = '';

    var p = prof();
    var caps = p.captions || { size: 64, color: '#FFFFFF', box: true, position: 'bottom', upper: false };
    var aspect = p.size || [1080, 1920];

    /* an audio layer with no file behind it cannot sound, so it is not shown */
    ['music', 'voice'].forEach(function (k) {
      try { state.tracks[k].blocks = (state.tracks[k].blocks || []).filter(function (b) { return !!b.src; }); } catch (e) {}
    });

    var box = el('div', 'tlwrap edark');
    box.style.setProperty('--edaspect', String(aspect[0]) + '/' + String(aspect[1]));
    var au = document.createElement('audio');
    au.id = 'tlAudio';
    au.preload = 'auto';
    au.style.display = 'none';
    box.appendChild(au);

    /* ---------- zone 1: the top bar ----------
       CapCut mobile: close and search on the left, the export quality and a teal Export on
       the right. Every one of them does something. */
    var top = el('div', 'edtop');
    var back = el('button', 'edback', '\u2715');
    back.type = 'button';
    back.setAttribute('aria-label', 'Close the editor');
    back.addEventListener('click', closeEd);
    var srch = el('button', 'edsearch', '\u2315');
    srch.type = 'button';
    srch.setAttribute('aria-label', 'Search the bin');
    var proj = '';
    try { proj = String((state.tracks.caption.blocks[0] || {}).text || window.GuildLastJob || ''); } catch (eP) { proj = String(window.GuildLastJob || ''); }
    proj = proj.replace(/\s+/g, ' ').trim();
    if (proj.length > 34) proj = proj.slice(0, 33) + '\u2026';
    var title = el('div', 'edtitle', proj || 'Untitled cut');
    /* the quality the file is exported at: the renderer reads job.size, so this is real */
    var qual = document.createElement('select');
    qual.id = 'edQual';
    qual.className = 'edqual';
    qual.setAttribute('aria-label', 'Export quality');
    [['1080', '1080p'], ['720', '720p']].forEach(function (o) {
      var op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      qual.appendChild(op);
    });
    qual.addEventListener('change', function () { state.outH = Number(qual.value) || 1080; persist(); });
    var expTop = el('button', 'edexp', 'Export');
    expTop.type = 'button';
    expTop.addEventListener('click', doExport);
    top.appendChild(back); top.appendChild(srch); top.appendChild(title); top.appendChild(qual); top.appendChild(expTop);
    box.appendChild(top);
    srch.addEventListener('click', function () {
      var f = document.getElementById('edBinSearch');
      if (!f) return;
      f.hidden = !f.hidden;
      if (!f.hidden) f.focus();
    });

    /* ---------- zone 2: the bin, top left ---------- */
    var bin = el('div', 'edbin');
    var tabs = el('div', 'edtabs');
    var binBody = el('div', 'edbinbody');
    var TABS = [
      { id: 'media', label: 'Media' },
      { id: 'audio', label: 'Audio' },
      { id: 'text', label: 'Text' }
    ];
    function renderBin(which) {
      binBody.innerHTML = '';
      var add = el('div', 'edbinrow');
      function addBtn(label, track) {
        var b = el('button', 'edbinadd', '+ ' + label);
        b.type = 'button';
        b.addEventListener('click', function () {
          addBlock(track);
          layout(); draw(); renderBin(which);
        });
        add.appendChild(b);
      }
      if (which === 'media') { addBtn('Video', 'video'); addBtn('Image', 'image'); addBtn('PNG', 'png'); }
      else if (which === 'audio') { addBtn('Voice', 'voice'); addBtn('Music', 'music'); }
      else { addBtn('Caption', 'caption'); }
      binBody.appendChild(add);
      var list = el('div', 'edbinlist');
      var tracks = which === 'media' ? ['video', 'image', 'png'] : (which === 'audio' ? ['voice', 'music'] : ['caption']);
      tracks.forEach(function (tk) {
        (state.tracks[tk].blocks || []).forEach(function (b) {
          var row = el('button', 'edbinitem' + (sel && sel.id === b.id ? ' on' : ''));
          row.type = 'button';
          var nm = (tk === 'caption' ? (b.text || 'line') : (b.label || tk));
          row.textContent = nm.length > 26 ? nm.slice(0, 25) + '\u2026' : nm;
          row.addEventListener('click', function () { pick(tk, b.id); seekTo(b.start); });
          list.appendChild(row);
        });
      });
      if (!list.children.length) list.appendChild(el('p', 'edbinempty', 'Nothing here yet.'));
      binBody.appendChild(list);
    }
    TABS.forEach(function (tb, i) {
      var t2 = el('button', 'edtab' + (i === 0 ? ' on' : ''), tb.label);
      t2.type = 'button';
      t2.dataset.tab = tb.id;
      t2.addEventListener('click', function () {
        [].forEach.call(tabs.children, function (c) { c.classList.remove('on'); });
        t2.classList.add('on');
        renderBin(tb.id);
      });
      tabs.appendChild(t2);
    });
    /* CapCut's web editor has a far-left icon rail beside the panel; the four zones
       read as five with it, and the panel switches section from there (26 Dec,
       desktop pass). Phone keeps the tabs inside the panel - no room for a rail. */
    var rail = el('div', 'edrail');
    [['\u25A6', 'Media', 'media'], ['\u266A', 'Audio', 'audio'], ['T', 'Text', 'text'],
     ['\u2261', 'Captions', 'cap'], ['\u270E', 'Effects', 'fx']].forEach(function (r, ri) {
      var rb = el('button', 'edrailbtn' + (ri === 0 ? ' on' : ''));
      rb.type = 'button';
      var ri2 = el('i', '', r[0]);
      var rl = el('span', '', r[1]);
      rb.appendChild(ri2); rb.appendChild(rl);
      rb.addEventListener('click', function () {
        [].forEach.call(rail.children, function (c) { c.classList.remove('on'); });
        rb.classList.add('on');
        if (r[2] === 'cap' || r[2] === 'fx') { openPicker(); return; }
        var tb2 = tabs.querySelector('.edtab[data-tab="' + r[2] + '"]');
        if (tb2) tb2.click();
      });
      rail.appendChild(rb);
    });
    box.appendChild(rail);
    var binSearch = document.createElement('input');
    binSearch.type = 'text';
    binSearch.id = 'edBinSearch';
    binSearch.className = 'edbinsearch';
    binSearch.placeholder = 'Search this project';
    binSearch.hidden = true;
    binSearch.addEventListener('input', function () {
      var q = binSearch.value.toLowerCase();
      [].forEach.call(binBody.querySelectorAll('.edbinitem'), function (row) {
        row.style.display = (!q || row.textContent.toLowerCase().indexOf(q) >= 0) ? '' : 'none';
      });
    });
    bin.appendChild(tabs);
    bin.appendChild(binSearch);
    bin.appendChild(binBody);
    box.appendChild(bin);

    /* ---------- zone 3: the player, top centre ---------- */
    var main = el('div', 'edmain');
    var prev = el('div', 'tlprev');
    var frame = el('div', 'tlframe');
    /* the frame shows the actual footage at the playhead: without it the preview was a
       black card and the editor did not read as a video editor at all (main, 26 Dec 12:44pm) */
    var vidEl = document.createElement('video');
    vidEl.id = 'tlVid';
    vidEl.className = 'tlvid';
    vidEl.muted = true;
    vidEl.playsInline = true;
    vidEl.preload = 'auto';
    frame.appendChild(vidEl);
    var ov = el('div', 'tlov');
    ov.id = 'tlOv';
    frame.appendChild(ov);
    var capEl = el('span', 'tlcap');
    capEl.id = 'tlCap';
    var pr0 = preset();
    var lk = (pr0 && pr0.look) || {};
    var pc = (pr0 && pr0.cap) || caps;
    capEl.style.color = pc.color || '#fff';
    capEl.style.fontFamily = lk.font || 'Inter, sans-serif';
    capEl.style.fontWeight = lk.weight || 700;
    capEl.style.fontStyle = lk.italic ? 'italic' : 'normal';
    capEl.style.textShadow = '0 2px 10px rgba(0,0,0,.65), 0 1px 2px rgba(0,0,0,.85)';
    capEl.style.fontWeight = '800';
    capEl.style.textTransform = pc.upper ? 'uppercase' : 'none';
    capEl.style.background = pc.box ? '#000' : 'transparent';
    capEl.style.padding = pc.box ? '3px 5px' : '0';
    if (caps.position === 'center') { capEl.style.top = '50%'; capEl.style.transform = 'translateY(-50%)'; }
    else if (caps.position === 'top') { capEl.style.top = '12%'; }
    else { capEl.style.bottom = '22%'; }
    frame.appendChild(capEl);
    prev.appendChild(frame);

    var bar = el('div', 'tlbar');
    var fBack = el('button', 'tlstep', '\u2039');
    fBack.type = 'button';
    fBack.setAttribute('aria-label', 'One frame back');
    fBack.addEventListener('click', function () { stop(); seekTo(t - 1 / 30); });
    var play = el('button', 'tlplay', '\u25B6');
    play.id = 'tlPlay'; play.type = 'button';
    play.setAttribute('aria-label', 'Play');
    play.addEventListener('click', toggle);
    var fFwd = el('button', 'tlstep', '\u203A');
    fFwd.type = 'button';
    fFwd.setAttribute('aria-label', 'One frame forward');
    fFwd.addEventListener('click', function () { stop(); seekTo(t + 1 / 30); });
    var time = el('span', 'tltime', '0:00 / ' + fmt(state.dur));
    time.id = 'tlTime';
    var ratio = el('span', 'edratio', '9:16');
    /* Fit and Fill are two different things, and Fit is the default: Fit shows the whole
       frame with letterboxing and never crops the words; Fill zooms the canvas until it
       fills the width, which does crop (main, 26 Dec 12:29pm: "fit ka matlab frame poora
       dikhe, crop nahi"). */
    var fitSeg = el('span', 'tlfitseg');
    function setView(mode) {
      var pv = document.querySelector('.edark .tlprev');
      if (pv) pv.classList.toggle('zoom', mode === 'fill');
      fitSeg.setAttribute('data-mode', mode);
      syncPreview();
    }
    var fitBtn = el('button', 'tlfit on', 'Fit');
    fitBtn.type = 'button';
    fitBtn.id = 'tlFit';
    fitBtn.addEventListener('click', function () { fitBtn.classList.add('on'); fillBtn.classList.remove('on'); setView('fit'); });
    var fillBtn = el('button', 'tlfit', 'Fill');
    fillBtn.type = 'button';
    fillBtn.id = 'tlFill';
    fillBtn.addEventListener('click', function () { fillBtn.classList.add('on'); fitBtn.classList.remove('on'); setView('fill'); });
    fitSeg.appendChild(fitBtn); fitSeg.appendChild(fillBtn);
    var undoBtn = el('button', 'tlstep tlundo', '\u21B6');
    undoBtn.type = 'button';
    undoBtn.id = 'tlUndo';
    undoBtn.setAttribute('aria-label', 'Undo');
    undoBtn.disabled = true;
    undoBtn.addEventListener('click', undo);
    var redoBtn = el('button', 'tlstep tlundo', '\u21B7');
    redoBtn.type = 'button';
    redoBtn.id = 'tlRedo';
    redoBtn.setAttribute('aria-label', 'Redo');
    redoBtn.disabled = true;
    redoBtn.addEventListener('click', redo);
    /* CapCut's transport row: fullscreen on the left, play in the middle, captions
       and undo/redo on the right. Fit and Fill are a view control, not a transport
       control, so they sit on the frame's corner (main, 26 Dec 1:00pm). */
    var fsBtn = el('button', 'tlstep tlfs', '\u26F6');
    fsBtn.type = 'button';
    fsBtn.id = 'tlFs';
    fsBtn.setAttribute('aria-label', 'Full screen');
    fsBtn.addEventListener('click', function () {
      try {
        if (document.fullscreenElement) { document.exitFullscreen(); return; }
        if (frame.requestFullscreen) frame.requestFullscreen();
      } catch (e) { if (window.GuildToast) window.GuildToast('Full screen is not available here'); }
    });
    var capBtn = el('button', 'tlstep', '\u25A4');
    capBtn.type = 'button';
    capBtn.id = 'tlCaps';
    capBtn.setAttribute('aria-label', 'Captions');
    capBtn.addEventListener('click', function () { openPicker(); });
    var barL = el('span', 'tlgrp tlgrp-l'); barL.appendChild(fsBtn);
    var barM = el('span', 'tlgrp tlgrp-m'); barM.appendChild(fBack); barM.appendChild(play); barM.appendChild(fFwd);
    var barR = el('span', 'tlgrp tlgrp-r'); barR.appendChild(capBtn); barR.appendChild(undoBtn); barR.appendChild(redoBtn);
    bar.appendChild(barL); bar.appendChild(barM); bar.appendChild(barR);
    fBack.classList.add('fb'); fFwd.classList.add('fb');
    fitSeg.className = 'tlfitseg tlfitov';
    frame.appendChild(fitSeg);
    prev.appendChild(bar);
    main.appendChild(prev);
    box.appendChild(main);

    /* ---------- zone 4: the inspector, top right ---------- */
    var side = el('aside', 'edinsp');
    /* on a phone the inspector is a bottom sheet: it stays out of the way until a
       block is selected, then it opens over the timeline */
    side.dataset.empty = '1';
    var sh = el('div', 'edinsp-h', 'Inspector');
    side.appendChild(sh);
    var selBox = el('div', 'tlsel');
    selBox.id = 'tlSel';
    selBox.hidden = true;
    side.appendChild(selBox);
    var projBox = el('div', 'edproj');
    projBox.id = 'edProj';
    projBox.appendChild(el('div', 'edproj-k', 'Duration'));
    projBox.appendChild(el('div', 'edproj-v', fmt(state.dur)));
    projBox.appendChild(el('div', 'edproj-k', 'Ratio'));
    projBox.appendChild(el('div', 'edproj-v', '9:16'));
    var stBtn = el('button', 'edproj-btn', 'Caption style');
    stBtn.type = 'button';
    stBtn.addEventListener('click', openPicker);
    projBox.appendChild(stBtn);
    side.appendChild(projBox);
    box.appendChild(side);

    /* ---------- zone 5: the timeline, full width, bottom ---------- */
    var tlbar2 = el('div', 'edtlbar');
    function tbtn(icon, label, fn, id) {
      var b = el('button', 'edtlbtn');
      b.type = 'button';
      if (id) b.id = id;
      b.textContent = icon + ' ' + label;
      b.addEventListener('click', fn);
      return b;
    }
    tlbar2.appendChild(tbtn('\u2702', 'Split', splitBlock, 'tlSplit'));
    var snapBtn = el('button', 'edtlbtn on', '\u25A3 Snap');
    snapBtn.type = 'button';
    snapBtn.id = 'tlSnap';
    snapBtn.addEventListener('click', function () {
      state.snap = !state.snap;
      snapBtn.classList.toggle('on', !!state.snap);
      persist();
    });
    tlbar2.appendChild(snapBtn);
    tlbar2.appendChild(tbtn('T', 'Text', function () { addBlock('caption'); openPicker(); }));
    tlbar2.appendChild(tbtn('\u2715', 'Delete', deleteBlock, 'tlDelete'));
    tlbar2.appendChild(time);
    var zr = document.createElement('input');
    zr.type = 'range';
    zr.id = 'tlZoomR';
    zr.min = String(MINPPS); zr.max = String(MAXPPS); zr.step = '1';
    zr.value = String(state.pps || MINPPS);
    zr.setAttribute('aria-label', 'Timeline zoom');
    zr.addEventListener('input', function () { setPps(Number(zr.value)); });
    tlbar2.appendChild(zr);
    box.appendChild(tlbar2);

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
      var tag = el('span', 'tltag');
      var nm = el('i', 'tltag-n', tr.label);
      tag.appendChild(nm);
      var eye = el('button', 'tleye', '\u25C9');
      eye.type = 'button';
      eye.title = 'Hide this layer';
      eye.setAttribute('aria-label', 'Hide ' + tr.label);
      eye.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var anyOn = (state.tracks[tr.id].blocks || []).some(function (b) { return !b.hidden; });
        (state.tracks[tr.id].blocks || []).forEach(function (b) { b.hidden = anyOn; });
        eye.classList.toggle('off', anyOn);
        persist(); layout(); draw();
      });
      tag.appendChild(eye);
      row.appendChild(tag);
      var lane = el('div', 'tllane');
      lane.id = 'lane-' + tr.id;
      row.appendChild(lane);
      inner.appendChild(row);
    });
    var head = el('div', 'tlhead');
    head.id = 'tlHead';
    scroll.appendChild(inner);
    var stage = el('div', 'tlstage');
    stage.appendChild(scroll);
    stage.appendChild(head);
    box.appendChild(stage);

    /* ---------- the mobile toolbar ----------
       CapCut mobile: a round action at the left, then icon+label items. Anything that cannot
       act is shown disabled rather than left out, so the row is never half empty. */
    var tools = el('div', 'tltools');
    var roundBtn = el('button', 'edround', '+');
    roundBtn.type = 'button';
    roundBtn.id = 'edRound';
    roundBtn.setAttribute('aria-label', 'Add a clip');
    roundBtn.addEventListener('click', function () {
      var b = document.querySelector('.edark .edbin');
      if (!b) return;
      b.classList.toggle('open');
      if (b.classList.contains('open')) b.style.display = 'flex';
      else b.style.display = '';
    });
    tools.appendChild(roundBtn);
    function toolBtn(icon, label, fn, id, off) {
      var b = el('button', 'edtool' + (off ? ' off' : ''));
      b.type = 'button';
      if (id) b.id = id;
      if (off) { b.disabled = true; b.title = label + ' is not built yet'; }
      var i = el('i', 'edti');
      i.textContent = icon;
      var l = el('span', 'edtl');
      l.textContent = label;
      b.appendChild(i); b.appendChild(l);
      if (!off) b.addEventListener('click', fn);
      return b;
    }
    tools.appendChild(toolBtn('T', 'Add text', function () { addBlock('caption'); openPicker(); }, 'tlTextM'));
    tools.appendChild(toolBtn('\u2261', 'Auto captions', function () { autoCaptions(); }, 'tlAutoCap'));
    /* Split and Delete live here, the way CapCut mobile has them: the separate
       timeline row above the ruler is gone (main, 26 Dec 1:16pm). Stickers and Draw
       were placeholders that did nothing, and a control that cannot act is not shown. */
    tools.appendChild(toolBtn('\u2702', 'Split', splitBlock, 'tlSplitM'));
    tools.appendChild(toolBtn('\u2715', 'Delete', deleteBlock, 'tlDeleteM'));
    tools.appendChild(toolBtn('\u25A6', 'Template', openPicker, 'tlTpl'));
    box.appendChild(tools);

    /* Snap is a small toggle in the top bar now, not a whole row */
    try {
      var _top = top;   /* the top bar is not in the document yet at this point */
      if (_top) {
        var snapPill = el('button', 'edsnap' + (snapBtn.classList.contains('on') ? ' on' : ''), '\u25A3');
        snapPill.type = 'button';
        snapPill.id = 'tlSnapM';
        snapPill.setAttribute('aria-label', 'Snap');
        snapPill.addEventListener('click', function () {
          snapBtn.click();
          snapPill.classList.toggle('on', !!state.snap);
        });
        /* right after the search button: a small icon, not a third control that
           squeezes Export off the bar */
        if (_top.children.length > 2) _top.insertBefore(snapPill, _top.children[2]);
        else _top.appendChild(snapPill);
      }
    } catch (eSnap) {}

    box.appendChild(el('p', 'ednote', 'Tap the timeline to scrub, drag a clip to move it, drag its edge to trim. Effects are asked for in the chat with Reel.'));

    wrap.appendChild(box);

    renderBin('media');
    if (!state.pps) setPps(Math.max(MINPPS, Math.min(MAXPPS, Math.floor((scroll.clientWidth || 350) / state.dur))), true);
    layout();
    bindScrub(scroll);
    draw();
    syncPreview();
  }

  function setPps(v, quiet) {
    state.pps = Math.max(MINPPS, Math.min(MAXPPS, Math.round(v)));
    persist();
    if (!quiet) { layout(); seekTo(t); }
  }

  /* a video block shows its own frames and an audio block its own peaks, the
     way CapCut does. Both come from the block's real file; a block with no file
     stays plain rather than showing a decoration that lies. */
  var stripCache = {}, waveCache = {};

  function paintFilmstrip(node, b) {
    var key = 'v|' + String(b.src).slice(0, 80) + '|' + Math.round(b.dur * 10) + '|44';
    if (stripCache[key]) { node.style.backgroundImage = stripCache[key]; return; }
    var v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = b.src;
    v.addEventListener('loadeddata', function () {
      var frames = Math.max(2, Math.min(8, Math.round((node.offsetWidth || 60) / 34) || 3));
      var fh = 44, fw = Math.round(fh * 9 / 16);
      var c = document.createElement('canvas');
      c.width = fw * frames; c.height = fh;
      var cx = c.getContext('2d'), i = 0;
      function finish() {
        var url;
        try { url = 'url(' + c.toDataURL('image/jpeg', 0.62) + ')'; } catch (e) { return; }
        stripCache[key] = url;
        node.style.backgroundImage = url;
        node.style.backgroundSize = 'auto 100%';
        node.style.backgroundRepeat = 'repeat-x';
      }
      v.addEventListener('seeked', function () {
        try { cx.drawImage(v, i * fw, 0, fw, fh); } catch (e) { return; }
        i++;
        if (i >= frames) { finish(); return; }
        v.currentTime = Math.min(Math.max(0, b.dur - 0.05), (i + 0.5) * b.dur / frames);
      });
      v.currentTime = Math.min(Math.max(0, b.dur - 0.05), 0.5 * b.dur / frames);
    });
  }

  function paintWave(node, b) {
    var key = 'a|' + String(b.src).slice(0, 80);
    function draw(peaks) {
      var w = Math.max(24, Math.round(node.offsetWidth || 60)), h = 26;
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var cx = c.getContext('2d');
      cx.fillStyle = 'rgba(255,255,255,.8)';
      for (var x = 0; x < w; x++) {
        var p = peaks[Math.min(peaks.length - 1, Math.floor(x / w * peaks.length))] || 0;
        var hh = Math.max(1, p * (h - 5));
        cx.fillRect(x, (h - hh) / 2, 1, hh);
      }
      node.style.backgroundImage = 'url(' + c.toDataURL() + ')';
      node.style.backgroundSize = '100% 100%';
    }
    if (waveCache[key]) { draw(waveCache[key]); return; }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !b.src) return;
    fetch(b.src).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var ac = new Ctx();
      return ac.decodeAudioData(buf).then(function (ab) {
        var ch = ab.getChannelData(0), step = Math.max(1, Math.floor(ch.length / 400)), peaks = [];
        for (var i = 0; i < ch.length; i += step) {
          var m = 0;
          for (var j = i; j < Math.min(ch.length, i + step); j += 8) {
            var val = ch[j] < 0 ? -ch[j] : ch[j];
            if (val > m) m = val;
          }
          peaks.push(m);
        }
        var mx = 0;
        peaks.forEach(function (p) { if (p > mx) mx = p; });
        mx = mx || 1;
        peaks = peaks.map(function (p) { return p / mx; });
        waveCache[key] = peaks;
        try { ac.close(); } catch (e) {}
        draw(peaks);
      });
    }).catch(function () {});
  }

  function layout() {
    var pps = state.pps, inner = $('tlInner'), ruler = $('tlRuler'), sc = $('tlScroll');
    if (!inner || !ruler) return;
    var off = Math.round((sc ? sc.clientWidth : 350) / 2);
    state.off = off;
    inner.style.width = (Math.ceil(state.dur * pps) + off * 2) + 'px';

    ruler.innerHTML = '';
    var step = pps >= 60 ? 1 : (pps >= 34 ? 2 : 4);
    for (var s2 = 0; s2 <= state.dur; s2 += step) {
      var tick = el('i'); tick.style.left = (s2 * pps + off) + 'px'; ruler.appendChild(tick);
      var lab = el('b', '', (s2 >= 60 ? Math.floor(s2 / 60) + ':' + String(s2 % 60).padStart(2, '0') : '00:' + String(s2).padStart(2, '0')));
      lab.style.left = (s2 * pps + off + 2) + 'px'; ruler.appendChild(lab);
    }

    nodes = {};
    TRACKS.forEach(function (tr) {
      var lane = $('lane-' + tr.id);
      if (!lane) return;
      lane.innerHTML = '';
      var blocks = (state.tracks[tr.id].blocks || []).slice().sort(byStart);
      blocks.forEach(function (b) {
        var node = el('div', 'tlblk ' + tr.kind);
        var cap = el('span', 'tlblk-n', (tr.kind === 'cap' ? (b.text || 'line') : (b.label || tr.label)));
        node.appendChild(cap);
        /* the clip carries its own name and its length, the way CapCut's does
           (main, 26 Dec 12:54pm) */
        if (tr.kind !== 'cap') {
          node.appendChild(el('span', 'tlblk-t', fmt(b.start) + ' - ' + fmt(b.start + b.dur)));
        }
        if (b.hidden) node.classList.add('hid');
        node.style.left = (b.start * pps + off) + 'px';
        node.style.width = Math.max(12, b.dur * pps - 1) + 'px';
        node.dataset.id = b.id;
        node.dataset.track = tr.id;
        bindBlockDrag(node, b, tr.id);
        lane.appendChild(node);
        nodes[b.id] = node;
        if (b.src) {
          if (tr.kind === 'clip') paintFilmstrip(node, b);
          else if (tr.kind === 'audio') paintWave(node, b);
        }
      });
      /* an empty layer is not shown: CapCut lists only the lanes that hold something,
         and six empty rows made the panel look broken (main, 26 Dec 12:05pm) */
      /* CapCut keeps a big "+" at the end of the clip row: it adds the next clip
         right there (main, 26 Dec 1:00pm) */
      if (tr.id === 'video') {
        var plus = el('button', 'tlplus', '+');
        plus.type = 'button';
        plus.setAttribute('aria-label', 'Add a clip');
        /* it sits at the end of the row; when the clips already fill the view it
           stays at the visible right edge so the add is always reachable */
        var _sc = document.querySelector('.tlscroll');
        var _vis = (_sc ? _sc.clientWidth : 300) - 46;
        plus.style.left = Math.min(state.dur * pps + off + 12, _vis) + 'px';
        plus.addEventListener('click', function () {
          var pin = document.createElement('input');
          pin.type = 'file';
          pin.accept = 'video/*,image/*';
          pin.addEventListener('change', function () {
            var f = pin.files && pin.files[0];
            if (!f) return;
            var nid = uid('v');
            var nb = { id: nid, start: state.dur, dur: 2, label: f.name, src: '' };
            state.tracks.video.blocks.push(nb);
            if (/^image\//.test(f.type || '')) {
              var rd2 = new FileReader();
              rd2.onload = function () { nb.src = String(rd2.result); nb.dur = 3; state.dur = r2(state.dur + 3); persist(); layout(); pick('video', nid); draw(); };
              rd2.readAsDataURL(f);
              return;
            }
            addVideoFile('video', nid, nb, f);
            layout(); draw();
          });
          pin.click();
        });
        lane.appendChild(plus);
      }
      var rowEl = document.querySelector('.tltrack[data-track="' + tr.id + '"]');
      if (rowEl) rowEl.hidden = !blocks.length;
      /* no "+" inside an empty lane: clips come from the bin now, and a lone dashed
         square on every empty row read like a broken control (26 Dec 12:00pm) */
    });
  }

  /* the playhead never moves: the tracks scroll under it, so time is the
     scroll position. Everything that used to set t now scrolls instead. */
  function seekTo(seconds) {
    var sc = $('tlScroll');
    t = Math.max(0, Math.min(state.dur, Number(seconds) || 0));
    if (sc) {
      var want = t * state.pps;
      if (Math.abs(sc.scrollLeft - want) > 1) sc.scrollLeft = want;
    }
    draw();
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
          var pr1 = preset();
          var accent = (pr1 && pr1.style && pr1.style.accent) || '#FFD400';
          c.words.forEach(function (w, i) {
            var sp = el('span', i === k ? 'on' : '', w);
            if (i === k) sp.style.color = accent;
            capEl.appendChild(sp);
          });
        }
      }
    }
    /* the footage follows the playhead */
    var vid = document.getElementById('tlVid');
    if (vid) {
      var vb = activeIn('video');
      if (vb && vb.src) {
        if (vid.dataset.blk !== vb.id) {
          vid.dataset.blk = vb.id;
          vid.src = vb.src;
        }
        var want = Math.max(0, Math.min((vb.dur || 1) - 0.05, t - vb.start));
        if (playing) {
          if (vid.paused) { try { vid.play(); } catch (e) {} }
          if (Math.abs(vid.currentTime - want) > 0.35) { try { vid.currentTime = want; } catch (e) {} }
        } else {
          if (!vid.paused) { try { vid.pause(); } catch (e) {} }
          if (Math.abs(vid.currentTime - want) > 0.08) { try { vid.currentTime = want; } catch (e) {} }
        }
      } else {
        vid.dataset.blk = '';
        if (vid.getAttribute('src')) vid.removeAttribute('src');
        if (!vid.paused) { try { vid.pause(); } catch (e) {} }
      }
    }
    if (playing) { syncAudio(false); keepVisible(); }
  }

  function keepVisible() { /* the playhead is fixed; nothing to chase */ }

  /* ---------- playhead ---------- */
  function bindScrub(sc) {
    sc.addEventListener('scroll', function () {
      t = Math.max(0, Math.min(state.dur, sc.scrollLeft / state.pps));
      draw();
    }, { passive: true });
    /* tap the strip to jump there; tapping a block selects it instead */
    sc.addEventListener('pointerdown', function (ev) {
      var tg = ev.target;
      if (tg && tg.closest && tg.closest('.tlblk, .tladd')) return;
      var r = sc.getBoundingClientRect();
      stop();
      seekTo((ev.clientX - r.left - (state.off || 0) + sc.scrollLeft) / state.pps);
    });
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
    var sc = $('tlScroll');
    if (sc) sc.scrollLeft = t * state.pps;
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
    var proj = $('edProj');
    if (proj) proj.hidden = true;
    var ins = document.querySelector('.edark .edinsp');
    if (ins) ins.dataset.empty = '0';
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

    /* colour is the user's, so it lives here and not in the preset: two colour
       inputs and a row of swatches, and whatever is picked is what the export
       draws because the block carries it into the renderer. */
    if (tr.kind === 'cap') {
      var SWT = ['#FFFFFF', '#16130f', '#FFD400', '#C6F24E', '#FF3B30', '#4DA3FF', '#7BE0C6'];
      function colourRow(label, key, defKey) {
        var r = el('div', 'edrow');
        r.appendChild(el('span', 'edlbl', label));
        var inp = document.createElement('input');
        inp.type = 'color';
        inp.value = b[key] || (state.colors && state.colors[defKey]) || '#FFFFFF';
        inp.setAttribute('aria-label', label);
        inp.addEventListener('input', function () {
          b[key] = inp.value;
          if (!state.colors) state.colors = { text: '#FFFFFF', hi: '#FFD400' };
          state.colors[defKey] = inp.value;
          persist(); draw();
        });
        r.appendChild(inp);
        var sw = el('div', 'tlseg');
        SWT.forEach(function (col) {
          var btn = el('button', '', '');
          btn.type = 'button';
          btn.setAttribute('aria-label', label + ' ' + col);
          btn.style.background = col;
          btn.style.width = '20px'; btn.style.height = '20px';
          btn.style.minWidth = '20px'; btn.style.padding = '0';
          btn.style.borderRadius = '50%';
          btn.style.border = '1px solid #d8d5cf';
          btn.addEventListener('click', function () {
            b[key] = col;
            if (!state.colors) state.colors = { text: '#FFFFFF', hi: '#FFD400' };
            state.colors[defKey] = col;
            persist(); pick(trackId, id); draw();
          });
          sw.appendChild(btn);
        });
        r.appendChild(sw);
        return r;
      }
      box.appendChild(colourRow('Text colour', 'color', 'text'));
      box.appendChild(colourRow('Highlight', 'highlight', 'hi'));
    }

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

    if (tr.kind === 'clip' || tr.kind === 'media') {
      var lbl = el('label', 'tlfile', b.src ? 'Replace file' : 'Choose file');
      var inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*,video/*';
      inp.hidden = true;
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        /* a video file is a different animal from a picture: its bytes are far
           too big for the saved state, so they go to IndexedDB and the block
           keeps a pointer instead (25 Dec) */
        if (/^video\//.test(f.type || '') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(f.name || '')) { addVideoFile(trackId, id, b, f); return; }
        if (f.size > 3 * 1024 * 1024) { if (window.GuildToast) window.GuildToast('Keep it under 3 MB'); return; }
        var rd = new FileReader();
        rd.onload = function () { b.src = String(rd.result); b.label = f.name; persist(); layout(); pick(trackId, id); draw(); };
        rd.readAsDataURL(f);
      });
      lbl.appendChild(inp);
      box.appendChild(lbl);
      /* how the picture sits in the frame: fill crops it to the edges, fit keeps
         the whole picture and leaves bars. A photo usually wants fill. */
      var fitRow = el('div', 'tlseg');
      [['cover', 'Fill frame'], ['contain', 'Whole picture']].forEach(function (o) {
        var cur = b.fit || (trackId === 'image' ? 'cover' : 'contain');
        var btn = el('button', cur === o[0] ? 'on' : '', o[1]);
        btn.type = 'button';
        btn.addEventListener('click', function () { b.fit = o[0]; persist(); pick(trackId, id); draw(); });
        fitRow.appendChild(btn);
      });
      box.appendChild(fitRow);
      /* The renderer has honoured rotation, a border and a hidden block since
         25 Dec; these are the controls for them, so a layer can be edited on
         its own instead of only replaced (CapCut: edited individually). */
      /* these two rows belong to the overlay tracks: the renderer draws a
         video-track block as the scene and honours rotation, border and hidden
         only on the png/image layers, so the controls appear where they work */
      /* every layer can be edited on its own now: the scene draw honours crop,
         rotation, border and hidden too, so the video track gets the same controls */
      var isOverlay = true;
      var rotRow = el('div', 'tlseg');
      if (!isOverlay) rotRow.style.display = 'none';
      var rotNow = Math.round(+b.rot || 0);
      var rotLbl = el('button', 'tlmini', 'Rotate ' + rotNow + '°');
      rotLbl.type = 'button';
      rotLbl.addEventListener('click', function () {
        b.rot = r2(((Math.round(+b.rot || 0) + 15) % 360 + 360) % 360);
        persist(); pick(trackId, id); draw();
      });
      var rotReset = el('button', 'tlmini', 'Straight');
      rotReset.type = 'button';
      rotReset.addEventListener('click', function () { b.rot = 0; persist(); pick(trackId, id); draw(); });
      rotRow.appendChild(rotLbl); rotRow.appendChild(rotReset);
      box.appendChild(rotRow);

      var lookRow = el('div', 'tlseg');
      if (!isOverlay) lookRow.style.display = 'none';
      var brd = el('button', b.border ? 'on' : '', 'Border');
      brd.type = 'button';
      brd.addEventListener('click', function () {
        b.border = b.border ? null : { color: '#ffffff', w: 6 };
        persist(); pick(trackId, id); draw();
      });
      var hid = el('button', b.hidden ? 'on' : '', b.hidden ? 'Hidden' : 'Hide');
      hid.type = 'button';
      hid.addEventListener('click', function () { b.hidden = !b.hidden; persist(); pick(trackId, id); draw(); });
      lookRow.appendChild(brd); lookRow.appendChild(hid);
      box.appendChild(lookRow);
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
    if (tr.kind === 'media' || tr.kind === 'clip') {
      var fxB = el('button', 'tlmini', 'Effect'); fxB.type = 'button';
      fxB.addEventListener('click', function () { openEffects(trackId, id); });
      row.appendChild(fxB);
    }
    if (tr.kind === 'cap') {
      /* where this one line sits, and how big it is */
      var posRow = el('div', 'tlseg');
      [['top', 'Top'], ['center', 'Middle'], ['bottom', 'Bottom']].forEach(function (o) {
        var btn = el('button', (b.pos || 'bottom') === o[0] ? 'on' : '', o[1]);
        btn.type = 'button';
        btn.addEventListener('click', function () { b.pos = o[0]; capSig = ''; persist(); pick(trackId, id); draw(); });
        posRow.appendChild(btn);
      });
      box.appendChild(posRow);
      var sizeRow = el('div', 'tlseg');
      var sizeNow = Math.round((+b.scale || 1) * 100);
      var szLbl = el('button', 'tlmini', 'Size ' + sizeNow + '%');
      szLbl.type = 'button';
      szLbl.addEventListener('click', function () {
        b.scale = r2(((+(b.scale) || 1) + 0.1) > 1.45 ? 0.8 : ((+(b.scale) || 1) + 0.1));
        capSig = ''; persist(); pick(trackId, id); draw();
      });
      var szReset = el('button', 'tlmini', 'Normal');
      szReset.type = 'button';
      szReset.addEventListener('click', function () { b.scale = 1; capSig = ''; persist(); pick(trackId, id); draw(); });
      sizeRow.appendChild(szLbl); sizeRow.appendChild(szReset);
      box.appendChild(sizeRow);
      var stB = el('button', 'tlmini', 'Style'); stB.type = 'button';
      stB.addEventListener('click', function () { openPicker(); });
      row.appendChild(stB);
    }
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
    /* the whole block again, straight after itself: the fastest way to repeat a
       caption or a shot without rebuilding it by hand */
    var dup = el('button', 'tlmini', 'Duplicate'); dup.type = 'button';
    dup.addEventListener('click', function () {
      var copy = JSON.parse(JSON.stringify(b));
      copy.id = uid(trackId[0]);
      copy.start = r2(b.start + b.dur);
      if (copy.fileId) { delete copy.fileId; copy.vid = false; }
      state.tracks[trackId].blocks.push(copy);
      state.tracks[trackId].blocks.sort(byStart);
      state.dur = Math.max(state.dur || 0, r2(copy.start + copy.dur));
      persist(); layout(); pick(trackId, copy.id); draw();
      if (window.GuildToast) window.GuildToast('Duplicated');
    });
    row.appendChild(dup);
    var del = el('button', 'tlmini', 'Delete'); del.type = 'button';
    del.addEventListener('click', function () {
      state.tracks[trackId].blocks = state.tracks[trackId].blocks.filter(function (x) { return x.id !== b.id; });
      if (b.fileId) { try { fDel(b.fileId); } catch (e) {} }
      sel = null; box.hidden = true; persist(); layout(); draw();
    });
    row.appendChild(startB); row.appendChild(endB); row.appendChild(del);
    box.appendChild(row);
    draw();
  }

  /* The timeline keeps video files in IndexedDB: a phone video is far past the
     browser's key-value quota. It has its own store so it works whether or not
     the onboarding picker has ever been built in this session. */
  var FDB = 'guild.tl.files.v1', FSTORE = 'files';
  function fdb() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no idb')); return; }
      var r = indexedDB.open(FDB, 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(FSTORE)) r.result.createObjectStore(FSTORE, { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function fPut(rec) {
    return fdb().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(FSTORE, 'readwrite');
        t.objectStore(FSTORE).put(rec);
        t.oncomplete = function () { res(rec); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function fAll() {
    return fdb().then(function (db) {
      return new Promise(function (res) {
        var q = db.transaction(FSTORE, 'readonly').objectStore(FSTORE).getAll();
        q.onsuccess = function () { res(q.result || []); };
        q.onerror = function () { res([]); };
      });
    }).catch(function () { return []; });
  }
  function fDel(id) {
    return fdb().then(function (db) {
      return new Promise(function (res) {
        var t = db.transaction(FSTORE, 'readwrite');
        t.objectStore(FSTORE).delete(id);
        t.oncomplete = function () { res(true); };
        t.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  /* A video file on the timeline. The picture is drawn frame by frame by the
     renderer and its own sound is mixed in, so a filmed clip needs no separate
     audio step. The length comes from the file itself, so a block lands the
     right size instead of a guessed two seconds. */
  function addVideoFile(trackId, id, b, f) {
    if (f.size > 200 * 1024 * 1024) { if (window.GuildToast) window.GuildToast('Keep it under 200 MB'); return; }
    var fid = 'tl-' + (state.key || 'cut') + '-' + b.id;
    var url = URL.createObjectURL(f);
    b.src = url; b.fileId = fid; b.vid = true; b.label = f.name;
    try { fPut({ id: fid, blob: f, name: f.name, type: f.type, at: Date.now() }); } catch (e) {}
    var probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', function () {
      var d = probe.duration;
      if (isFinite(d) && d > 0) {
        b.dur = r2(Math.min(d, 600));
        state.dur = Math.max(state.dur || 0, r2(b.start + b.dur));
      }
      persist(); layout(); pick(trackId, id); draw();
    });
    probe.src = url;
    persist(); layout(); pick(trackId, id); draw();
    if (window.GuildToast) window.GuildToast('Video added - ' + f.name);
  }

  /* after a reload the bytes are in IndexedDB, not in the saved state, so the
     object URLs are rebuilt before the timeline draws */
  function rehydrate() {
    if (!state) return;
    var want = ((state.tracks.video || {}).blocks || []).filter(function (b) { return b.fileId && !b.src; });
    if (!want.length) return;
    fAll().then(function (rows) {
      var by = {};
      (rows || []).forEach(function (r) { by[r.id] = r; });
      want.forEach(function (b) { var r = by[b.fileId]; if (r && r.blob) b.src = URL.createObjectURL(r.blob); });
      try { layout(); draw(); } catch (e) {}
    }).catch(function () {});
  }

  function addBlock(trackId) {
    var tr = TRACKS.filter(function (x) { return x.id === trackId; })[0];
    if (!tr) return;
    var b = { id: uid(trackId[0]), start: r2(t), dur: 2, label: tr.label, src: '' };
    if (tr.kind === 'cap') { b.text = 'new line'; b.words = ['new', 'line']; b.dur = 1.2; }
    if (tr.kind === 'fx') b.fx = 'pop';
    pushUndo();
    state.tracks[trackId].blocks.push(b);
    state.tracks[trackId].blocks.sort(byStart);
    if (b.start + b.dur > state.dur) state.dur = r2(b.start + b.dur + 0.2);
    persist(); layout(); pick(trackId, b.id); draw();
  }

  /* delete the selected block; the last caption or the scene is never deleted,
     because a cut with nothing on it is not a cut */
  function deleteBlock() {
    if (!sel) { if (window.GuildToast) window.GuildToast('Tap a block first'); return; }
    var tr = state.tracks[sel.track];
    if (!tr) return;
    var list = tr.blocks || [];
    var keep = (sel.track === 'video') ? 1 : 0;
    if (list.length <= keep) { if (window.GuildToast) window.GuildToast('That is the only block on this layer'); return; }
    pushUndo();
    tr.blocks = list.filter(function (b) { return b.id !== sel.id; });
    sel = null;
    var ins = document.querySelector('.edark .edinsp');
    if (ins) ins.dataset.empty = '1';
    persist(); layout(); draw();
  }


  /* ---------- undo / redo ----------
     CapCut has them under the player, so a real one is here: every edit pushes a snapshot of
     the tracks and the undo button restores it. No snapshot, no button (it is disabled). */
  var undoStack = [], redoStack = [];
  function snapNow() {
    try { return JSON.stringify({ dur: state.dur, tracks: state.tracks }); } catch (e) { return ''; }
  }
  function pushUndo() {
    var s2 = snapNow();
    if (!s2) return;
    if (undoStack[undoStack.length - 1] === s2) return;
    undoStack.push(s2);
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
    paintUndoBtns();
  }
  function applySnap(str) {
    try {
      var o = JSON.parse(str);
      state.dur = o.dur; state.tracks = o.tracks;
      sel = null; capSig = '';
      var ins = document.querySelector('.edark .edinsp');
      if (ins) ins.dataset.empty = '1';
      persist(); layout(); draw(); paintUndoBtns();
    } catch (e) {}
  }
  function undo() {
    if (!undoStack.length) return;
    var cur = snapNow();
    var prev = undoStack.pop();
    if (cur) redoStack.push(cur);
    applySnap(prev);
  }
  function redo() {
    if (!redoStack.length) return;
    var cur = snapNow();
    var next = redoStack.pop();
    if (cur) undoStack.push(cur);
    applySnap(next);
  }
  function paintUndoBtns() {
    var u = document.getElementById('tlUndo'), r = document.getElementById('tlRedo');
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
  }
  window.GuildUndo = undo; window.GuildRedo = redo;

  /* ---------- drag and trim ----------
     A block could only be moved through the inspector before; on the timeline it did
     nothing (main, 26 Dec 11:52am). Now a block drags with a finger, its two edges trim,
     and both snap to the playhead, the ends of the cut and the neighbouring blocks -
     which is what makes snapping worth having at all. */
  function snapTime(want, trackId, skipId) {
    if (state.snap === false) return want;
    var cands = [0, state.dur, t];
    try {
      (state.tracks[trackId].blocks || []).forEach(function (b) {
        if (b.id === skipId) return;
        cands.push(b.start, b.start + b.dur);
      });
    } catch (e) {}
    var best = want, bestD = 0.14;
    cands.forEach(function (c) {
      var d = Math.abs(c - want);
      if (d < bestD) { bestD = d; best = c; }
    });
    return best;
  }

  function bindBlockDrag(node, b, trackId) {
    node.style.touchAction = 'none';
    node.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      var pps = state.pps, off = state.off || 0, sc = $('tlScroll');
      var rect = node.getBoundingClientRect();
      var edge = (ev.clientX - rect.left < 12) ? 'l' : ((rect.right - ev.clientX) < 12 ? 'r' : '');
      var x0 = ev.clientX, s0 = b.start, d0 = b.dur, moved = false;
      var before = snapNow();
      ev.stopPropagation();
      function mv(e2) {
        var dx = (e2.clientX - x0) / pps;
        if (!moved && Math.abs(e2.clientX - x0) < 3) return;
        moved = true;
        var node2 = nodes[b.id];
        if (edge === 'l') {
          var ns = Math.max(0, Math.min(s0 + d0 - 0.2, snapTime(s0 + dx, trackId, b.id)));
          b.start = r2(ns); b.dur = r2(s0 + d0 - ns);
        } else if (edge === 'r') {
          b.dur = r2(Math.max(0.2, snapTime(s0 + d0 + dx, trackId, b.id) - b.start));
        } else {
          b.start = r2(Math.max(0, snapTime(s0 + dx, trackId, b.id)));
        }
        var end = b.start + b.dur;
        if (end > state.dur) state.dur = r2(end + 0.2);
        if (node2) {
          node2.style.left = (b.start * pps + off) + 'px';
          node2.style.width = Math.max(12, b.dur * pps - 1) + 'px';
        }
        draw();
      }
      function up() {
        document.removeEventListener('pointermove', mv);
        document.removeEventListener('pointerup', up);
        document.removeEventListener('pointercancel', up);
        if (!moved) { seekTo(b.start); pick(trackId, b.id); return; }
        if (before && before !== snapNow()) { undoStack.push(before); if (undoStack.length > 40) undoStack.shift(); redoStack.length = 0; paintUndoBtns(); }
        persist(); layout(); pick(trackId, b.id);
      }
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', up);
      document.addEventListener('pointercancel', up);
    });
  }

  /* rebuild the caption lane from the script that opened this project. Real work: the
     lines are re-cut with the same rules the first build used. */
  function autoCaptions() {
    var text = '';
    try { text = String(window.GuildLastJob || (state.tracks.caption.blocks[0] || {}).text || ''); } catch (e) {}
    if (!text.trim()) { if (window.GuildToast) window.GuildToast('There is no script to caption'); return; }
    pushUndo();
    var words = text.split(/\s+/).filter(Boolean).slice(0, 60);
    var lines = captionLines(words);
    var at = 0.4, caps = [];
    lines.forEach(function (ln) {
      var d = ln.length * WORD;
      caps.push({ id: 'c' + caps.length, text: ln.join(' '), words: ln.slice(0), start: r2(at), dur: r2(d), src: '' });
      at += d + 0.06;
    });
    if (!caps.length) return;
    state.tracks.caption.blocks = caps;
    if (state.dur < at + 0.4) state.dur = r2(at + 0.4);
    persist(); layout(); draw();
  }
  window.GuildAutoCaptions = autoCaptions;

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
      captions: Object.assign({}, p.captions || {}, (preset() && preset().cap) || {}),
      style: Object.assign({}, p.style || {}, (preset() && preset().style) || {}),
      caption_style_id: state.capStyle || 'guild-box',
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

  /* ---------- effect picker ---------- */
  function closeEffects() {
    var old = document.getElementById('fxPicker');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function fxCard(fx, block, trackId) {
    var c = el('button', 'pkcard' + ((block.fx || 'none') === fx.id ? ' on' : ''));
    c.type = 'button';
    var demo = el('div', 'pkdemo');
    var sample = el('div', 'fx-demo fx-' + fx.id);
    if (fx.kind === 'media') sample.appendChild(el('div', 'fx-sq'));
    else sample.textContent = 'aaj hum';
    demo.appendChild(sample);
    c.appendChild(demo);
    c.appendChild(el('span', 'pkname', fx.name));
    c.appendChild(el('span', 'pktag', fx.kind === 'media' ? 'Image / PNG' : 'Caption'));
    c.addEventListener('click', function () {
      block.fx = fx.id;
      persist();
      closeEffects();
      pick(trackId, block.id);
      if (window.GuildToast) window.GuildToast(fx.name + ' set');
    });
    return c;
  }

  function openEffects(trackId, id) {
    var host = document.getElementById('view-edit');
    var b = blockOf(trackId, id);
    if (!host || !b) return;
    closeEffects();
    var kind = (trackId === 'caption') ? 'text' : 'media';
    var panel = el('div', 'pkpanel');
    panel.id = 'fxPicker';
    var head = el('div', 'pkhead');
    head.appendChild(el('h2', 'pktitle', 'Effect'));
    var x = el('button', 'pkx', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', closeEffects);
    head.appendChild(x);
    panel.appendChild(head);
    panel.appendChild(el('p', 'pknote', 'Effects render into the exported file, not only the preview. The cards animate so you can see what each one does.'));
    var list = (window.GuildEffects || []).filter(function (f) { return f.kind === kind; });
    var grid = el('div', 'pkgrid');
    list.forEach(function (f) { grid.appendChild(fxCard(f, b, trackId)); });
    panel.appendChild(grid);
    host.appendChild(panel);
  }

  /* ---------- caption style picker ---------- */
  function closePicker() {
    var old = document.getElementById('capPicker');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function card(p) {
    var c = el('button', 'pkcard' + (state.capStyle === p.id ? ' on' : ''));
    c.type = 'button';
    c.setAttribute('aria-label', p.name);
    var demo = el('div', 'pkdemo');
    demo.style.background = p.cap.box ? '#0b0e12' : '#141a20';
    var line = el('div', 'pkline');
    line.style.fontFamily = p.look.font || 'Inter, sans-serif';
    line.style.fontWeight = p.look.weight || 700;
    line.style.fontStyle = p.look.italic ? 'italic' : 'normal';
    line.style.color = p.style.base || p.cap.color || '#fff';
    line.style.textTransform = p.cap.upper ? 'uppercase' : 'none';
    line.style.textShadow = [p.look.glow && p.look.glow !== 'none' ? p.look.glow : '', p.look.shadow && p.look.shadow !== 'none' ? p.look.shadow : ''].filter(Boolean).join(', ') || 'none';
    if (p.cap.box) { line.style.background = '#000'; line.style.padding = '2px 5px'; line.style.display = 'inline-block'; }
    ['aaj', 'hum', 'baat', 'karenge'].forEach(function (w, i) {
      var sp = el('span', '', w);
      if (i === 2) sp.style.color = p.style.accent || '#FFD400';
      line.appendChild(sp);
    });
    demo.appendChild(line);
    c.appendChild(demo);
    c.appendChild(el('span', 'pkname', p.name));
    c.appendChild(el('span', 'pktag', p.source === 'alfaaz' ? 'Alfaaz' : 'Ours'));
    c.addEventListener('click', function () {
      state.capStyle = p.id;
      persist();
      closePicker();
      paint();
      if (window.GuildToast) window.GuildToast(p.name + ' applied');
    });
    return c;
  }

  function openPicker() {
    var host = document.getElementById('view-edit');
    if (!host) return;
    closePicker();
    var panel = el('div', 'pkpanel');
    panel.id = 'capPicker';
    var head = el('div', 'pkhead');
    head.appendChild(el('h2', 'pktitle', 'Caption style'));
    var x = el('button', 'pkx', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', closePicker);
    head.appendChild(x);
    panel.appendChild(head);
    panel.appendChild(el('p', 'pknote', 'Tap one to use it on this cut. Alfaaz marks a style measured from the app itself; Ours is one of ours. More styles are being added.'));

    var list = (window.GuildCaptionPresets || []);
    var cats = [];
    list.forEach(function (p) { if (cats.indexOf(p.category) < 0) cats.push(p.category); });
    cats.forEach(function (cat) {
      panel.appendChild(el('h3', 'pkcat', cat));
      var grid = el('div', 'pkgrid');
      list.filter(function (p) { return p.category === cat; }).forEach(function (p) { grid.appendChild(card(p)); });
      panel.appendChild(grid);
    });
    host.appendChild(panel);
  }
  window.GuildCaptionPicker = openPicker;

  /* ---------- entry ---------- */
  function open(text) {
    state = build(text);
    t = (state.tracks.caption.blocks[0] && state.tracks.caption.blocks[0].start) || 0;
    sel = null; playing = false;
    paint();
    rehydrate();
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
    /* the page behind the editor showed as a white band above the top bar (main, 26 Dec
       12:05pm): the whole screen belongs to the editor while it is open */
    try { document.documentElement.classList.add('ed-open'); document.body.classList.add('ed-open'); } catch (e0) {}
    if (panelOpen) panelOpen(jobText);
    try { open(jobText); } catch (e) { if (window.GuildEditPaint) window.GuildEditPaint(); }
  };
})();
