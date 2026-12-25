/* voice.js — one place that picks, tunes and speaks with the best voice the device has.
   Goal: a young, light voice, short lines, and a picker the user can steer. */
(function () {
  'use strict';
  var LS = 'guild.voice.v1';
  var LS_PITCH = 'guild.voice.pitch.v1';
  var DEFAULT_PITCH = 1.0;
  var RATE = 0.95;
  var MAX_CHARS = 120;

  var PRESETS = [
    { id: 1, pitch: 1.05, rate: 0.95 },
    { id: 2, pitch: 1.00, rate: 0.96 },
    { id: 3, pitch: 1.15, rate: 0.95 },
    { id: 4, pitch: 1.35, rate: 0.94 },
    { id: 5, pitch: 0.85, rate: 0.97 },
    { id: 6, pitch: 1.00, rate: 0.95 },
    { id: 7, pitch: 0.90, rate: 0.96 },
    { id: 8, pitch: 1.05, rate: 0.95 }
  ];
  var LS_PRESET = 'guild.voice.preset.v1';
  var preset = 6;
  try {
    var ps = parseInt(localStorage.getItem(LS_PRESET), 10);
    if (ps >= 1 && ps <= 8) preset = ps;
  } catch (e) {}
  var langHint = 'en-IN';

  /* one voice per agent: eight agents, eight different numbers */
  var LS_AGENTS = 'guild.voice.agents.v1';
  var AGENT_DEFAULT = { anvil: 6, compass: 1, quill: 2, lens: 3, reel: 4, echo: 5, reed: 7, assay: 8 };
  var agentVoices = {};
  try { agentVoices = JSON.parse(localStorage.getItem(LS_AGENTS) || '{}') || {}; } catch (e) {}

  function presetFor(agentId) {
    var n = parseInt(agentVoices[agentId], 10);
    if (n >= 1 && n <= 8) return n;
    var d = AGENT_DEFAULT[agentId];
    return (d >= 1 && d <= 8) ? d : 6;
  }

  function setAgentVoice(agentId, n) {
    n = parseInt(n, 10);
    if (!agentId || n < 1 || n > 8) return presetFor(agentId);
    agentVoices[agentId] = n;
    try { localStorage.setItem(LS_AGENTS, JSON.stringify(agentVoices)); } catch (e) {}
    return n;
  }

  function pitchFor(n) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === n) return PRESETS[i].pitch;
    return 1;
  }

  function rateFor(n) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === n) return PRESETS[i].rate;
    return 0.95;
  }

  var cached = [];
  var chosen = null;
  var pitch = DEFAULT_PITCH;
  try { chosen = localStorage.getItem(LS) || null; } catch (e) {}
  try {
    var p = parseFloat(localStorage.getItem(LS_PITCH));
    if (!isNaN(p) && p >= 1 && p <= 2) pitch = p;
  } catch (e) {}

  function presetDef(agentId) {
    var want = agentId ? presetFor(agentId) : preset;
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === want) return PRESETS[i];
    return PRESETS[5];
  }

  var pitchMoved = false;

  function synth() {
    return (typeof window !== 'undefined' && window.speechSynthesis) ? window.speechSynthesis : null;
  }

  function refresh() {
    var s = synth();
    if (!s) return [];
    var v = [];
    try { v = s.getVoices() || []; } catch (e) { v = []; }
    if (v.length) cached = v;
    return cached;
  }

  function vid(v) { return v.voiceURI || v.name || ''; }
  function lang(v) { return (v.lang || '').toLowerCase().replace('_', '-'); }

  /* a boy, not a girl and not a man: male-named voices, pitched up */
  var MALE = ['male', 'man', 'boy', 'david', 'mark', 'george', 'daniel', 'james', 'alex',
    'fred', 'tom', 'aaron', 'arthur', 'gordon', 'rishi', 'ravi', 'madhur', 'hemant',
    'prabhat', 'arjun', 'kabir', 'josh', 'matthew', 'justin', 'oliver', 'thomas', 'liam',
    'noah', 'ethan', 'brian', 'eric', 'guy', 'junior', 'diego', 'jorge', 'luca'];
  var FEMALE = ['female', 'woman', 'girl', 'samantha', 'zira', 'aria', 'jenny', 'michelle',
    'sonia', 'neerja', 'kalpana', 'heera', 'swara', 'veena', 'raveena', 'priya', 'salli',
    'kathy', 'tessa', 'fiona', 'moira', 'karen', 'serena', 'nicky', 'ivy', 'susan',
    'catherine', 'libby', 'hazel', 'shelley'];

  function score(v) {
    var n = (v.name || '').toLowerCase();
    var l = lang(v);
    var isFemale = false, isMale = false, i;
    for (i = 0; i < FEMALE.length; i++) { if (n.indexOf(FEMALE[i]) >= 0) { isFemale = true; break; } }
    for (i = 0; i < MALE.length; i++) { if (n.indexOf(MALE[i]) >= 0) { isMale = true; break; } }
    var langRank = 0;
    if (l.indexOf('en-in') === 0) langRank = 3;
    else if (l.indexOf('en-gb') === 0) langRank = 2;
    else if (l.indexOf('en-us') === 0) langRank = 1;
    else if (l.indexOf('en') === 0) langRank = 0.5;
    var g = /google/i.test(v.name || '') ? 34 : 0;
    return (v.localService ? 20 : 0) + (isMale ? 20 : 0) + (isFemale ? -10 : 0) + langRank + g;
  }

  /* local voices first, because they work offline and never stall */
  function pool() {
    var vs = refresh();
    var local = [];
    for (var i = 0; i < vs.length; i++) if (vs[i].localService) local.push(vs[i]);
    var base = local.length ? local : vs;
    return base.slice().sort(function (a, b) { return score(b) - score(a); });
  }

  function findById(id) {
    if (!id) return null;
    var vs = refresh();
    for (var i = 0; i < vs.length; i++) {
      if (vid(vs[i]) === id || vs[i].name === id) return vs[i];
    }
    return null;
  }

  function poolFor(l) {
    var vs = refresh();
    var want = (l || 'en').slice(0, 2).toLowerCase();
    var hits = [];
    for (var i = 0; i < vs.length; i++) {
      var vl = lang(vs[i]);
      if (vl.indexOf(want) === 0) hits.push(vs[i]);
    }
    if (!hits.length) return pool();
    var local = [];
    for (var j = 0; j < hits.length; j++) if (hits[j].localService) local.push(hits[j]);
    var base = local.length ? local : hits;
    return base.slice().sort(function (a, b) { return score(b) - score(a); });
  }

  function hasVoiceFor(l) {
    var want = String(l || '').slice(0, 2).toLowerCase();
    var vs = refresh();
    for (var i = 0; i < vs.length; i++) if (lang(vs[i]).indexOf(want) === 0) return true;
    return false;
  }

  /* the phone's built-in voices vary wildly: prefer the natural/neural ones by
     name, then any local service voice, before falling back to whatever is there */
  function naturalRank(v) {
    var n = String((v && v.name) || '') + ' ' + String((v && v.voiceURI) || '');
    if (/natural|neural|wavenet|premium|enhanced/i.test(n)) return 3;
    if (/google/i.test(n)) return 2;
    if (v && v.localService) return 1;
    return 0;
  }
  function best(agentId) {
    var p = poolFor(langHint);
    if (!p.length) return null;
    p = p.slice().sort(function (a2, b2) { return naturalRank(b2) - naturalRank(a2); });
    /* one preset per voice, so eight agents do not all sound identical */
    var n = agentId ? presetFor(agentId) : preset;
    return p[(n - 1) % p.length];
  }

  /* one short sentence, never a paragraph */
  function shorten(text) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return '';
    var m = t.match(/^[^.!?…]{1,200}[.!?…]/);
    if (m) t = m[0].trim();
    if (t.length > MAX_CHARS) {
      var cut = t.slice(0, MAX_CHARS);
      var sp = cut.lastIndexOf(' ');
      t = (sp > 60 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, '');
    }
    return t;
  }

  function utter(text, voice, agentId) {
    var u = new SpeechSynthesisUtterance(text);
    if (voice) {
      try { u.voice = voice; } catch (e) {}
      u.lang = voice.lang || 'en-IN';
    } else {
      u.lang = 'en-IN';
    }
    var pr = presetDef(agentId);
    u.rate = Math.min(0.98, Math.max(0.92, pr.rate || RATE));
    u.pitch = pitchMoved ? pitch : pr.pitch;
    u.volume = 1;
    return u;
  }

  function chunk(text) {
    text = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!text) return [];
    if (text.length <= 320) return [text];
    var parts = text.match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) || [text];
    var out = [], buf = '';
    for (var i = 0; i < parts.length; i++) {
      if (buf && (buf + parts[i]).length > 240) { out.push(buf.trim()); buf = parts[i]; }
      else buf += parts[i];
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  var gen = 0;
  var queue = [];
  var speaking = null;
  var onDone = null;
  var onStart = null;

  function notifyStart(agentId) {
    speaking = agentId || 'agent';
    if (typeof onStart === 'function') { try { onStart(agentId); } catch (e) {} }
    if (window.GuildSpeaking) { try { window.GuildSpeaking(agentId || null); } catch (e) {} }
  }

  function notifyEnd() {
    var was = speaking;
    speaking = null;
    if (window.GuildSpeaking) { try { window.GuildSpeaking(null); } catch (e) {} }
    return was;
  }

  /* A phone can report an empty voice list for the first second or two, and
     Android can leave the queue paused after a cancel. Both used to mean silence
     with no explanation. This waits for a voice, resumes, and speaks once. */
  var lastSpoken = { text: '', at: 0 };
  function speakOnce(text, agentId, tries) {
    var s = synth();
    if (!s) return false;
    var body = String(text || '').trim();
    if (!body) return false;
    var now = Date.now();
    if (body === lastSpoken.text && now - lastSpoken.at < 2500) return true;
    var vv = best(agentId);
    if (!vv) {
      try { refresh(); } catch (e) {}
      vv = best(agentId);
    }
    if (!vv && (tries || 0) < 8) {
      /* no voice yet: wait for the phone to publish its list, then speak */
      setTimeout(function () { speakOnce(body, agentId, (tries || 0) + 1); }, 250);
      return true;
    }
    try { s.resume(); } catch (e) {}
    var u = utter(body, vv, agentId);
    u.onstart = function () { lastSpoken = { text: body, at: Date.now() }; notifyStart(agentId); };
    u.onerror = function () {};
    try { s.speak(u); } catch (e) { return false; }
    return true;
  }

  function step(my) {
    if (my !== gen) return;
    var s = synth();
    if (!s || !queue.length) { finish(my); return; }
    var item = queue.shift();
    var vv = best(item.agent);
    if (!vv) {
      /* the phone had not loaded its voice list yet: load it, then speak */
      try { refresh(); } catch (e) {}
      vv = best(item.agent);
    }
    if (!vv) {
      /* the phone has not published a voice yet: wait for it rather than speak
         into nothing */
      var self = my;
      setTimeout(function () {
        if (self !== gen) return;
        queue.unshift(item);
        step(self);
      }, 250);
      return;
    }
    var u = utter(item.text, vv, item.agent);
    var done = false, started = false, tStart = Date.now();
    /* a phone engine can swallow the end event and leave the queue stuck on the
       third or fourth reply: a watchdog moves it on instead of going silent */
    var watchdog = setInterval(function () {
      if (done) { clearInterval(watchdog); return; }
      var waited = Date.now() - tStart;
      if (!started && waited > 1500) {
        started = true;
        var busy = false;
        try { busy = !!s.speaking; } catch (e) {}
        if (!busy) {
          /* it never began: nudge the engine, but never cut a voice that is
             already talking */
          try { s.cancel(); s.resume(); s.speak(u); } catch (e) {}
        }
        return;
      }
      /* only step in when the engine itself says it is not speaking: a voice
         that is still talking must never be cut off mid-sentence */
      var stillTalking = false;
      try { stillTalking = !!s.speaking; } catch (e) {}
      var est = Math.max(4000, String(item.text || '').length * 160);
      if (!stillTalking && waited > est + 6000) {
        if (window.GuildDbg) window.GuildDbg('speech watchdog: no end after ' + Math.round(waited / 1000) + 's');
        try { s.cancel(); s.resume(); } catch (e) {}
        next();
      }
    }, 500);
    u.onstart = function () { started = true; if (my === gen) notifyStart(item.agent); };
    function next() {
      if (done) return;
      done = true;
      clearInterval(watchdog);
      if (my !== gen) return;
      notifyEnd();
      setTimeout(function () { step(my); }, 45);
    }
    u.onend = function () { next(); if (typeof item.then === 'function') { var t = item.then; item.then = null; setTimeout(t, 0); } };
    u.onerror = u.onend;
    try { s.resume(); s.speak(u); } catch (e) { next(); }
  }

  function finish(my) {
    if (my !== gen) return;
    notifyEnd();
    var f = onDone;
    onDone = null;
    if (typeof f === 'function') f();
  }


  /* ---------- real speech: Groq Orpheus ----------
     Confirmed against Groq's docs today: POST /openai/v1/audio/speech,
     model canopylabs/orpheus-v1-english, fields model/input/voice/response_format,
     wav by default. Voices named in the docs: troy, hannah, austin. */
  var ORPHEUS = ['troy', 'hannah', 'austin'];   /* the only three Groq documents for orpheus-v1-english */
  var AGENT_VOICE_ORDER = { anvil: 1, compass: 2, quill: 3, lens: 1, reel: 2, echo: 3, reed: 1, assay: 2 };
  var badVoices = {};
  var ttsAudio = null;
  var ttsCfg = null;
  var liveSources = [];
  var ttsCtx = null;
  var ttsAnalyser = null;
  var ttsRAF = 0;
  var ttsChain = [];
  var ttsBusy = false;
  var ttsDown = false;
  var ttsDownTimer = null;
  function coolDown() {
    ttsDown = true;
    if (ttsDownTimer) clearTimeout(ttsDownTimer);
    ttsDownTimer = setTimeout(function () { ttsDown = false; ttsDownTimer = null; }, 45000);
  }
  function warmUp() { ttsDown = false; if (ttsDownTimer) { clearTimeout(ttsDownTimer); ttsDownTimer = null; } }

  function groqKey() {
    try { var k = JSON.parse(localStorage.getItem('guild.keys.v1') || '{}'); return k.groq || ''; } catch (e) { return ''; }
  }

  function voiceFor(agentId) {
    /* three documented voices across eight agents, fixed per agent so each stays consistent */
    if (agentId && AGENT_VOICE_ORDER[agentId]) return ORPHEUS[(AGENT_VOICE_ORDER[agentId] - 1) % ORPHEUS.length];
    var n = presetFor(null);
    return ORPHEUS[(n - 1) % ORPHEUS.length];
  }

  function levelLoop() {
    if (!ttsAnalyser) return;
    var buf = new Uint8Array(ttsAnalyser.fftSize);
    var tick = function () {
      if (!ttsAnalyser || !ttsAudio || ttsAudio.paused) return;
      ttsAnalyser.getByteTimeDomainData(buf);
      var sum = 0;
      for (var i = 0; i < buf.length; i++) { var d = (buf[i] - 128) / 128; sum += d * d; }
      var rms = Math.sqrt(sum / buf.length);
      try { document.documentElement.style.setProperty('--lvl', String(Math.min(1, rms * 6))); } catch (e) {}
      ttsRAF = requestAnimationFrame(tick);
    };
    tick();
  }

  function ttsContext() {
    if (!ttsCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ttsCtx = new AC();
    }
    if (ttsCtx.state === 'suspended') { try { ttsCtx.resume(); } catch (e) {} }
    return ttsCtx;
  }

  /* playback goes through Web Audio only: no <audio> element exists anywhere,
     so no media player bar can ever appear */
  function playUrl(url, agentId, done) {
    var ctx = ttsContext();
    if (!ctx || !ctx.decodeAudioData) { done(true); return; }
    fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      return new Promise(function (res, rej) { ctx.decodeAudioData(buf, res, rej); });
    }).then(function (audioBuf) {
      var src = ctx.createBufferSource();
      src.buffer = audioBuf;
      liveSources.push(src);
      src.addEventListener('ended', function () {
        var k = liveSources.indexOf(src);
        if (k > -1) liveSources.splice(k, 1);
      });
      var an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      an.connect(ctx.destination);
      ttsAnalyser = an;
      voiceMark('orpheus/' + (window.__ttsVoice || voiceFor(agentId)));
      if (window.GuildSpeaking) window.GuildSpeaking(agentId || null);
      levelLoop();
      src.onended = function () {
        if (window.GuildSpeaking) window.GuildSpeaking(null);
        try { document.documentElement.style.setProperty('--lvl', '0'); } catch (e) {}
        ttsAnalyser = null;
        done();
      };
      src.start(0);
    }).catch(function () { done(true); });
  }

  function voiceMark(tag) {
    try { window.__voicePath = tag; if (window.GuildVoiceMark) window.GuildVoiceMark(tag); } catch (e) {}
  }

  function ttsError(line) {
    try {
      window.__ttsErr = line;
      if (window.GuildTtsError) window.GuildTtsError(line);
    } catch (e) {}
    if (window.GuildToast) window.GuildToast(line);
  }

  function speakGroq(text, agentId, onEnd) {
    try { window.__ttsWhy = 'trying groq'; } catch (e) {}
    try { window.__voicePath = 'groq-orpheus/' + ((ttsCfg && ttsCfg.voice) || 'troy'); } catch (e) {}
    var pieces = chunk(text);
    var i = 0;
    var failed = false;
    function next() {
      if (failed || i >= pieces.length) {
        if (!failed && typeof onEnd === 'function') onEnd();
        ttsBusy = false;
        if (ttsChain.length) { var n = ttsChain.shift(); speakGroq(n.text, n.agent, n.onEnd); }
        return;
      }
      var body = pieces[i++];
      var cfg = ttsCfg || loadTtsCfg();
      if (!cfg) { failed = true; fallbackSynth(text, agentId, onEnd, false); return; }
      var cfgForAgent = { model: cfg.model, shape: cfg.shape, rf: cfg.rf, voice: cfg.voice };
      window.__ttsVoice = cfg.voice;
      fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + groqKey(), 'Content-Type': 'application/json' },
        body: ttsBody(cfgForAgent, body)
      }).then(function (r) {
        if (!r.ok) {
          return r.text().then(function (t) {
            var body = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            var err = new Error('tts ' + r.status + ': ' + (body || '(empty body)'));
            err.raw = true;
            throw err;
          });
        }
        return r.blob();
      }).then(function (blob) {
        var url = URL.createObjectURL(blob);
        playUrl(url, agentId, function (err) {
          setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 500);
          if (err) {
          failed = true; ttsBusy = false; coolDown();
          sayOnce('groqVoiceFailed', 'Groq ki awaaz abhi nahi chal rahi, isliye phone ki awaaz se bol raha hoon. Key theek hai, awaaz ka model jawab nahi de raha.');
          fallbackSynth(text, agentId, onEnd);
          return;
        }
          next();
        });
      }).catch(function (e) {
        var msg = String(e && e.message || '');
        failed = true;
        ttsBusy = false;
        ttsChain = [];
        coolDown();
        ttsError(msg.indexOf('tts ') === 0 ? msg : 'tts error: ' + msg.slice(0, 120));
        fallbackSynth(text, agentId, onEnd, false);
      });
    }
    ttsBusy = true;
    next();
  }

  function fallbackSynth(text, agentId, onEnd, sayWhy) {
    voiceMark('phone fallback');
    synthSpeak(text, onEnd, { agent: agentId });
  }

  function synthSpeak(text, onEnd, opts) {
    var s = synth();
    if (!s) { if (typeof onEnd === 'function') onEnd(); return false; }
    var agentId = (opts && opts.agent) || null;
    var body = (opts && opts.full) ? String(text == null ? '' : text) : shorten(text);
    setLang(detectLang(body));
    var pieces = chunk(body);
    if (!pieces.length) { if (typeof onEnd === 'function') onEnd(); return false; }

    /* queue: never cut in on whoever holds the floor */
    if (opts && opts.queue && (speaking || queue.length)) {
      for (var i = 0; i < pieces.length; i++) queue.push({ text: pieces[i], agent: agentId });
      if (typeof onEnd === 'function') {
        var waitFor = pieces.length;
        var last = pieces.length - 1;
        queue[queue.length - 1].then = onEnd;
      }
      return true;
    }

    gen++;
    var my = gen;
    try { s.cancel(); } catch (e) {}
    try { s.resume(); } catch (e) {}
    queue = [];
    for (var j = 0; j < pieces.length; j++) queue.push({ text: pieces[j], agent: agentId });
    onDone = (typeof onEnd === 'function') ? onEnd : null;
    onStart = (opts && typeof opts.onstart === 'function') ? opts.onstart : null;
    /* Android Chrome swallows the first syllable when speak() follows cancel() at once */
    setTimeout(function () { step(my); }, 110);
    return true;
  }

  /* Android Chrome only lets speech start from a gesture. A reply arrives
     seconds after the tap, so the engine is unlocked on the tap itself with a
     silent utterance; without this the reply is silent on his phone. */
  var primed = false;
  function prime() {
    var s = synth();
    if (!s) return false;
    try { s.resume(); } catch (e) {}
    if (primed) return true;
    try {
      var u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      u.rate = 2;
      s.speak(u);
      primed = true;
    } catch (e) {}
    return true;
  }

  function stop() {
    gen++;
    queue = [];
    onDone = null;
    ttsBusy = false;
    ttsChain = [];
    for (var i = 0; i < liveSources.length; i++) {
      try { liveSources[i].stop(0); } catch (e) {}
    }
    liveSources = [];
    var s = synth();
    if (s) { try { s.cancel(); } catch (e) {} }
    try { document.documentElement.style.setProperty('--lvl', '0'); } catch (e) {}
    if (window.GuildSpeaking) { try { window.GuildSpeaking(null); } catch (e) {} }
    silenceSession();
  }

  /* nothing may keep a media session alive once the app is not in front */
  function silenceSession() {
    try {
      if (navigator.mediaSession) {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
      }
    } catch (e) {}
  }

  function hush() {
    stop();
    try {
      if (ttsCtx && ttsCtx.state === 'running') ttsCtx.suspend();
    } catch (e) {}
    silenceSession();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', hush);
    window.addEventListener('beforeunload', hush);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') hush();
    });
  }

  function setPitch(v) {
    var n = parseFloat(v);
    if (isNaN(n)) return pitch;
    if (n < 1) n = 1;
    if (n > 2) n = 2;
    pitch = Math.round(n * 100) / 100;
    try { localStorage.setItem(LS_PITCH, String(pitch)); } catch (e) {}
    return pitch;
  }

  function sample(id, agentId) {
    var v = findById(id) || best(agentId);
    var s = synth();
    if (!s || !v) return;
    gen++;
    var my = gen;
    try { s.cancel(); } catch (e) {}
    try { s.resume(); } catch (e) {}
    var u = utter('Hi, I am the voice of your team.', v, agentId || null);
    setTimeout(function () {
      if (my !== gen) return;
      try { s.speak(u); } catch (e) {}
    }, 110);
  }

  function choose(id) {
    chosen = id || null;
    try { if (chosen) localStorage.setItem(LS, chosen); else localStorage.removeItem(LS); } catch (e) {}
    return chosen;
  }

  /* next voice in the local pool, for the call screen control */
  function nextVoice() {
    var p = pool();
    if (!p.length) return null;
    var cur = best();
    var idx = -1;
    for (var i = 0; i < p.length; i++) if (cur && vid(p[i]) === vid(cur)) { idx = i; break; }
    var nv = p[(idx + 1) % p.length];
    choose(vid(nv));
    sample(vid(nv));
    return { id: vid(nv), name: nv.name, index: (idx + 1) % p.length + 1, total: p.length };
  }

  function list() {
    var vs = refresh();
    var out = [];
    for (var i = 0; i < vs.length; i++) {
      out.push({
        id: vid(vs[i]), name: vs[i].name || vid(vs[i]), lang: vs[i].lang || '',
        local: !!vs[i].localService, score: score(vs[i])
      });
    }
    out.sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name); });
    return out;
  }

  function renderList(elId) {
    var el = document.getElementById(elId);
    if (!el) return;
    var paint = function () {
      var items = list();
      el.innerHTML = '';
      if (!items.length) {
        var p = document.createElement('p');
        p.className = 'vempty';
        p.textContent = 'No voices found yet. Tap again in a second.';
        el.appendChild(p);
        return;
      }
      var cur = best();
      var curId = cur ? vid(cur) : '';
      items.forEach(function (v) {
        var row = document.createElement('button');
        row.type = 'button';
        row.className = 'vrow' + (v.id === curId ? ' sel' : '');
        var nm = document.createElement('span');
        nm.className = 'vname';
        nm.textContent = v.name;
        var lg = document.createElement('span');
        lg.className = 'vlang';
        lg.textContent = v.lang + (v.local ? '' : ' · network');
        row.appendChild(nm);
        row.appendChild(lg);
        row.addEventListener('click', function () {
          choose(v.id);
          sample(v.id);
          renderList(elId);
        });
        el.appendChild(row);
      });
    };
    paint();
    if (!refresh().length) {
      try {
        window.speechSynthesis.addEventListener('voiceschanged', paint, { once: true });
      } catch (e) {
        try { window.speechSynthesis.onvoiceschanged = paint; } catch (e2) {}
      }
      setTimeout(paint, 700);
    }
  }

  function setPreset(n) {
    n = parseInt(n, 10);
    if (n < 1 || n > 8) return preset;
    preset = n;
    pitchMoved = false;
    try { localStorage.setItem(LS_PRESET, String(preset)); } catch (e) {}
    pitch = presetDef().pitch;
    try { localStorage.setItem(LS_PITCH, String(pitch)); } catch (e) {}
    return preset;
  }

  function setLang(l) {
    langHint = (l && String(l).toLowerCase().indexOf('hi') === 0) ? 'hi-IN' : 'en-IN';
    return langHint;
  }

  function detectLang(text) {
    return /[\u0900-\u097F]/.test(String(text || '')) ? 'hi-IN' : 'en-IN';
  }


  /* Hinglish is Hindi said in Roman letters. Orpheus is English-only, so a
     Hinglish line read by an English voice is the robot he is complaining about.
     The language of the reply decides the voice, reply by reply. */
  var HINDI_WORDS = /\b(hai|hain|ka|ki|ke|ko|se|mein|me|par|aur|nahi|haan|kya|kyun|tum|aap|main|hum|kar|karta|karti|karo|raha|rahi|rahe|hoga|hogi|tha|the|thi|bhi|abhi|kal|aaj|bahut|thoda|acha|accha|theek|bhai|yaar|matlab|chahiye|mila|milega|banaya|banao|bolo|bata|batao|samajh|dekho|dekh|karo)\b/gi;
  function isHinglish(t) {
    var s2 = String(t || '');
    if (/[\u0900-\u097F]/.test(s2)) return true;
    var hits = (s2.match(HINDI_WORDS) || []).length;
    var words = s2.split(/\s+/).filter(Boolean).length || 1;
    return hits >= 2 && hits / words > 0.08;
  }
  function hindiVoice() {
    var vs = refresh() || [];
    var best2 = null;
    for (var i = 0; i < vs.length; i++) {
      var l = String(lang(vs[i]) || '').toLowerCase();
      var n = String(vs[i].name || '');
      if (l.indexOf('hi') === 0) {
        var rank = /hindi|हिन्दी|हिंदी/i.test(n) ? 2 : 1;
        if (!best2 || rank > best2.rank) best2 = { v: vs[i], rank: rank, name: n, lang: l };
      }
    }
    return best2;
  }
  window.GuildVoicePick = function (text) {
    var hing = isHinglish(text);
    if (hing) {
      var hv = hindiVoice();
      return { hinglish: true, engine: hv ? 'phone-hindi' : 'phone-no-hindi', voice: hv ? hv.name : (best(null) ? best(null).name : 'none'), lang: hv ? hv.lang : '' };
    }
    var key = groqKey();
    return { hinglish: false, engine: (key && !ttsDown) ? 'groq-orpheus' : 'phone-english', voice: (key && !ttsDown) ? voiceFor(null) : (best(null) ? best(null).name : 'none') };
  };

  function sayOnce(flag, msg) {
    try {
      window.__said = window.__said || {};
      if (window.__said[flag]) return;
      window.__said[flag] = 1;
    } catch (e) { return; }
    try { if (window.GuildMsg) window.GuildMsg({ who: 'guild', label: 'Guild', text: msg, noVoice: true }); } catch (e) {}
  }

  function speak(text, onEnd, opts) {
    var agentId = (opts && opts.agent) || null;
    var body = (opts && opts.full) ? String(text == null ? '' : text) : shorten(text);
    if (!body) { if (typeof onEnd === 'function') onEnd(); return false; }
    var key = groqKey();
    var hinglish = isHinglish(body);
    if (hinglish) {
      /* a Hindi line is read by a Hindi voice, or not at all by an English one */
      var hv = hindiVoice();
      if (!hv) {
        /* no Hindi voice on this phone: name the missing language, name the fix in
           one line, and do not read the Hindi line with an English voice. The text
           is already in the thread, so he reads it instead. */
        sayOnce('noHindiVoice', 'Is phone par Hindi ki awaaz nahi hai, isliye Hindi bol nahi paunga. Phone settings mein Hindi voice add karo: Settings > System > Languages > Text-to-speech > install Hindi. Tab tak jawab likha hua hai, padh lo.');
        if (typeof onEnd === 'function') onEnd();
        return false;
      } else {
        try { window.__voicePath = 'phone-hindi/' + hv.name; } catch (e) {}
        setLang('hi-IN');
      }
      return synthSpeak(text, onEnd, opts);
    }
    if (key && !ttsDown) {
      if (ttsBusy) { ttsChain.push({ text: body, agent: agentId, onEnd: onEnd }); return true; }
      speakGroq(body, agentId, onEnd);
      return true;
    }
    return synthSpeak(text, onEnd, opts);
  }

  /* ---- self-healing TTS config: probe once, cache the winner, never show him an error ---- */
  var TTS_CFG_KEY = 'guild.tts.cfg.v1';
  var TTS_CANDIDATES = [
    { model: 'canopylabs/orpheus-v1-english', voice: 'troy',   shape: 'openai', rf: true },
    { model: 'canopylabs/orpheus-v1-english', voice: 'hannah', shape: 'openai', rf: true },
    { model: 'canopylabs/orpheus-v1-english', voice: 'austin', shape: 'openai', rf: true },
    { model: 'canopylabs/orpheus-v1-english', voice: 'troy',   shape: 'openai', rf: false },
    { model: 'canopylabs/orpheus-v1-english', voice: 'troy',   shape: 'text',   rf: true },
    { model: 'playai-tts', voice: 'Fritz-PlayAI', shape: 'openai', rf: true }
  ];

  function loadTtsCfg() {
    try {
      var raw = localStorage.getItem(TTS_CFG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function saveTtsCfg(c) {
    try { localStorage.setItem(TTS_CFG_KEY, JSON.stringify(c)); } catch (e) {}
  }
  function ttsBody(c, text) {
    var b = {};
    b.model = c.model;
    b[c.shape === 'text' ? 'text' : 'input'] = text;
    b.voice = c.voice;
    if (c.rf) b.response_format = 'wav';
    return JSON.stringify(b);
  }
  function ttsTry(c, text) {
    return fetch('https://api.groq.com/openai/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + groqKey(), 'Content-Type': 'application/json' },
      body: ttsBody(c, text)
    }).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) {
          throw new Error(r.status + ' ' + String(t || '').replace(/\s+/g, ' ').slice(0, 120));
        });
      }
      return r.blob().then(function (b) {
        if (!b || b.size < 600) throw new Error('empty audio (' + (b ? b.size : 0) + ' B)');
        return b;
      });
    });
  }
  function probeTts(cb) {
    var cached = loadTtsCfg();
    if (cached && cached.ok) {
      ttsCfg = cached;
      warmUp();
      dbgLine('probe: cached ' + cached.model + '/' + cached.voice + '/' + cached.shape);
      if (cb) cb(null);
      return;
    }
    var key = groqKey();
    if (!key) { coolDown(); dbgLine('probe: no groq key'); if (cb) cb('no key'); return; }
    var i = 0, last = '';
    function step() {
      if (i >= TTS_CANDIDATES.length) {
        coolDown();
        dbgLine('probe: all groq candidates failed, last ' + last);
        if (cb) cb('all failed: ' + last);
        return;
      }
      var c = TTS_CANDIDATES[i++];
      ttsTry(c, 'Hi there.').then(function (blob) {
        var win = { model: c.model, voice: c.voice, shape: c.shape, rf: c.rf, ok: true, bytes: blob.size };
        ttsCfg = win;
        warmUp();
        saveTtsCfg(win);
        dbgLine('probe: ok ' + c.model + '/' + c.voice + '/' + c.shape + ' (' + blob.size + ' B)');
        if (cb) cb(null);
      }).catch(function (e) {
        last = String((e && e.message) || e).slice(0, 90);
        dbgLine('probe: fail ' + c.model + '/' + c.voice + ' -> ' + last);
        step();
      });
    }
    step();
  }

  function dbgLine(txt) {
    try {
      window.__ttsDbgLog = (window.__ttsDbgLog ? window.__ttsDbgLog + ' | ' : '') + txt;
      if (window.GuildDbg) window.GuildDbg(txt);
    } catch (e) {}
  }

  window.GuildSpeech = {
    speak: speak, prime: prime, speakOnce: speakOnce,
    stop: stop,
    hush: hush,
    list: list,
    choose: choose,
    sample: sample,
    nextVoice: nextVoice,
    renderList: renderList,
    shorten: shorten,
    setPitch: setPitch,
    setPreset: setPreset,
    presetFor: presetFor,
    setAgentVoice: setAgentVoice,
    pitchFor: pitchFor,
    speaking: function () { return speaking; },
    getPreset: function () { return preset; },
    presets: function () { return PRESETS.slice(); },
    probeTts: probeTts,
    setLang: setLang,
    detectLang: detectLang,
    hasVoiceFor: hasVoiceFor,
    getPitch: function () { return pitch; },
    getRate: function () { return RATE; },
    current: function (agentId) {
      var v = best(agentId);
      return v ? { id: vid(v), name: v.name, lang: v.lang, local: !!v.localService } : null;
    },
    chosen: function () { return chosen; }
  };
})();
