/* Guild v20 — pages, agent cards, avatars. Keeps app.js (the run path) untouched. */
(function () {
  'use strict';
  var DESK = {
    anvil: ['Anvil', 'planner', 'makes the plan'],
    compass: ['Compass', 'researcher', 'finds the facts'],
    quill: ['Quill', 'writer', 'writes it'],
    lens: ['Lens', 'image', 'makes images'],
    reel: ['Reel', 'video', 'builds and exports the video'],
    echo: ['Echo', 'voice', 'makes the audio'],
    reed: ['Reed', 'audio', 'checks audio files'],
    assay: ['Assay', 'checker', 'checks the work'],
    tally: ['Tally', 'analytics', 'reads the numbers']
  };
  function $(id) { return document.getElementById(id); }
  /* agents without face art show their initial, so nothing looks broken */
  function faceFallback(id) {
    var name = (DESK[id] || [id])[0] || id;
    var letter = String(name).charAt(0).toUpperCase();
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
      + '<rect width="64" height="64" rx="14" fill="#f2efeb"/>'
      + '<text x="32" y="43" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="600" fill="#16130f" text-anchor="middle">' + letter + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function setFace(img, id) {
    if (!img) return;
    /* a missing -hi file used to drop straight to an initial tile, which is how Tally
       and Finder ended up with a "T" and an "F" instead of their art. Try the 512 cut
       before the letter. (25 Dec 10:39am) */
    img.onerror = function () {
      img.onerror = function () { img.onerror = null; img.src = faceFallback(id); };
      img.src = id + '-512.webp?v=3';
    };
    img.src = id + '-hi.webp?v=3';
  }


  /* ---------- pages ---------- */
  function show(view) {
    ['chat', 'agents', 'call', 'approvals'].forEach(function (v) {
      var el = $('view-' + v);
      if (el) el.hidden = (v !== view);
    });
    /* the Agent tab owns the roster and every chat opened from it */
    var tab = (view === 'chat') ? 'agents' : view;
    var sws = document.querySelectorAll('.swi');
    for (var i = 0; i < sws.length; i++) sws[i].classList.toggle('on', sws[i].getAttribute('data-view') === tab);
    var bar = $('topSw');
    /* a chat carries no tab bar: back, agent, call only */
    if (bar) bar.hidden = (view === 'call' || view === 'chat');
    document.body.setAttribute('data-view', view);
    window.scrollTo(0, 0);
  }
  /* the switch lives inside each main screen, so the handler is delegated */
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.swi') : null;
    if (b) show(b.getAttribute('data-view'));
  });

  /* ---------- one desk ---------- */
  window.GuildShow = show;
  window.GuildDesk = function (id) {
    /* a line typed for one agent must never be sent to another */
    if (window.GuildDeskId && window.GuildDeskId !== id) {
      var box = document.getElementById('job');
      if (box) { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    window.GuildDeskId = id;
    var d = DESK[id] || [id, '', ''];
    var name = $('deskName');
    if (name) name.textContent = d[0];
    var hi = $('hdrImg');
    if (hi) setFace(hi, id);
    var fb = $('faceBig');
    if (fb) { var fbi = fb.querySelector('img'); if (fbi) fbi.src = id + '-hi.webp?v=3'; fb.hidden = true; }
    if (window.GuildOpenThread) window.GuildOpenThread(id);
    if (window.GuildReactDesk) window.GuildReactDesk(id);
    /* one history entry per chat, so the phone's back button returns to the roster */
    if (!(history.state && history.state.guildView === 'chat')) {
      try { history.pushState({ guildView: 'chat' }, ''); } catch (e) {}
    }
    show('chat');
    var job = $('job');
    if (job) { job.placeholder = d[0] + ', what should it do?'; }
    if (window.GuildToast) window.GuildToast(d[0] + ' is open');
  };

  /* ---------- agent cards ---------- */
  function decorate() {
    var crew = $('crew');
    if (!crew) return;
    var cards = crew.querySelectorAll('.card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var id = card.getAttribute('data-agent');
      var d = DESK[id] || [id, '', ''];
      if (!card.querySelector('.cav')) {
        var img = document.createElement('img');
        img.className = 'cav';
        img.onerror = function () { img.onerror = null; img.src = faceFallback(id); };
        img.src = id + '-512.webp?v=3';
        img.alt = '';
        img.loading = 'lazy';
        card.insertBefore(img, card.firstChild);
      }
      if (!card.querySelector('.st')) {
        var st = document.createElement('span');
        st.className = 'st';
        st.textContent = d[2];
        card.appendChild(st);
      }
      if (!card.querySelector('.tag')) {
        var tag = document.createElement('span');
        tag.className = 'tag';
        var need = card.getAttribute('data-needs') || '';
        tag.textContent = need ? (need + ' not connected') : 'ready';
        card.appendChild(tag);
      }
    }
  }
  var crew = $('crew');
  if (crew && window.MutationObserver) {
    new MutationObserver(decorate).observe(crew, { childList: true });
  }
  decorate();

  /* ---------- search ---------- */
  var search = $('agentSearch');
  if (search) search.addEventListener('input', function () {
    var q = search.value.trim().toLowerCase();
    /* the rows are .arow buttons, not .card: the old selector matched nothing and
       the search box did nothing at all */
    var cards = crew ? crew.querySelectorAll('.arow, .card, [data-agent]') : [];
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].getAttribute('data-agent');
      var d = DESK[id] || ['', '', ''];
      var hay = (d.join(' ') + ' ' + id).toLowerCase();
      cards[i].style.display = (!q || hay.indexOf(q) >= 0) ? '' : 'none';
    }
  });

  /* ---------- call ---------- */
  ['callBtn', 'callBtn2'].forEach(function (id) {
    var b = $(id);
    if (b) b.addEventListener('click', function () {
      /* the call runs without any key: phone voice for speech, the free route for
         replies. A missing Groq key slows it, it does not stop it. */
      var hasKey = false;
      try { var kk = JSON.parse(localStorage.getItem('guild.keys.v1') || '{}'); hasKey = !!(kk && kk.groq); } catch (e) { hasKey = false; }
      if (!hasKey && window.GuildToast) window.GuildToast('Free route pe call — dheema chalega');
      if (window.GuildCallStart) window.GuildCallStart(document.getElementById('deskName') ? (window.GuildDeskId || 'anvil') : 'anvil');
      else show('call');
    });
  });
  /* ---------- expanded face: the agent large, its own emotions under it ------ */
  var fbig = $('faceBig');
  var fbigImg = $('fbImg');
  var fbigStage = $('fbStage');
  var faceOpen = false;
  var faceFrom = null;
  var faceAgent = null;
  var faceRig = null;

  /* the same reaction rig the app and reactions.html use: the transparent face
     plus CSS layers (lids, brows, blush, tear, sparkles). No video, no keying,
     so nothing can lose its eyes or its crown. One state at a time. */
  var EMO = ['idle', 'happy', 'thinking', 'done', 'angry', 'sad', 'listening'];
  /* the flow clips we have, keyed with a clean matte. Anything not listed here
     falls back to the CSS rig, so no character or emotion is ever empty. */
  var CLIPS = {
    anvil: EMO,
    compass: EMO,
    lens: EMO,
    quill: ['idle', 'thinking', 'done', 'angry', 'sad', 'listening'],
    /* Assay's six Flow clips, keyed and framed on one canvas so the body never
       changes size between states; no happy clip, so happy falls back to the rig */
    assay: ['idle', 'thinking', 'done', 'angry', 'sad', 'listening']
  };

  /* Each clip canvas carries headroom above the character (Assay's done pose
     raises the card), and the canvases were cropped per agent, so a plain
     contain fit draws the body smaller than the still art and the face popped
     smaller the moment a clip started. These are the measured still/clip ratios
     per agent, applied from the feet up so the feet stay planted and only the
     headroom grows into the empty space above the stage. */
  var CLIPSCALE = { anvil: 1.27, compass: 0.94, lens: 1.17, quill: 1.18, assay: 1.35 };

  function buildRig(id) {
    if (!fbigImg || !window.GuildRig) return null;
    if (fbigImg.__rw && fbigImg.__rw.__agent !== id && fbigImg.__rw.parentNode) {
      var old = fbigImg.__rw;
      old.parentNode.replaceChild(fbigImg, old);
      fbigImg.__rw = null;
    }
    var w = window.GuildRig(fbigImg, id);
    if (!w) return null;
    w.classList.add('noclip');
    w.style.width = '100%';
    w.style.height = '100%';
    return w;
  }

  /* the video is taken out of the page, not just hidden: with no element there is
     nothing that can draw a paused first frame or a play affordance */
  function stopVideo() {
    var st = fbigStage || $('fbStage');
    if (!st) return;
    var vs = st.querySelectorAll('video');
    for (var i = 0; i < vs.length; i++) {
      try { vs[i].pause(); } catch (e) {}
      vs[i].removeAttribute('src');
      if (vs[i].parentNode) vs[i].parentNode.removeChild(vs[i]);
    }
  }

  /* one animation at a time: the clip if we have it, otherwise the CSS rig,
     and whatever was showing is taken off screen first */
  function playEmotion(state) {
    var id = faceAgent || 'anvil';
    var has = (CLIPS[id] || []).indexOf(state) >= 0;
    if (!faceRig) faceRig = buildRig(id);
    stopVideo();
    if (has && fbigStage) {
      if (faceRig) faceRig.style.visibility = 'hidden';
      var v = document.createElement('video');
      v.muted = true;
      v.defaultMuted = true;
      v.loop = true;
      v.autoplay = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.preload = 'auto';
      v.onerror = function () { showRig(id, state); };
      v.style.transform = 'scale(' + (CLIPSCALE[id] || 1) + ')';
      v.style.transformOrigin = 'bottom center';
      v.src = 'chars/emo/' + id + '-' + state + '.webm';
      fbigStage.appendChild(v);
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () { showRig(id, state); });
      return;
    }
    showRig(id, state);
  }

  function showRig(id, state) {
    stopVideo();
    if (!faceRig) faceRig = buildRig(id);
    if (faceRig) faceRig.style.visibility = 'visible';
    if (window.GuildRigState) window.GuildRigState(faceRig, id, state);
  }

  function openFace(id, fromEl) {
    if (!fbig) return;
    faceAgent = id || 'anvil';
    faceFrom = fromEl || null;
    if (fbigImg) {
      fbigImg.hidden = false;
      setFace(fbigImg, faceAgent);
    }
    stopVideo();
    faceRig = buildRig(faceAgent);
    if (faceRig) faceRig.style.visibility = 'visible';
    if (window.GuildRigState) window.GuildRigState(faceRig, faceAgent, 'idle');
    fbig.hidden = false;
    fbig.setAttribute('aria-hidden', 'false');
    buildEmotions(faceAgent);
    sayNow('idle');
    document.body.classList.add('faceopen');
    faceOpen = true;
    var to = fbigStage ? fbigStage.getBoundingClientRect() : null;
    var from = faceFrom ? faceFrom.getBoundingClientRect() : null;
    if (fbigStage && to && from && to.width > 0 && from.width > 0) {
      var dx = from.left - to.left;
      var dy = from.top - to.top;
      var sc = from.width / to.width;
      fbigStage.style.animation = 'none';
      fbigStage.style.transition = 'none';
      fbigStage.style.transformOrigin = 'top left';
      fbigStage.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + sc + ')';
      void fbigStage.offsetWidth;
      fbigStage.style.transition = 'transform .34s cubic-bezier(.2,.8,.25,1)';
      fbigStage.style.transform = 'translate(0px,0px) scale(1)';
      setTimeout(function () {
        fbigStage.style.transition = '';
        fbigStage.style.transform = '';
        fbigStage.style.transformOrigin = '';
        fbigStage.style.animation = '';
      }, 380);
    }
    try { history.pushState({ face: 1 }, ''); } catch (e) {}
  }

  function closeFace() {
    if (!fbig || !faceOpen) return;
    faceOpen = false;
    document.body.classList.remove('faceopen');
    fbig.hidden = true;
    fbig.setAttribute('aria-hidden', 'true');
    if (fbigStage) { fbigStage.style.transition = ''; fbigStage.style.transform = ''; fbigStage.style.animation = ''; }
    stopVideo();
    if (faceRig && window.GuildRigState) window.GuildRigState(faceRig, faceAgent, 'idle');
    faceFrom = null;
  }

  function backFromFace() {
    if (!faceOpen) return;
    try { history.back(); } catch (e) { closeFace(); }
    setTimeout(function () { if (faceOpen) closeFace(); }, 220);
  }

  window.GuildFaceOpen = openFace;
  window.GuildFaceClose = closeFace;

  var hf = $('hdrFace');
  if (hf) hf.addEventListener('click', function () {
    if (faceOpen) { backFromFace(); return; }
    openFace(window.GuildDeskId || 'anvil', hf.querySelector('img') || hf);
  });

  /* the open agent's emotions, and only its own */
  /* the state is said in the interface, never painted on the character */
  var NOW = { idle: 'Idle', happy: 'Happy', thinking: 'Thinking', done: 'Done', angry: 'Angry', sad: 'Sad', listening: 'Listening' };
  function sayNow(state) {
    var el = document.getElementById('emNow');
    if (el) el.textContent = NOW[state] || '';
    var row = document.getElementById('emRow');
    if (row) {
      var all = row.querySelectorAll('.emo');
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('on', all[i].getAttribute('data-emotion') === state);
    }
  }
  window.GuildFaceNow = sayNow;

  function buildEmotions(id) {
    var row = document.getElementById('emRow');
    if (!row) return;
    row.innerHTML = '';
    EMO.forEach(function (state) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'emo';
      b.setAttribute('data-emotion', state);
      b.textContent = state;
      b.addEventListener('click', function () {
        var all = row.querySelectorAll('.emo');
        for (var i = 0; i < all.length; i++) all[i].classList.toggle('on', all[i] === b);
        sayNow(state);
        playEmotion(state);
      });
      row.appendChild(b);
    });
  }
  window.GuildFaceEmotions = buildEmotions;
  if (fbig) {
    var fbk = $('fbBack');
    if (fbk) fbk.addEventListener('click', function (ev) { ev.stopPropagation(); backFromFace(); });
    fbig.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('#fbStage')) return;
      if (ev.target && ev.target.closest && ev.target.closest('#emRow')) return;
      backFromFace();
    });
  }
  window.addEventListener('popstate', function () { if (faceOpen) closeFace(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && faceOpen) backFromFace(); });

  var stub = $('stubCall');
  if (stub) stub.addEventListener('click', function () {
    var ok = window.GuildVoiceStart ? window.GuildVoiceStart() : false;
    if (ok) {
      show('chat');
      if (window.GuildToast) window.GuildToast('Go ahead, listening');
    } else {
      var h = $('callHead'), sub = $('callSub'), note = $('callNote');
      if (h) h.textContent = 'Voice does not work in this browser';
      if (sub) sub.textContent = 'Older browsers have no mic support. Open a newer Chrome, or type the job in Chat.';
      stub.hidden = true;
      if (note) note.textContent = 'Everything else works in Chat.';
    }
  });

  /* ---------- install bar ---------- */
  var bar = $('installBar');
  var btn = $('installBtn');
  if (btn && bar) {
    var sync = function () { bar.hidden = btn.hidden; };
    new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }

  /* deep link: #agents, #call, #approvals */
  var hash = (location.hash || '').replace('#', '');
  if (['agents', 'call', 'approvals', 'chat'].indexOf(hash) >= 0) show(hash);

  /* header face: always the hi-res cutout of the desk that is open */
  function bootFace() {
    var id = window.GuildDeskId || 'anvil';
    var hi = $('hdrImg');
    if (hi) setFace(hi, id);
    var fb = $('faceBig');
    var fbi = fb ? fb.querySelector('img') : null;
    if (fbi) setFace(fbi, id);
  }
  bootFace();
  window.GuildBootFace = bootFace;

  /* a new deploy takes over: reload once so the page is never half old, half new */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (window.__guildReloaded) return;
      window.__guildReloaded = 1;
      location.reload();
    });
  }
  var bm = $('buildMark');
  if (bm && window.GUILD_BUILD) bm.textContent = 'build ' + window.GUILD_BUILD;
  var bc = $('buildChip');
  if (bc && window.GUILD_BUILD) bc.textContent = window.GUILD_BUILD;

  /* ---------- back: an agent's chat returns to the roster ---------- */
  function backToRoster() {
    if (document.body.getAttribute('data-view') === 'call' && window.GuildCallEnd) { window.GuildCallEnd(); return; }
    show('agents');
  }
  var hb = $('hdrBack');
  if (hb) hb.addEventListener('click', function () {
    if (history.state && history.state.guildView === 'chat') history.back();
    else show('agents');
  });
  window.addEventListener('popstate', function () {
    var v = document.body.getAttribute('data-view');
    if (v === 'chat' || v === 'call') backToRoster();
  });

  /* the bottom nav is gone; the composer sits in the flow, so the page needs no gutter */
  document.body.style.paddingBottom = '';
})();
