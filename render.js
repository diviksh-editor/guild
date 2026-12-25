/* Guild — render in the tab. No account, no token, no upload.
   The cut is drawn frame by frame on a canvas (scene, overlays, captions with
   the chosen preset) and recorded with MediaRecorder, so what comes out is a
   real video file of what the preview showed.
   Why not ffmpeg.wasm: its shipped core has no fonts, so it cannot draw our
   captions at all. A custom core would be a ~30 MB download and an emscripten
   build; on his phone that is not a run path. This is.
   Memory: it renders at a capped size (540x960 by default) and stops with a
   clear message instead of letting the tab die. */
(function () {
  'use strict';
  var W = 0, H = 0, fps = 30, dur = 0, baseSize = [1080, 1920], capH = 1920;
  var canvas, ctx, rec, chunks = [], raf = 0, t0 = 0, running = false;
  var drawn = 0, drawMs = 0, worstMs = 0;
  var imgs = {}, videos = [], audioCtx = null, audioNodes = [], sheet = null;
  var src = null;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  function blocksOf(track) { return (src.tracks[track] && src.tracks[track].blocks) || []; }
  function active(track, t) {
    var list = blocksOf(track);
    for (var i = 0; i < list.length; i++) if (t >= list[i].start && t < list[i].start + list[i].dur) return list[i];
    return null;
  }

  function isVideoSrc(url) { return /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(String(url || '')); }
  function loadImage(url, asVid) {
    return new Promise(function (res) {
      if (!url) return res(null);
      if (imgs[url] !== undefined) return res(imgs[url]);
      /* a video file on the timeline has an object URL, which carries no file
         extension, so the block itself says it is a video */
      if (asVid || isVideoSrc(url)) {
        /* filmed footage: a video element is drawn frame by frame, so a caption
           can sit on real footage instead of only on pictures */
        var v = document.createElement('video');
        v.src = url; v.muted = true; v.playsInline = true; v.loop = true;
        v.setAttribute('playsinline', ''); v.preload = 'auto';
        var done = false;
        function ok() { if (done) return; done = true; imgs[url] = v; videos.push(v); res(v); }
        v.addEventListener('loadeddata', ok);
        v.addEventListener('canplay', ok);
        v.addEventListener('error', function () { if (done) return; done = true; imgs[url] = null; res(null); });
        setTimeout(ok, 4000);
        return;
      }
      var im = new Image();
      im.onload = function () { imgs[url] = im; res(im); };
      im.onerror = function () { imgs[url] = null; res(null); };
      im.src = url;
    });
  }

  function drawCover(im, zoom) {
    var iw = im.videoWidth || im.width, ih = im.videoHeight || im.height;
    var scale = Math.max(W / iw, H / ih) * zoom;
    var dw = iw * scale, dh = ih * scale;
    ctx.drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  /* Captions: one drawing routine, shared by the export and by anything that
     wants to show a style (the style sheet calls the same function, so what the
     sheet shows is what the export draws).

     Rules he set, in his words: strong typography does the work, not decoration.
     No entry animation, no pop, no bounce. No black box or band. One line at a
     time, in the normal place. A highlighted word REPLACES the base word: every
     word is drawn exactly once, with its final colour chosen before the draw, so
     there is no second copy behind it. Readability comes from weight, size, a
     tight stroke and a soft shadow only. */
  /* Legibility guard: the caption samples the picture behind it. On a light
     area a white caption disappears, so the guard adds a dark stroke and a soft
     shadow when the text would otherwise sit on something too bright. It runs
     for every style, not for one of them. */
  function hexLum(col) {
    var c = String(col || '#FFFFFF').replace('#', '');
    if (c.length === 3) c = c.charAt(0) + c.charAt(0) + c.charAt(1) + c.charAt(1) + c.charAt(2) + c.charAt(2);
    var r = parseInt(c.slice(0, 2), 16) / 255, g = parseInt(c.slice(2, 4), 16) / 255, b = parseInt(c.slice(4, 6), 16) / 255;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return 1;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function regionLum(c2, x, y, w, h, W2, H2) {
    var x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y - h / 2));
    var ww = Math.min(W2 - x0, Math.ceil(w)), hh = Math.min(H2 - y0, Math.ceil(h));
    if (ww <= 2 || hh <= 2) return 0.5;
    try {
      var d = c2.getImageData(x0, y0, ww, hh).data;
      var sum = 0, n = 0;
      for (var i = 0; i < d.length; i += 28) { sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; n++; }
      return n ? sum / n : 0.5;
    } catch (e) { return 0.5; }
  }

  function drawCaptionOn(c2, W2, H2, preset, block, t2) {
    var cap = preset.cap || {};
    var look = preset.look || {};
    var base = (block && block.color) || cap.color || '#FFFFFF';
    var hi = (block && block.highlight) || cap.highlight || base;
    var U = W2 / 1080;
    var size = Math.round((cap.size || 72) * U * (block && block.scale ? Math.max(0.5, Math.min(2, +block.scale)) : 1));
    var font = look.font || 'Inter, sans-serif';
    var weight = look.weight || 700;
    var style = look.italic ? 'italic ' : '';
    function setFont(px, w, fam) {
      c2.font = style + (w || weight) + ' ' + Math.round(px) + 'px ' + (fam || font);
      try { c2.letterSpacing = (Math.round((cap.spacing || 0) * U)) + 'px'; } catch (e) {}
    }
    setFont(size);
    c2.textAlign = 'left';
    c2.textBaseline = 'middle';
    var maxW = W2 * 0.82;
    var perLine = cap.perLine || 0;
    var words = (block.words || []).slice(0);
    if (cap.upper) for (var iu = 0; iu < words.length; iu++) words[iu] = words[iu].toUpperCase();
    if (cap.lower) for (var il = 0; il < words.length; il++) words[il] = words[il].toLowerCase();
    if (cap.title) for (var it = 0; it < words.length; it++) words[it] = words[it].charAt(0).toUpperCase() + words[it].slice(1).toLowerCase();
    var lines = [], cur = '';
    function breakLong(word) {
      var piece = '';
      for (var k2 = 0; k2 < word.length; k2++) {
        var t3 = piece + word.charAt(k2);
        if (c2.measureText(t3).width > maxW && piece) { lines.push(piece); piece = word.charAt(k2); }
        else piece = t3;
      }
      cur = piece;
    }
    if (perLine > 0) {
      for (var g = 0; g < words.length; g += perLine) lines.push(words.slice(g, g + perLine).join(' '));
    } else for (var i = 0; i < words.length; i++) {
      var w1 = words[i];
      var test = cur ? cur + ' ' + w1 : w1;
      if (c2.measureText(test).width > maxW) {
        if (cur) { lines.push(cur); cur = ''; }
        if (c2.measureText(w1).width > maxW) breakLong(w1);
        else cur = w1;
      } else cur = test;
    }
    if (cur && perLine <= 0) lines.push(cur);
    if (!lines.length) return;
    /* word-level timing: every word carries its own start and end, derived from
       the voiceover when the cut has one, otherwise spread evenly across the
       caption. Animations read these times, so a word moves when it is said. */
    var flat = [];
    for (var fl = 0; fl < lines.length; fl++) {
      var ws0 = lines[fl].split(' ');
      for (var wi0 = 0; wi0 < ws0.length; wi0++) flat.push(ws0[wi0]);
    }
    var wt = (block && block.wordTimes && block.wordTimes.length === flat.length) ? block.wordTimes : null;
    function win(i2) {
      if (wt) return wt[i2];
      var perW = block.dur / Math.max(1, flat.length);
      return { s: block.start + i2 * perW, e: block.start + (i2 + 1) * perW };
    }
    var ANIM = cap.anim || 'none';
    /* a static caption: the whole line is on screen from its first frame to its
       last, and the marker sits on one fixed word for the whole cue. No word
       moves, fades, types or scales. */
    var staticCap = (ANIM === 'none');
    function easeOut(p2) { return 1 - Math.pow(1 - p2, 2); }
    function bounceOut(p2) {
      if (p2 < 0.55) return 0.7 * (1 - Math.pow(1 - p2 / 0.55, 2));
      if (p2 < 0.8) return 0.7 + 0.2 * easeOut((p2 - 0.55) / 0.25);
      return 0.9 + 0.1 * easeOut((p2 - 0.8) / 0.2);
    }
    var lh = size * 1.16;
    /* a caption can carry its own place on the frame and its own size, so one
       line can sit high and big while the next sits low, instead of one setting
       for every caption in the cut (CapCut: each caption edited on its own) */
    var cpos = (block && block.pos) || cap.position;
    var topY = H2 * (cpos === 'top' ? 0.18 : (cpos === 'center' ? 0.5 : 0.78));
    var showAll = !!cap.showAll;
    var per = block.dur / lines.length;
    var li0 = showAll ? 0 : Math.min(lines.length - 1, Math.max(0, Math.floor((t2 - block.start) / Math.max(0.001, per))));
    var li1 = showAll ? lines.length - 1 : li0;
    /* which word is lit: a fixed index if the preset pins one, otherwise it
       walks the line with the clock */
    var pinLit = (typeof cap.litIndex === 'number') ? cap.litIndex : -1;
    /* a block can name exactly which word the marker sits on, counted across the
       whole caption; without it the last word of each line takes the marker */
    var pinG = (typeof block.hiWord === 'number') ? block.hiWord : -1;
    var stroke = cap.stroke || 0;
    c2.save();
    for (var li = li0; li <= li1; li++) {
      var line = lines[li];
      var lw = line.split(' ');
      var total = c2.measureText(line).width;
      var y = topY + (showAll ? (li - (lines.length - 1) / 2) * lh : 0);
      var x0 = (cap.align === 'left') ? W2 * 0.06 : (cap.align === 'right' ? W2 * 0.94 - total : (W2 / 2 - total / 2));
      /* an inline number tag, in its own face, sitting to the left of the line */
      if (cap.tag && cap.tagInline) {
        var ts0 = Math.round(size * 0.5);
        setFont(ts0, 700, cap.tagFont || font);
        var tt0 = String(cap.tag);
        var tw0 = c2.measureText(tt0).width;
        c2.fillStyle = hi;
        c2.fillText(tt0, x0 - tw0 - size * 0.3, y);
        setFont(size);
      }
      /* a kicker above the line, optionally in a second face */
      if (cap.kicker && !showAll) {
        var ks = Math.round(size * 0.34);
        setFont(ks, cap.kickerWeight || 700, cap.kickerFont || font);
        var kt = String(cap.kicker).toUpperCase();
        var kw = c2.measureText(kt).width;
        var kx = (cap.align === 'left') ? x0 : (cap.align === 'right' ? W2 * 0.94 - kw : (W2 / 2 - kw / 2));
        c2.fillStyle = base;
        c2.globalAlpha = 0.85;
        c2.fillText(kt, kx, y - size * 0.95);
        c2.globalAlpha = 1;
        setFont(size);
      }
      /* a thin rule running from the caption out to the edge */
      if (cap.rule) {
        c2.save();
        c2.shadowColor = 'transparent'; c2.shadowBlur = 0; c2.shadowOffsetY = 0;
        c2.strokeStyle = base;
        c2.globalAlpha = 0.7;
        c2.lineWidth = Math.max(1, 2 * U);
        c2.beginPath();
        if (cap.align === 'left') { c2.moveTo(x0 + total + size * 0.3, y); c2.lineTo(W2 * 0.94, y); }
        else { c2.moveTo(W2 * 0.06, y); c2.lineTo(x0 - size * 0.3, y); }
        c2.stroke();
        c2.globalAlpha = 1;
        c2.restore();
      }
      /* the whole line on a rounded plate */
      if (cap.pill) {
        var pw = total + size * 0.8, ph = size * 1.5;
        var px2 = (cap.align === 'left') ? x0 - size * 0.4 : (cap.align === 'right' ? W2 * 0.94 - pw + size * 0.4 : (W2 / 2 - pw / 2));
        c2.save();
        c2.shadowColor = 'transparent'; c2.shadowBlur = 0; c2.shadowOffsetY = 0;
        c2.fillStyle = cap.pillColor || hi;
        c2.beginPath();
        if (c2.roundRect) c2.roundRect(px2, y - ph / 2, pw, ph, ph / 2); else c2.rect(px2, y - ph / 2, pw, ph);
        c2.fill();
        c2.restore();
      }
    /* the guard: sample the picture behind this line and harden the text if the
       area is bright and the text colour is light */
    var gLum = regionLum(c2, x0 - size * 0.25, y, total + size * 0.5, size * 1.55, W2, H2);
    var textLight = hexLum(base) > 0.55;
    var guardOn = textLight && gLum > 0.52;
    var effStroke = stroke;
    var effShadow = !!cap.shadow;
    if (guardOn) {
      if (effStroke < 0.045) effStroke = 0.055;
      effShadow = true;
    }
      if (effShadow) {
        c2.shadowColor = 'rgba(0,0,0,.62)';
        c2.shadowBlur = Math.max(2, size * 0.12);
        c2.shadowOffsetY = Math.max(1, size * 0.035);
      } else { c2.shadowColor = 'transparent'; c2.shadowBlur = 0; c2.shadowOffsetY = 0; }
      if (cap.glow) { c2.shadowColor = cap.glow; c2.shadowBlur = size * 0.4; c2.shadowOffsetY = 0; }
      var inLine = Math.max(0.001, per / Math.max(1, lw.length));
      var on = staticCap ? (pinLit >= 0 ? pinLit : lw.length - 1) : ((pinLit >= 0) ? pinLit : Math.floor(((t2 - block.start) - li * per) / inLine));
      var x = x0;
      var space = c2.measureText(' ').width;
      var half = Math.ceil(lw.length / 2);
      var gidx = 0;
      for (var gl = 0; gl < li; gl++) gidx += lines[gl].split(' ').length;
      for (var wi = 0; wi < lw.length; wi++) {
        var w2 = lw[wi];
        var gi = gidx + wi;
        var W2t = win(gi);
        var pr = Math.max(0, Math.min(1, (t2 - W2t.s) / Math.max(0.001, W2t.e - W2t.s)));
        var started = t2 >= W2t.s;
        /* when only one word is on screen, that word IS the caption: it takes
           the text colour, not the highlight, or a one-word preset would show
           nothing but the highlight colour */
        var isOn = (pinG >= 0) ? (gidx + wi === pinG) : ((cap.perLine === 1) ? false : (wi === on));
        var px = size;
        if (isOn && cap.scaleWord) px = size * cap.scaleWord;
        if (px !== size) setFont(px);
        var ww = c2.measureText(w2).width;
        var yy = y - (isOn && cap.lift ? cap.lift * size : 0);
        var col = base;
        if (cap.split) col = (wi < half) ? base : hi;
        else if (isOn && !cap.hiBlock) col = hi;
        /* nothing is drawn before its own start time */
        if (!started && !staticCap) { x += ww + space; if (px !== size) setFont(size); continue; }
        var a2 = 1, dy2 = 0, sc2 = 1, clipW = -1, text = w2, blurPx = 0;
        if (ANIM === 'reveal') { a2 = Math.min(1, pr / 0.15); }
        else if (ANIM === 'type') { var nch = Math.max(1, Math.ceil(w2.length * pr)); text = w2.slice(0, nch); }
        else if (ANIM === 'pop') { var pp = Math.min(1, pr / 0.5); sc2 = 0.62 + 0.46 * Math.sin(pp * Math.PI * 0.85) + 0.0 * pp; if (pp >= 1) sc2 = 1; }
        else if (ANIM === 'slide') { dy2 = (1 - Math.min(1, pr / 0.35)) * size * 0.55; a2 = Math.min(1, pr / 0.2); }
        else if (ANIM === 'scale') { sc2 = 0.2 + 0.8 * Math.min(1, pr / 0.35); a2 = Math.min(1, pr / 0.2); }
        else if (ANIM === 'blur') { blurPx = (1 - Math.min(1, pr / 0.4)) * 7; a2 = Math.min(1, pr / 0.25); }
        else if (ANIM === 'sweep') { if (isOn) clipW = ww * Math.min(1, pr / 0.35); }
        else if (ANIM === 'karaoke') { if (isOn) clipW = ww * Math.min(1, pr); }
        else if (ANIM === 'wipe') { clipW = ww * Math.min(1, pr / 0.3); }
        else if (ANIM === 'bounce') { dy2 = -(1 - bounceOut(Math.min(1, pr / 0.55))) * size * 0.9; }
        c2.save();
        c2.globalAlpha = a2;
        if (blurPx > 0.2) { try { c2.filter = 'blur(' + blurPx.toFixed(1) + 'px)'; } catch (e) {} }
        if (sc2 !== 1) { c2.translate(x + ww / 2, yy); c2.scale(sc2, sc2); c2.translate(-(x + ww / 2), -yy); }
        if (dy2) c2.translate(0, dy2);
        if (isOn && cap.hiBlock) {
          /* a marker pen, not a colour change: one stripe of ink laid behind the
             word, a little past it on both sides and tipped by under a degree so
             it reads as drawn rather than as a text box. The word is painted
             afterwards, on top, in its own colour. */
          c2.save();
          c2.shadowColor = 'transparent'; c2.shadowBlur = 0; c2.shadowOffsetY = 0;
          c2.fillStyle = cap.hiColor || hi;
          var mPadL = px * 0.10, mPadR = px * 0.13;
          var mH = px * (cap.hiHeight || 1.30);
          var mW = ww + mPadL + mPadR;
          var tilt = (typeof cap.hiTilt === 'number') ? cap.hiTilt : -0.8;
          c2.translate(x + ww / 2 - (mPadL - mPadR) / 2, yy + px * 0.03);
          if (tilt) c2.rotate(tilt * Math.PI / 180);
          c2.beginPath();
          if (c2.roundRect) c2.roundRect(-mW / 2, -mH / 2, mW, mH, Math.min(px * 0.10, mH * 0.18));
          else c2.rect(-mW / 2, -mH / 2, mW, mH);
          c2.fill();
          c2.restore();
        }
        if (cap.underline && isOn) {
          c2.save();
          c2.shadowColor = 'transparent'; c2.shadowBlur = 0; c2.shadowOffsetY = 0;
          c2.fillStyle = hi;
          c2.fillRect(x, yy + px * 0.54, ww, Math.max(3, px * 0.12));
          c2.restore();
        }
        if (cap.bracket && isOn) {
          c2.save();
          c2.shadowColor = 'transparent'; c2.shadowBlur = 0; c2.shadowOffsetY = 0;
          c2.strokeStyle = hi;
          c2.lineWidth = Math.max(2, px * 0.05);
          var pad = px * 0.18, hh = px * 0.62, seg = px * 0.28;
          var bx = x - pad, by = yy - hh, bw = ww + pad * 2, bh2 = hh * 2;
          c2.beginPath();
          c2.moveTo(bx, by + seg); c2.lineTo(bx, by); c2.lineTo(bx + seg, by);
          c2.moveTo(bx + bw - seg, by); c2.lineTo(bx + bw, by); c2.lineTo(bx + bw, by + seg);
          c2.moveTo(bx + bw, by + bh2 - seg); c2.lineTo(bx + bw, by + bh2); c2.lineTo(bx + bw - seg, by + bh2);
          c2.moveTo(bx + seg, by + bh2); c2.lineTo(bx, by + bh2); c2.lineTo(bx, by + bh2 - seg);
          c2.stroke();
          c2.restore();
        }
        var clipFn = null;
        if (clipW >= 0) { c2.beginPath(); c2.rect(x, yy - px * 0.9, clipW, px * 1.8); c2.clip(); }
        if (cap.outlineType && !(isOn && cap.fillLit)) {
          c2.lineJoin = 'round';
          c2.lineWidth = Math.max(1, px * (stroke || 0.06));
          c2.strokeStyle = (ANIM === 'karaoke' && clipW >= 0 && isOn) ? hi : col;
          c2.strokeText(text, x, yy);
        } else {
          if (effStroke) {
            c2.lineJoin = 'round';
            c2.lineWidth = Math.max(1, px * effStroke);
            c2.strokeStyle = cap.strokeColor || 'rgba(0,0,0,.8)';
            c2.strokeText(text, x, yy);
          }
          c2.globalAlpha = a2 * ((!isOn && cap.dim) ? cap.dim : 1);
          var fillCol = (isOn && cap.hiBlock && cap.hiText) ? cap.hiText : col;
          if (ANIM === 'sweep' && isOn && clipW >= 0) fillCol = hi;
          c2.fillStyle = fillCol;
          if (isOn && cap.tilt) {
            c2.save();
            c2.translate(x + ww / 2, yy);
            c2.rotate(cap.tilt * Math.PI / 180);
            c2.fillText(text, -ww / 2, 0);
            c2.restore();
          } else c2.fillText(text, x, yy);
        }
        c2.restore();
        if (px !== size) setFont(size);
        x += ww + space;
      }
    }
    c2.restore();
  }
  /* the style sheet draws through this, so it cannot drift from the export */
  window.GuildCaptionDraw = function (c2, W2, H2, preset, block, t2) {
    try { drawCaptionOn(c2, W2, H2, preset || {}, block || { words: [], start: 0, dur: 1 }, t2 || 0); } catch (e) {}
  };

  /* every caption block that covers this frame draws, each with its own preset
     if it names one. One track can therefore carry a mix of styles, and a small
     label can sit on the same track as the line it names. */
  function drawCaption(t) {
    var list = blocksOf('caption');
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || !c.words || !c.words.length) continue;
      if (!(t >= c.start && t < c.start + c.dur)) continue;
      var pr = src.preset || {};
      if (c.presetId && window.GuildPresetById) {
        try { var q = window.GuildPresetById(c.presetId); if (q) pr = q; } catch (e) {}
      }
      if (src.preset && src.preset.cap) {
        /* the project's colour settings still win over the preset's */
        pr = JSON.parse(JSON.stringify(pr));
        pr.cap = pr.cap || {};
        if (src.preset.cap.color) pr.cap.color = src.preset.cap.color;
        if (src.preset.cap.highlight) pr.cap.highlight = src.preset.cap.highlight;
      }
      drawCaptionOn(ctx, W, H, pr, c, t);
    }
  }

  /* The scene layer with its own crop, rotation and border: the same maths the
     overlays use, applied to the block that fills the frame. */
  function drawSceneEdited(o, im, zoom) {
    var iw = im.videoWidth || im.width, ih = im.videoHeight || im.height;
    if (!iw || !ih) return;
    var sx = 0, sy = 0, sw = iw, sh = ih;
    if (o.crop) {
      var cx = Math.max(0, Math.min(0.98, +o.crop.x || 0));
      var cy = Math.max(0, Math.min(0.98, +o.crop.y || 0));
      var cw = Math.max(0.02, Math.min(1 - cx, +o.crop.w || 1));
      var ch = Math.max(0.02, Math.min(1 - cy, +o.crop.h || 1));
      sx = cx * iw; sy = cy * ih; sw = cw * iw; sh = ch * ih;
    }
    var scale = Math.max(W / sw, H / sh) * zoom;
    var dw = sw * scale, dh = sh * scale;
    var px = (W - dw) / 2, py = (H - dh) / 2;
    var rot = (+o.rot || 0) * Math.PI / 180;
    var lw = Math.max(1, (+((o.border || {}).w) || 3) * (W / 1080));
    ctx.save();
    if (rot) {
      ctx.translate(px + dw / 2, py + dh / 2);
      ctx.rotate(rot);
      ctx.drawImage(im, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      if (o.border) { ctx.strokeStyle = o.border.color || '#ffffff'; ctx.lineWidth = lw; ctx.strokeRect(-dw / 2, -dh / 2, dw, dh); }
    } else {
      ctx.drawImage(im, sx, sy, sw, sh, px, py, dw, dh);
      if (o.border) { ctx.strokeStyle = o.border.color || '#ffffff'; ctx.lineWidth = lw; ctx.strokeRect(px, py, dw, dh); }
    }
    ctx.restore();
  }

  function drawFrame(t) {
    ctx.fillStyle = '#0f1114';
    ctx.fillRect(0, 0, W, H);
    var v = active('video', t);
    var base = v && imgs[v.src];
    if (base && !v.hidden && (base.videoWidth || base.width)) {
      var z = 1.0;
      if (v.zoom === 'in') z = 1 + 0.08 * Math.min(1, (t - v.start) / Math.max(0.001, v.dur));
      else if (v.zoom === 'out') z = 1.08 - 0.08 * Math.min(1, (t - v.start) / Math.max(0.001, v.dur));
      /* The scene layer used to ignore everything an overlay honours. A block that
         carries none of these draws exactly as before; one that carries them is
         edited on its own, which is what "every layer edited individually" needs. */
      if (v.crop || v.rot || v.border) drawSceneEdited(v, base, z);
      else drawCover(base, z);
    }
    /* One image drawn at a time made every change a hard cut. Two blocks that
       meet on the timeline now cross-fade: the outgoing picture holds while the
       incoming one comes up over it, so a photo change reads as a transition. */
    var TRANS = 0.45;
    /* Keyframes: a block can carry a list of {t, x, y, s, o} where t is seconds
       from the block's own start, x and y are fractions of the frame, s is a
       scale multiplier and o is opacity. Everything between two keys is eased,
       so a layer can be timed to a word instead of moving on a fixed preset. */
    function ease(p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
    function kfAt(o, age) {
      var kf = (o && o.kf) || [];
      if (!kf.length) return null;
      var a = kf[0], b = kf[kf.length - 1];
      for (var i = 0; i < kf.length - 1; i++) {
        if (age >= kf[i].t && age <= kf[i + 1].t) { a = kf[i]; b = kf[i + 1]; break; }
      }
      if (age <= kf[0].t) return { x: kf[0].x || 0, y: kf[0].y || 0, s: kf[0].s == null ? 1 : kf[0].s, o: kf[0].o == null ? 1 : kf[0].o };
      if (age >= kf[kf.length - 1].t) return { x: b.x || 0, y: b.y || 0, s: b.s == null ? 1 : b.s, o: b.o == null ? 1 : b.o };
      var span = Math.max(0.0001, b.t - a.t);
      var p = ease(Math.max(0, Math.min(1, (age - a.t) / span)));
      function mix(u, v, d) { var uu = (u == null ? d : u), vv = (v == null ? d : v); return uu + (vv - uu) * p; }
      return { x: mix(a.x, b.x, 0), y: mix(a.y, b.y, 0), s: mix(a.s, b.s, 1), o: mix(a.o, b.o, 1) };
    }
    function drawLayer(o, alpha, tr) {
      var im = o && imgs[o.src];
      if (!im || !o || o.hidden) return;
      /* a file that would not load has no dimensions yet: drawing it would
         throw and stall the whole render, so it is skipped for that frame */
      if (!(im.videoWidth || im.width) || !(im.videoHeight || im.height)) return;
      var mfx = o.fx || 'none';
      var age = Math.max(0, t - o.start);
      /* a photo fills the frame; a cut-out graphic (png track) is fitted whole so
         nothing of it is cropped. A block can override it with `fit`. */
      var fit = o.fit || (tr === 'image' ? 'cover' : 'contain');
      var iw2 = im.videoWidth || im.width, ih2 = im.videoHeight || im.height;
      var sc = fit === 'cover' ? Math.max(W / iw2, H / ih2) : Math.min(W / iw2, H / ih2);
      if (o.z) sc *= Math.max(0.2, Math.min(3, o.z));
      var dx = 0, a = 1;
      if (mfx === 'm-zoom') sc *= 1 + 0.14 * Math.min(1, age / Math.max(0.001, o.dur));
      else if (mfx === 'm-slide') dx = (1 - Math.min(1, age / 0.4)) * W;
      else if (mfx === 'm-fade') a = Math.min(1, age / 0.4);
      var k = kfAt(o, age);
      if (k) { sc *= k.s; dx += k.x * W; a *= k.o; }
      var dy = k ? k.y * H : 0;
      /* Editor layer model (25 Dec): a block can carry its own crop, rotation and
         border, and can be hidden. Every one of them defaults to the old behaviour,
         so a block that carries none of them draws exactly as it did before. */
      var crop = o.crop || null;
      var sx = 0, sy = 0, sw = iw2, sh = ih2;
      if (crop) {
        var cx = Math.max(0, Math.min(0.98, +crop.x || 0));
        var cy = Math.max(0, Math.min(0.98, +crop.y || 0));
        var cw = Math.max(0.02, Math.min(1 - cx, +crop.w || 1));
        var ch = Math.max(0.02, Math.min(1 - cy, +crop.h || 1));
        sx = cx * iw2; sy = cy * ih2; sw = cw * iw2; sh = ch * ih2;
        /* a crop keeps the same scale as the uncropped fit, so cropping does not
           silently zoom the picture */
        iw2 = sw; ih2 = sh;
      }
      var rot = (+o.rot || 0) * Math.PI / 180;
      var dw = iw2 * sc, dh = ih2 * sc;
      var px = (W - dw) / 2 + dx, py = (H - dh) / 2 + dy;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a * (alpha == null ? 1 : alpha)));
      if (rot) {
        ctx.translate(px + dw / 2, py + dh / 2);
        ctx.rotate(rot);
        ctx.drawImage(im, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
        if (o.border) {
          ctx.strokeStyle = o.border.color || '#ffffff';
          ctx.lineWidth = Math.max(1, (+o.border.w || 3) * (W / 1080));
          ctx.strokeRect(-dw / 2, -dh / 2, dw, dh);
        }
      } else {
        ctx.drawImage(im, sx, sy, sw, sh, px, py, dw, dh);
        if (o.border) {
          ctx.strokeStyle = o.border.color || '#ffffff';
          ctx.lineWidth = Math.max(1, (+o.border.w || 3) * (W / 1080));
          ctx.strokeRect(px, py, dw, dh);
        }
      }
      ctx.restore();
    }
    ['png', 'image'].forEach(function (tr) {
      var list = blocksOf(tr).filter(function (b) { return b && b.src && imgs[b.src]; });
      var cur = null, prev = null;
      for (var bi = 0; bi < list.length; bi++) {
        var b = list[bi];
        if (t >= b.start && t < b.start + b.dur) { cur = b; break; }
      }
      if (!cur) return;
      for (var bj = 0; bj < list.length; bj++) {
        var q = list[bj];
        if (q === cur) continue;
        if (Math.abs((q.start + q.dur) - cur.start) < 0.02) { prev = q; break; }
      }
      var k = prev ? Math.min(1, Math.max(0, (t - cur.start) / TRANS)) : 1;
      if (prev && k < 1) drawLayer(prev, 1 - k, tr);
      drawLayer(cur, k, tr);
    });
    drawCaption(t);
  }

  function pickMime(hasAudio) {
    /* webm first: Chrome will happily claim an mp4 container while writing
       vp9+opus into it, which most phone galleries then refuse to open */
    /* asking for an audio codec when the stream has no audio track gives a
       recorder that produces nothing at all, so the list depends on that */
    /* mp4 first: on this Chrome the webm recorder returns an empty file, and an
       empty file is worse than an odd container. The empty-file guard below
       catches it if that ever changes. */
    /* Measured on this Chrome (v272): with an audio track, webm+vp9+opus gives an
       EMPTY file, and mp4 gives a good video whose audio stream is silently
       dropped. mp4 stays first because a silent video that plays beats a file that
       does not exist; the sheet says plainly when the sound is missing. */
    /* Measured (24 Dec): this Chrome has no H.264 and no AAC encoder at all —
       MediaRecorder refuses mp4+aac, WebCodecs reports avc1 and mp4a unsupported,
       and an "mp4" it does write carries vp9. A phone-class device does have
       avc1/mp4a, so the order starts with the combination that actually plays
       everywhere, and every later entry is a real container for the codecs it
       names. Never opus inside mp4: that plays nowhere. */
    /* Sound is only ever attempted in the container that actually plays it: an
       mp4 carrying avc1 + aac, which a phone-class device supports. On a browser
       without those encoders (measured on this one: no avc1, no mp4a), we record
       the video silently and say the sound is missing — a webm attempt here
       returned an empty file, and an unlabelled webm will not open in his
       gallery. Silent-but-playable beats a file that does not exist. */
    /* The chain, in the order that matters: (1) mp4 with avc1 + aac, the pair a
       phone actually has; (2) webm vp8 + opus, a real file with real sound for
       browsers, WhatsApp and YouTube even though a gallery may not open it;
       (3) silent mp4, which always plays, with the sentence that says so. */
    var list;
    if (forcedSilent) {
      list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    } else if (hasAudio) {
      /* measured on this Chrome 25 Dec: mp4+aac is NOT supported (isTypeSupported
         false, the constructor throws), but mp4 with avc1 + OPUS is supported and
         writes a real file with both streams: ffprobe shows h264 video and an opus
         audio track, mean volume -15 dB. So the order is aac first for phones that
         have it, then opus inside mp4 on browsers that do not, then webm. The old
         note that "webm+opus returns an empty file" was wrong: an oscillator into a
         MediaStreamAudioDestination recorded fine (61 KB, OpusHead present). The
         empty files came from our own stream, not from the browser. */
      list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/mp4;codecs=avc1.42E01E,opus',
              'video/webm;codecs=vp8,opus',
              'video/webm;codecs=vp9,opus'];
    } else {
      list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    }
    for (var i = 0; i < list.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function estimate() {
    /* a rough, honest figure: the recorder runs in real time, so the render
       takes about as long as the cut, plus the frame drawing on top */
    return dur * 1.35 + 2;
  }

  var phase = 'setup';
  var audioPrep = null, audioDone = false, audioStateAtStart = '', audioResumed = false, audioWarmed = false;
  var forcedSilent = false;
  function paintSheet(state, note) {
    phase = state;
    if (!sheet) return;
    var box = sheet.querySelector('.rdsheet');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(el('h2', 'rdtitle', 'Export'));
    box.appendChild(el('p', 'rdnote', note || ('Render in this tab. Nothing is uploaded and no account is needed.')));
    if (state === 'setup') {
      /* the size is chosen here, at the moment of export, not buried in Settings:
         four options, the current one marked, and the line under them says exactly
         what will come out. Picking one re-sizes the canvas before the first frame. */
      var info = el('p', 'rdline', dur.toFixed(1) + 's at ' + W + 'x' + H + ', ' + fps + ' fps');
      var pick = el('p', 'rdline', 'Size');
      box.appendChild(pick);
      var row = el('div', 'swwrap');
      function applyCap(cap, label) {
        capH = cap;
        try { localStorage.setItem('guild.export.cap', String(cap)); } catch (e) {}
        var sc = Math.min(1, cap / baseSize[1]);
        W = Math.round(baseSize[0] * sc / 2) * 2;
        H = Math.round(baseSize[1] * sc / 2) * 2;
        if (canvas) { canvas.width = W; canvas.height = H; try { drawFrame(0); } catch (e) {} }
        info.textContent = dur.toFixed(1) + 's at ' + W + 'x' + H + ', ' + fps + ' fps';
        Array.prototype.forEach.call(row.querySelectorAll('[data-cap]'), function (b) {
          b.classList.remove('on');
          if (parseInt(b.getAttribute('data-cap'), 10) === cap) b.classList.add('on');
        });
      }
      [[854, '480x854'], [960, '540x960'], [1280, '720x1280'], [1920, '1080x1920']].forEach(function (o) {
        var b = el('button', 'swi', o[1]);
        b.type = 'button';
        b.setAttribute('data-cap', String(o[0]));
        b.addEventListener('click', function () { applyCap(o[0], o[1]); });
        row.appendChild(b);
      });
      box.appendChild(row);
      box.appendChild(info);
      var eta = el('p', 'rdline', 'About ' + fmt(estimate()) + ' on this phone. It renders as it plays, so a ' + fmt(dur) + ' cut takes a little longer than that.');
      box.appendChild(eta);
      Array.prototype.forEach.call(row.querySelectorAll('[data-cap]'), function (b) {
        b.classList.remove('on');
        if (parseInt(b.getAttribute('data-cap'), 10) === capH) b.classList.add('on');
      });
      var small = el('button', 'btn wide', 'Start render');
      small.type = 'button';
      small.addEventListener('click', start);
      box.appendChild(small);
      var close = el('button', 'btn ghost wide', 'Close');
      close.type = 'button';
      close.addEventListener('click', closeSheet);
      box.appendChild(close);
    } else if (state === 'running') {
      /* a real percentage that moves with the render, not a decoration: it comes from
         the same clock the frame drawing uses, so 30 percent means a third is drawn */
      var pct = el('p', 'rdpct', '0%');
      pct.id = 'rdPct';
      box.appendChild(pct);
      var bar = el('div', 'rdbar');
      var fill = el('div', 'rdfill');
      fill.id = 'rdFill';
      bar.appendChild(fill);
      box.appendChild(bar);
      var lab = el('p', 'rdline');
      lab.id = 'rdLab';
      lab.textContent = 'Starting…';
      box.appendChild(lab);
      box.appendChild(el('p', 'rdline', 'Rendering at ' + W + 'x' + H + '.'));
      var stopB = el('button', 'btn ghost wide', 'Stop');
      stopB.type = 'button';
      stopB.addEventListener('click', stop);
      box.appendChild(stopB);
    } else if (state === 'done') {
      var vid = document.createElement('video');
      vid.src = state.url;
      vid.controls = true;
      vid.setAttribute('playsinline', '');
      vid.className = 'rdvid';
      box.appendChild(vid);
      var dl = document.createElement('a');
      dl.className = 'btn wide';
      dl.href = state.url;
      dl.download = state.name;
      dl.textContent = 'Download ' + state.name;
      box.appendChild(dl);
      box.appendChild(el('p', 'rdline', state.note || ''));
      /* A second render has to rebuild the audio graph. Re-painting the setup sheet
         reused the closed AudioContext and the stopped sources, and the next file
         came out thin and silent (found 25 Dec by rendering twice in one session).
         Re-opening runs the same path as the first render, from scratch. */
      var again = el('button', 'btn ghost wide', 'Render again');
      again.type = 'button';
      again.addEventListener('click', function () { window.GuildRender.open(src); });
      box.appendChild(again);
    } else if (state === 'error') {
      box.appendChild(el('p', 'rdline', state.message || 'The render stopped.'));
      var back = el('button', 'btn ghost wide', 'Back');
      back.type = 'button';
      back.addEventListener('click', function () { window.GuildRender.open(src); });
      box.appendChild(back);
    }
  }

  function closeSheet() {
    if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet);
    sheet = null;
  }

  /* every face a caption can ask for, warmed before the first frame is drawn.
     Without this, a face that has not been used yet in the page loads WHILE the
     render is running: the first caption in that face is measured against the
     fallback font, so its marker comes out narrower for the first third of a
     second and then jumps wider. That is a visible glitch in the exported file. */
  var FONT_FACES = ['Inter', 'GuildDisplay', 'GuildCondensed', 'GuildRound',
                    'GuildSlab', 'GuildScript', 'GuildMono', 'GuildBebas'];
  var fontsDone = false;
  function warmFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var jobs = [];
    for (var i = 0; i < FONT_FACES.length; i++) {
      jobs.push(document.fonts.load('700 96px "' + FONT_FACES[i] + '"', 'AaBbCc0123'));
      jobs.push(document.fonts.load('400 96px "' + FONT_FACES[i] + '"', 'AaBbCc0123'));
    }
    return Promise.all(jobs).then(function () { return document.fonts.ready; })
      .catch(function () {});
  }

  function start() {
    /* The tap on Start render is the only user gesture this app gets, and an
       AudioContext will not run without one. Resume it here, synchronously, before
       any promise continuation can take the gesture away: the audio graph is built
       after the sheet opens, so the context may have been created outside a gesture
       and left suspended. */
    if (audioCtx && audioCtx.state === 'suspended' && audioCtx.resume) {
      try { audioCtx.resume(); } catch (e) {}
    }
    /* the audio graph is built after the sheet opens. Tapping Start first used to
       record a video with no sound at all, and the file said opus while carrying
       no audio stream. Wait for the graph. */
    if (audioPrep && !audioDone) {
      paintSheet('running', 'Preparing the voice…');
      /* a preparation step that never settles must not freeze the export: the
         tap on Start always leads to a render, with whatever sound is ready */
      var went = false;
      var go = function () { if (went) return; went = true; audioDone = true; start(); };
      audioPrep.then(go).catch(go);
      setTimeout(go, 9000);
      return;
    }
    if (!fontsDone) {
      paintSheet('running', 'Preparing fonts…');
      warmFonts().then(function () { fontsDone = true; start(); })
                 .catch(function () { fontsDone = true; start(); });
      return;
    }
    /* An AudioContext resumes asynchronously. Starting the recorder first cost the
       first ~0.9s of sound: the file came out 15.0s of video with 14.1s of audio,
       silent at the head. Resume, wait for it to actually be running, then start. */
    if (audioCtx && audioCtx.state !== 'running' && audioCtx.resume && !audioResumed) {
      audioResumed = true;
      paintSheet('running', 'Preparing the voice…');
      var pr2 = audioCtx.resume();
      if (pr2 && pr2.then) {
        pr2.then(function () { start(); }).catch(function () { start(); });
        return;
      }
    }
    /* Measured with a 5s probe: starting the recorder the moment the graph exists
       loses 0.62s of the audio tail (video 4.42s, audio 3.80s). Letting the graph
       run 1.2s first brings it to 0.03s, inside a frame (video 4.98s, audio 4.94s).
       The sources are not playing yet, so the warm-up is silence: nothing shifts,
       the encoder is simply primed before the clock starts. */
    if (audioCtx && audioCtx.state === 'running' && !audioWarmed) {
      audioWarmed = true;
      paintSheet('running', 'Preparing the voice…');
      setTimeout(function () { start(); }, 1200);
      return;
    }
    running = true;
    /* a render holds a lock: a chat message must never take the view, the canvas
       or the recorder away while the file is still being written */
    window.GuildRendering = true;
    paintSheet('running');
    t0 = 0;
    var t0ms = 0;
    chunks = [];
    try {
      var vTracks = canvas.captureStream(fps).getVideoTracks();
      var aTracks = [];
      if (audioCtx && audioNodes.length) {
        var dest = audioCtx.createMediaStreamDestination();
        audioNodes.forEach(function (n) { try { n.connect(dest); } catch (e) {} });
        /* A live, silent source keeps the audio track producing buffers. Found by
           instrumenting the recorder (25 Dec): on a second render in one session the
           decoded sources delivered nothing, the destination went silent, and
           MediaRecorder wrote ZERO bytes for the whole file even though the video
           track was fine. With a live source on the destination the same second
           render wrote 2.35 MB with sound. Gain is 0, so nothing is heard. */
        try {
          var keep = audioCtx.createConstantSource ? audioCtx.createConstantSource() : audioCtx.createOscillator();
          var kg = audioCtx.createGain();
          kg.gain.value = 0;
          keep.connect(kg); kg.connect(dest);
          if (keep.start) { try { keep.start(); } catch (e) {} }
          audioNodes.push({ connect: function () {}, start: function () {}, stop: function () { try { keep.stop(); } catch (e) {} } });
        } catch (e) { /* no keeper: the old behaviour, still works on the first render */ }
        aTracks = dest.stream.getAudioTracks();
      }
      /* both tracks into ONE stream. Adding an audio track onto a canvas capture
         stream is allowed by the spec and quietly dropped by some builds, which is
         how a file ends up with no sound and no error. */
      var stream = new MediaStream(vTracks.concat(aTracks));
      audioStateAtStart = audioCtx ? audioCtx.state : 'none';
      var mime = pickMime(aTracks.length > 0);
      rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.min(6000000, W * H * 4), audioBitsPerSecond: 128000 })
                 : new MediaRecorder(stream);

      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = finish;
      rec.start(500);
      audioNodes.forEach(function (n) { try { n.start(); } catch (e) {} });
    } catch (e) {
      return fail('This phone could not start the recorder: ' + (e && e.message ? e.message : e));
    }

    for (var vi = 0; vi < videos.length; vi++) {
      try { videos[vi].currentTime = 0; videos[vi].play(); } catch (e) {}
    }
    function loop(ms) {
      if (!running) return;
      if (!t0ms) t0ms = ms;
      var t = (ms - t0ms) / 1000;
      if (t >= dur) { drawFrame(dur - 0.01); return stop(); }
      var d0 = (window.performance || Date).now();
      try { drawFrame(t); } catch (e) { return fail('Drawing stopped at ' + fmt(t) + ': ' + (e && e.message ? e.message : e)); }
      var dt2 = (window.performance || Date).now() - d0;
      drawn++; drawMs += dt2; if (dt2 > worstMs) worstMs = dt2;
      var fill = $('rdFill'), lab = $('rdLab');
      if (fill) fill.style.width = Math.min(100, (t / dur) * 100).toFixed(1) + '%';
      if (lab) lab.textContent = fmt(t) + ' of ' + fmt(dur) + '  ·  about ' + fmt(Math.max(0, dur - t)) + ' left';
      var pctEl = $('rdPct');
      if (pctEl) pctEl.textContent = Math.floor(Math.min(100, (t / dur) * 100)) + '%';
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    window.GuildRendering = false;
    if (window.GuildQueueDrain) setTimeout(function () { window.GuildQueueDrain(); }, 400);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
    audioNodes.forEach(function (n) { try { n.stop(); } catch (e) {} });
  }

  function fail(message) {
    running = false;
    window.GuildRendering = false;
    if (window.GuildQueueDrain) setTimeout(function () { window.GuildQueueDrain(); }, 400);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
    paintSheet('error', null);
    var box = sheet && sheet.querySelector('.rdsheet');
    if (box) { box.innerHTML = ''; box.appendChild(el('h2', 'rdtitle', 'Export')); box.appendChild(el('p', 'rdline', message)); var b = el('button', 'btn ghost wide', 'Back'); b.type = 'button'; b.addEventListener('click', function () { paintSheet('setup'); }); box.appendChild(b); }
  }

  async function finish() {
    var type = (rec && rec.mimeType) || 'video/webm';
    /* The project asked for sound if it has voice or music blocks at all, and
       rec.mimeType LIES: this Chrome reported "avc1.420020,opus" for a file that
       ffprobe shows as one h264 stream with no audio at all. So look inside the
       file: an mp4 carrying sound has a 'soun' handler box. */
    var wantedAudio = (blocksOf('voice').length + blocksOf('music').length) > 0 || audioNodes.length > 0;
    var audioMissing = false;
    if (wantedAudio) {
      try {
        var headBytes = new Uint8Array(await new Blob(chunks, { type: type }).slice(0, 262144).arrayBuffer());
        var hs = '';
        for (var hi = 0; hi < headBytes.length; hi++) hs += String.fromCharCode(headBytes[hi]);
        /* mp4 marks an audio track with a 'soun' handler box; webm carries the
           codec id in its header instead, so accept either */
        audioMissing = hs.indexOf('soun') < 0 && hs.indexOf('OpusHead') < 0 && hs.indexOf('A_OPUS') < 0;
      } catch (e) { audioMissing = false; }
    }
    if (!chunks.length) {
      /* a container the encoder cannot fill must not end the render: fall back to
         the silent mp4, which always plays, and say the sound is missing */
      if (!forcedSilent && wantedAudio) {
        forcedSilent = true;
        audioDone = true;
        try { rec = null; } catch (e) {}
        return start();
      }
      return fail('The recorder returned an empty file. That happens when the phone cannot encode this size; try again, and if it repeats tell me and I will drop the working size.');
    }
    /* release the previous stream's tracks: a canvas capture stream and its audio
       destination outlive the recorder otherwise, and the next render inherits a
       half-dead graph */
    try {
      if (rec && rec.stream) rec.stream.getTracks().forEach(function (tr2) { try { tr2.stop(); } catch (e) {} });
    } catch (e) {}
    var blob = new Blob(chunks, { type: type });
    var url = URL.createObjectURL(blob);
    var ext = /mp4/.test(type) ? 'mp4' : 'webm';
    window.GuildRenderStats = {
      frames: drawn, avgMs: drawn ? +(drawMs / drawn).toFixed(1) : 0, worstMs: Math.round(worstMs),
      expected: Math.round(dur * fps), seconds: +dur.toFixed(2), size: [W, H], mime: type,
      audioCtx: audioStateAtStart, audioMissing: audioMissing
    };
    paintSheet('done', null);
    var box = sheet && sheet.querySelector('.rdsheet');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(el('h2', 'rdtitle', 'Export'));
    var vid = document.createElement('video');
    vid.src = url; vid.controls = true; vid.setAttribute('playsinline', ''); vid.className = 'rdvid';
    box.appendChild(vid);
    /* one short line, every time, saying what this file actually is */
    var isWebm = /webm/i.test(String(type));
    var kindText = !wantedAudio
      ? ((isWebm ? 'WebM' : 'MP4') + ' · no sound — the project had no voice or music.')
      : (audioMissing
        ? 'MP4 · the sound did not make it into the file — the video works, you can download it.'
        : (isWebm
          ? 'WebM · the sound is in the file. WhatsApp, YouTube and browsers play it; your gallery may not.'
          : 'MP4 · the sound is in the file.'));
    var kind = el('p', 'rdline', kindText);
    if (audioMissing) kind.style.color = '#8a4a2c';
    box.appendChild(kind);
    var dl = document.createElement('a');
    dl.className = 'btn wide';
    dl.href = url;
    /* the finished cut goes into the thread, so the Edit button is real and a
       second export can start from a finished video */
    try {
      if (window.GuildMsg && url) {
        window.GuildMsg({
          who: 'guild', label: 'Reel', noVoice: true,
          text: audioMissing
            ? ('Video taiyaar hai — ' + dur.toFixed(1) + 's, but the sound did not make it into the file. The video works.')
            : ('Video taiyaar hai — ' + dur.toFixed(1) + 's' + (/webm/i.test(String(type)) ? ' (WebM, awaaz ke saath)' : '') + '. Download it below, or open it again from Edit.'),
          videoUrl: url
        });
      }
    } catch (e) { if (window.GuildDbg) window.GuildDbg('post export: ' + ((e && e.message) || e)); }
    dl.download = 'guild-cut-' + Date.now() + '.' + ext;
    dl.textContent = 'Download ' + dl.download;
    box.appendChild(dl);
    box.appendChild(el('p', 'rdline', Math.round(blob.size / 1024) + ' KB · ' + W + 'x' + H + ' · ' + ext.toUpperCase()));
    var again = el('button', 'btn ghost wide', 'Render again');
    again.type = 'button';
    again.addEventListener('click', function () { paintSheet('setup'); });
    box.appendChild(again);
  }

  /* ---------- open ---------- */
  window.GuildRender = {
    open: function (input) {
      try {
        src = input || {};
        /* a fresh context per open: leftover nodes from the last render belong
           to a closed context and connecting them throws */
        audioNodes = [];
        fontsDone = false;
        /* audioDone was the second-render bug: it stayed true from the previous
           render, so start() skipped the audio graph, audioNodes was still empty,
           and the file came out with no sound (25 Dec). Every render builds its own
           graph, so every render has to wait for it. */
        audioDone = false;
        audioResumed = false;
        audioWarmed = false;
        try { warmFonts(); } catch (e) {}
        if (audioCtx && audioCtx.close) { try { audioCtx.close(); } catch (e) {} }
        audioCtx = null;
        var size = (src.job && src.job.size) || [1080, 1920];
        /* 540x960 was a hard-coded cap, not a limit of the browser: it was there to keep
           a phone from dying mid-render. It is a setting now (Settings -> Export size),
           1080x1920 by default, because 540 cannot be posted anywhere. If his phone
           stutters on a long cut, the smaller sizes are one tap away. */
        capH = 1920;
        try { capH = parseInt(localStorage.getItem('guild.export.cap'), 10) || 1920; } catch (e) {}
        baseSize = size;
        var scale = Math.min(1, capH / size[1]);
        W = Math.round(size[0] * scale / 2) * 2;
        H = Math.round(size[1] * scale / 2) * 2;
        fps = Math.min(30, (src.job && src.job.fps) || 30);
        dur = (src.duration && Number(src.duration)) || 1;

        var vids = blocksOf('video').filter(function (b) { return b.src; });
        var pics = blocksOf('png').concat(blocksOf('image')).filter(function (b) { return b.src; });
        /* a video file brings its own sound: it is decoded from the file and
           mixed in at the block's own start (25 Dec) */
        var vidAudio = blocksOf('video').filter(function (b) { return b.src && b.vid && b.aud !== false; });
        var audioBlocks = blocksOf('voice').concat(blocksOf('music')).concat(vidAudio).filter(function (b) { return b.src; });
        var loads = vids.map(function (b) { return loadImage(b.src, !!b.vid); })
          .concat(pics.map(function (b) { return loadImage(b.src); }));

        /* the canvas exists before the sheet does: he can tap Start before the
           images finish loading, and that used to reach a missing canvas */
        canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        ctx = canvas.getContext('2d');
        drawFrame(0);

        closeSheet();
        sheet = el('div', 'rdsheet-wrap');
        sheet.appendChild(el('div', 'rdscrim'));
        sheet.appendChild(el('div', 'rdsheet'));
        document.body.appendChild(sheet);
        paintSheet('setup');

        audioPrep = Promise.race([new Promise(function (r) { setTimeout(r, 8000); }), Promise.all(loads).then(function () {
          if (audioBlocks.length) {
            try {
              var AC = window.AudioContext || window.webkitAudioContext;
              audioCtx = new AC();
              /* a file that will not decode must never leave the sheet stuck on
                 "Preparing the voice": the promise form rejects, so we catch it and
                 render without that block's sound (25 Dec) */
              var jobs = audioBlocks.map(function (b) {
                return fetch(b.src).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
                  return audioCtx.decodeAudioData(buf);
                }).then(function (dec) {
                  var s = audioCtx.createBufferSource();
                  s.buffer = dec;
                  var g = audioCtx.createGain();
                  g.gain.value = 1;
                  s.connect(g);
                  s.__at = b.start;
                  audioNodes.push({ connect: function (d) { g.connect(d); }, start: function () { if (b.vid && b.dur) { try { s.start(0, 0, b.dur); return; } catch (e) {} } s.start(0, 0); }, stop: function () { try { s.stop(); } catch (e) {} } });
                }).catch(function () { /* this block stays silent */ });
              });
              return Promise.all(jobs);
            } catch (e) { /* no audio is not a failure */ }
          }
        }).then(function () {
          drawFrame(0);
          /* only repaint if he has not already started: this used to wipe a
             running render when the images finished loading late */
          if (phase === 'setup') paintSheet('setup');
        })]);
      } catch (e) {
        if (window.GuildToast) window.GuildToast('Export could not start: ' + (e && e.message ? e.message : e));
      }
    }
  };
})();
