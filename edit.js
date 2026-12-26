/* Guild — editing setup. One profile per channel: format, captions, voice, music.
   The renderer (backend/reel/render.py) reads exactly these fields, so what he
   sets here is what the render uses. Stored on this phone only. */
(function () {
  'use strict';
  var LS = 'guild.edit.v1';
  function $(id) { return document.getElementById(id); }
  function read() {
    try { return JSON.parse(localStorage.getItem(LS) || 'null') || {}; } catch (e) { return {}; }
  }
  function write(all) { try { localStorage.setItem(LS, JSON.stringify(all)); } catch (e) {} }

  var DEFAULT = {
    aspect: '9:16', res: 1080, fps: 30, zoom: 'in',
    cap: { on: true, size: 64, pos: 'bottom', box: false, upper: false, color: '#FFFFFF' },
    voice: 'hi-IN-SwaraNeural', rate: '+0%', effect: 'pop', accent: '#FFD400',
    music: { on: true, db: -20 }
  };
  var VOICES = [
    ['hi-IN-SwaraNeural', 'Hindi · Swara'],
    ['hi-IN-MadhurNeural', 'Hindi · Madhur'],
    ['en-IN-NeerjaNeural', 'Indian English · Neerja'],
    ['en-IN-PrabhatNeural', 'Indian English · Prabhat']
  ];
  var SIZES = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };

  /* One Editing screen. Underneath, one remembered profile per channel, applied
     from the job itself: "Padhle Yaar" picks that channel's numbers, "History of
     America" picks its own. No switcher on screen. */
  var all = read();
  if (!all.profiles) {
    var seed = all.profile || all['default'] || null;
    all = { _v: 5, profiles: { default: seed || JSON.parse(JSON.stringify(DEFAULT)) }, notes: {}, last: 'default' };
    write(all);
  }
  all.profiles = all.profiles || {};
  all.notes = all.notes || {};

  function channels() {
    var list = [{ id: 'default', name: 'Default' }];
    try {
      var a = (window.GuildAssignments && window.GuildAssignments()) || null;
      (a || []).forEach(function (x) { if (x && x.id) list.push({ id: x.id, name: x.name || x.id }); });
    } catch (e) {}
    return list;
  }
  function channelFor(text) {
    var t = String(text || '').toLowerCase();
    var hit = 'default';
    channels().forEach(function (c) {
      if (c.id === 'default') return;
      var n = String(c.name).toLowerCase();
      if (n && t.indexOf(n) >= 0) hit = c.id;
    });
    if (hit !== 'default') all.last = hit;
    return hit;
  }
  function current() { return all.last || 'default'; }
  function profile() {
    var k = current();
    if (!all.profiles[k]) all.profiles[k] = JSON.parse(JSON.stringify(DEFAULT));
    var p = all.profiles[k];
    p.cap = p.cap || JSON.parse(JSON.stringify(DEFAULT.cap));
    p.music = p.music || JSON.parse(JSON.stringify(DEFAULT.music));
    p.effect = p.effect || DEFAULT.effect;
    p.accent = p.accent || DEFAULT.accent;
    return p;
  }
  function save() { all._v = 5; write(all); }

  /* ---------- one row: label on the left, control on the right ---------- */
  function row(label, control) {
    var r = document.createElement('div');
    r.className = 'edrow';
    var l = document.createElement('span');
    l.className = 'edlbl';
    l.textContent = label;
    r.appendChild(l);
    r.appendChild(control);
    return r;
  }
  function seg(options, value, onPick) {
    var box = document.createElement('div');
    box.className = 'edseg';
    options.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = o[1];
      if (o[0] === value) b.className = 'on';
      b.addEventListener('click', function () { onPick(o[0]); save(); paint(); });
      box.appendChild(b);
    });
    return box;
  }
  function toggle(on, onPick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'edtoggle' + (on ? ' on' : '');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.innerHTML = '<i></i>';
    b.addEventListener('click', function () { onPick(!on); save(); paint(); });
    return b;
  }
  function range(min, max, step, value, suffix, onPick) {
    var box = document.createElement('div');
    box.className = 'edrange';
    var v = document.createElement('span');
    v.className = 'edval';
    v.textContent = value + (suffix || '');
    var i = document.createElement('input');
    i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = value;
    i.addEventListener('input', function () {
      var n = Number(i.value);
      v.textContent = n + (suffix || '');
      onPick(n); save(); paint();
    });
    box.appendChild(v); box.appendChild(i);
    return box;
  }
  function pick(options, value, onPick) {
    var s = document.createElement('select');
    s.className = 'edpick';
    options.forEach(function (o) {
      var op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      if (o[0] === value) op.selected = true;
      s.appendChild(op);
    });
    s.addEventListener('change', function () { onPick(s.value); save(); paint(); });
    return s;
  }

  function group(title) {
    var h = document.createElement('h2');
    h.className = 'edgroup';
    h.textContent = title;
    return h;
  }

  function paint() {
    var p = profile();
    var wrap = $('edBody');
    if (!wrap) return;
    wrap.innerHTML = '';

    /* which channel's numbers these are, in one line */
    var which = document.createElement('p');
    which.className = 'edwhich';
    var cur = channels().filter(function (c) { return c.id === current(); })[0];
    which.textContent = 'Using ' + ((cur && cur.name) || 'Default') + ' numbers. A job that names a channel picks that one by itself.';
    wrap.appendChild(which);

    /* live preview */
    var prev = document.createElement('div');
    prev.className = 'edprev';
    var frame = document.createElement('div');
    frame.className = 'edframe';
    frame.id = 'edFrame';
    var size = SIZES[p.aspect] || SIZES['9:16'];
    var pw = 190, ph = Math.round(pw * size[1] / size[0]);
    frame.style.width = pw + 'px';
    frame.style.height = ph + 'px';
    var cap = document.createElement('span');
    cap.className = 'edcap';
    cap.textContent = p.cap.upper ? 'AAJ HUM BAAT KARENGE' : 'aaj hum baat karenge';
    var px = Math.max(8, Math.round(p.cap.size / 1080 * 190));
    cap.style.fontSize = px + 'px';
    cap.style.color = p.cap.color;
    cap.style.textTransform = p.cap.upper ? 'uppercase' : 'none';
    cap.style[p.cap.pos === 'bottom' ? 'bottom' : (p.cap.pos === 'top' ? 'top' : 'top')] = '';
    if (p.cap.pos === 'center') { cap.style.top = '50%'; cap.style.bottom = 'auto'; cap.style.transform = 'translateY(-50%)'; }
    else if (p.cap.pos === 'top') { cap.style.top = '12%'; cap.style.bottom = 'auto'; cap.style.transform = 'none'; }
    else { cap.style.bottom = '14%'; cap.style.top = 'auto'; cap.style.transform = 'none'; }
    cap.style.background = p.cap.box ? '#000' : 'transparent';
    cap.style.padding = p.cap.box ? '3px 6px' : '0';
    cap.style.display = p.cap.on ? 'inline-block' : 'none';
    frame.appendChild(cap);
    prev.appendChild(frame);
    wrap.appendChild(prev);

    /* format */
    wrap.appendChild(group('Format'));
    wrap.appendChild(row('Shape', seg([['9:16', '9:16'], ['1:1', '1:1'], ['16:9', '16:9']], p.aspect, function (v) { p.aspect = v; p.res = SIZES[v][0]; })));
    wrap.appendChild(row('Resolution', seg([[1080, '1080p'], [720, '720p']], p.res, function (v) { p.res = v; })));
    wrap.appendChild(row('Frame rate', seg([[30, '30'], [60, '60']], p.fps, function (v) { p.fps = v; })));
    wrap.appendChild(row('Motion', seg([['in', 'Zoom in'], ['out', 'Zoom out'], ['none', 'Still']], p.zoom, function (v) { p.zoom = v; })));

    /* captions */
    wrap.appendChild(group('Captions'));
    wrap.appendChild(row('Captions', toggle(p.cap.on, function (v) { p.cap.on = v; })));
    /* His stated style is the default, stated in one line, not a set of questions: plain
       white text, the spoken word in yellow, black outline, no box or marker behind it.
       The four option rows (size, place, capitals, colour) asked him to design captions
       every time he opened this screen; the style is set and changes in one line in the
       chat (main, 26 Dec 10:03am). No 'Box behind' row either - the renderer never draws
       a box (his rule), so that toggle changed the preview and nothing else. */
    var capNote = document.createElement('p');
    capNote.className = 'ednote';
    capNote.textContent = 'Captions: white text, the word being spoken in yellow, black outline, no box behind. '
      + 'That is your style, set as the default — say one line in the chat to change it.';
    wrap.appendChild(capNote);

    /* voice */
    wrap.appendChild(group('Voiceover'));
    wrap.appendChild(row('Voice', pick(VOICES, p.voice, function (v) { p.voice = v; })));
    wrap.appendChild(row('Speed', seg([['-10%', 'Slower'], ['+0%', 'Normal'], ['+10%', 'Faster']], p.rate, function (v) { p.rate = v; })));

    /* music */
    wrap.appendChild(group('Music'));
    wrap.appendChild(row('Bed', toggle(p.music.on, function (v) { p.music.on = v; })));
    wrap.appendChild(row('Level', range(-30, -6, 1, p.music.db, ' dB', function (v) { p.music.db = v; })));

    /* images: his own still, kept for the next render of this cut */
    wrap.appendChild(group('Images'));
    var imgRow = document.createElement('div');
    imgRow.className = 'edrow';
    var lbl = document.createElement('span');
    lbl.className = 'edlbl';
    lbl.textContent = 'Replace image';
    var picker = document.createElement('label');
    picker.className = 'edpick edfile';
    picker.textContent = (p.image && p.image.name) ? p.image.name : 'Choose file';
    var file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.hidden = true;
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () { p.image = { name: f.name, data: String(rd.result).slice(0, 2000000) }; save(); paint(); };
      rd.readAsDataURL(f);
    });
    picker.appendChild(file);
    imgRow.appendChild(lbl); imgRow.appendChild(picker);
    wrap.appendChild(imgRow);
    if (p.image && p.image.data) {
      var thumb = document.createElement('img');
      thumb.className = 'edthumb';
      thumb.src = p.image.data;
      thumb.alt = 'replacement image';
      wrap.appendChild(thumb);
    }
    var fx = document.createElement('p');
    fx.className = 'ednote';
    fx.textContent = 'Effects and motion are asked for in the chat with Reel, not set here.';
    wrap.appendChild(fx);

    /* export */
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn wide edjson';
    btn.textContent = 'Copy style JSON';
    btn.addEventListener('click', copyJson);
    wrap.appendChild(btn);
    var note = document.createElement('p');
    note.className = 'ednote';
    note.textContent = 'Same numbers the renderer uses. Paste into a reel job, or into the chat and ask Reel to use it.';
    wrap.appendChild(note);
  }

  function jobStyle(jobText) {
    if (jobText) channelFor(jobText);
    var p = profile();
    var size = SIZES[p.aspect] || SIZES['9:16'];
    var short = p.res === 720 ? 0.667 : 1;
    return {
      size: [Math.round(size[0] * short), Math.round(size[1] * short)],
      fps: p.fps,
      voice: p.voice,
      voice_rate: p.rate,
      music_gain_db: p.music.on ? p.music.db : null,
      captions: {
        on: !!p.cap.on, font: 'DejaVu Sans', size: p.cap.size, color: p.cap.color,
        outline: 6, box: !!p.cap.box, position: p.cap.pos, upper: !!p.cap.upper
      },
      zoom: p.zoom,
      style: { id: 'guild-' + p.effect, entrance: p.effect, entrance_ms: 140, accent: p.accent, base: p.cap.color, words_at_once: 1 }
    };
  }
  function copyJson() {
    var text = JSON.stringify(jobStyle(), null, 2);
    function done(ok) {
      if (window.GuildToast) window.GuildToast(ok ? 'Style copied' : 'Copy failed, long-press to copy');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done(ok);
    }
  }

  window.GuildEditProfile = function (jobText) { return jobStyle(jobText); };
  window.GuildEditOpen = function (jobText) {
    if (jobText) channelFor(jobText);
    var v = document.getElementById('view-edit');
    if (!v) return;
    document.body.classList.add('editing');
    ['chat', 'agents', 'call', 'approvals'].forEach(function (x) {
      var el = document.getElementById('view-' + x);
      if (el) el.hidden = true;
    });
    v.hidden = false;
    paint();
    window.scrollTo(0, 0);
  };
  window.GuildEditClose = function () {
    var v = document.getElementById('view-edit');
    if (v) v.hidden = true;
    document.body.classList.remove('editing');
    if (window.GuildShow) window.GuildShow('chat');
  };
  window.GuildEditPaint = paint;
  var back = document.getElementById('edBack');
  if (back) back.addEventListener('click', function () { window.GuildEditClose(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
})();
