/* Guild — WhatsApp-style call screen. One agent, or several as tiles. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var agents = [];          /* ids in the call, first is the one answering */
  var live = false;
  var muted = false;
  var speaker = true;
  var recog = null;
  var micBlocked = false;
  var recording = false;   /* declared, not implied: it is read before the first turn */
  var LANGS = [
    { id: 'auto', label: 'Auto', code: 'en-IN', interim: false },
    { id: 'hinglish', label: 'Hinglish', code: 'en-IN', interim: true },
    { id: 'hindi', label: 'Hindi', code: 'hi-IN', interim: false }
  ];
  var langMode = 'auto';
  try { var lm = localStorage.getItem('guild.recog.lang.v1'); if (lm) langMode = lm; } catch (e) {}
  var emptyRuns = 0;

  function langDef() {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].id === langMode) return LANGS[i];
    return LANGS[0];
  }

  function paintLang() {
    var b = $('cvLang');
    if (b) b.textContent = langDef().label;
  }

  function applyLang() {
    if (!recog) return;
    var d = langDef();
    try { recog.lang = d.code; } catch (e) {}
    try { recog.interimResults = !!d.interim; } catch (e) {}
  }

  function cycleLang() {
    var i = 0;
    for (var k = 0; k < LANGS.length; k++) if (LANGS[k].id === langMode) i = k;
    langMode = LANGS[(i + 1) % LANGS.length].id;
    try { localStorage.setItem('guild.recog.lang.v1', langMode); } catch (e) {}
    emptyRuns = 0;
    applyLang();
    paintLang();
    if (window.GuildToast) window.GuildToast('Mic language: ' + langDef().label);
  }
  var started = 0;
  var timer = null;

  var NAMES = { anvil: 'Anvil', compass: 'Compass', quill: 'Quill', lens: 'Lens', reel: 'Reel', echo: 'Echo', reed: 'Reed', assay: 'Assay', tally: 'Tally', finder: 'Finder' };
  var ROLES = { anvil: 'planner', compass: 'researcher', quill: 'writer', lens: 'image', reel: 'video', echo: 'voice', reed: 'mic', assay: 'checker', tally: 'analytics', finder: 'media' };

  function fmt(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  var stateText = '';
  function setLine(text) {
    stateText = text || '';
    var el = $('callLine');
    if (el) el.textContent = stateText;
  }
  function setClock(txt) {
    var el = $('callLine');
    if (!el) return;
    el.textContent = stateText ? txt + ' · ' + stateText : txt;
  }

  function paint() {
    var stage = $('callStage');
    if (!stage) return;
    stage.innerHTML = '';
    stage.className = agents.length > 1 ? 'cstage group' : 'cstage';
    agents.forEach(function (id, i) {
      var tile = document.createElement('div');
      tile.className = 'ctile' + (i === 0 ? ' lead' : '');
      tile.setAttribute('data-agent', id);
      var img = document.createElement('img');
      img.className = 'cav';
      img.src = id + '-hi.webp?v=2';
      img.alt = NAMES[id] || id;
      var nm = document.createElement('span');
      nm.className = 'cname';
      nm.textContent = NAMES[id] || id;
      var ico = document.createElement('span');
      ico.className = 'tileico';
      ico.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13"><path d="M4 9.5h3l4-3.5v12l-4-3.5H4zM16 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      tile.appendChild(ico);
      tile.appendChild(img);
      if (agents.length > 1) tile.appendChild(nm);
      stage.appendChild(tile);
      if (window.GuildReact) setTimeout(function () { window.GuildReact(id, live ? 'listening' : 'idle'); }, 60);
    });
    if (window.GuildPaintHands) setTimeout(function () { window.GuildPaintHands(); }, 30);
    var title = document.getElementById('callNameText');
    if (title) title.textContent = agents.length > 1 ? agents.length + ' agents' : (NAMES[agents[0]] || 'Agent');
  }

  function speak(text, agentId) {
    if (!speaker || !text) return;
    var who = agentId || agents[0] || 'anvil';
    if (window.GuildSpeech) {
      /* full: the whole answer is spoken, not just its first sentence */
      window.GuildSpeech.speak(String(text).slice(0, 1200), null, { agent: who, queue: true, full: true });
    }
  }

  function sayText(text, agentId) {
    var el = document.getElementById('callSay');
    if (!el) return;
    var who = NAMES[agentId || agents[0]] || 'Agent';
    el.textContent = who + ': ' + String(text || '').slice(0, 400);
    el.classList.add('on');
  }
  window.GuildCallSay = sayText;

  function lastAnswer(before) {
    var msgs = document.querySelectorAll('#talk .msg');
    for (var i = msgs.length - 1; i >= 0; i--) {
      var b = msgs[i].querySelector('.bub');
      if (b && !b.classList.contains('err') && msgs[i].className.indexOf(' me') < 0 && b.textContent) {
        if (msgs[i].dataset.spoken === '1') return '';
        msgs[i].dataset.spoken = '1';
        return b.textContent;
      }
    }
    return '';
  }

  var sampleAudio = null;
  function playSample(n) {
    try {
      if (sampleAudio) { sampleAudio.pause(); sampleAudio = null; }
      if (window.GuildSpeech) window.GuildSpeech.stop();
      sampleAudio = document.createElement('audio');
      sampleAudio.controls = false;
      sampleAudio.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
      document.body.appendChild(sampleAudio);
      sampleAudio.src = 'voice/' + n + '.ogg';
      sampleAudio.volume = 1;
      var pr = sampleAudio.play();
      if (pr && pr.catch) pr.catch(function () { if (window.GuildSpeech) window.GuildSpeech.sample(null); });
    } catch (e) {
      if (window.GuildSpeech) window.GuildSpeech.sample(null);
    }
  }

  function buildPresets() {
    var box = $('cvPresets');
    if (!box || box.childNodes.length) return;
    for (var i = 1; i <= 8; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cvchip';
      b.setAttribute('data-preset', String(i));
      b.setAttribute('aria-label', 'Voice ' + i);
      b.textContent = String(i);
      box.appendChild(b);
    }
  }

  function paintVoice() {
    buildPresets();
    var box = $('cvPresets');
    var who = agents[0] || 'anvil';
    var cur = window.GuildSpeech ? window.GuildSpeech.presetFor(who) : 6;
    if (box) {
      for (var i = 0; i < box.childNodes.length; i++) {
        var chip = box.childNodes[i];
        if (chip.classList) chip.classList.toggle('on', chip.getAttribute('data-preset') === String(cur));
      }
    }
    var sl = $('cvPitch');
    var out = $('cvPitchVal');
    var pv = window.GuildSpeech ? window.GuildSpeech.getPitch() : 1.0;
    if (sl) sl.value = String(pv);
    if (out) out.textContent = Number(pv).toFixed(2).replace(/0$/, '');
  }

  function reactAll(st) {
    agents.forEach(function (id) { if (window.GuildReact) window.GuildReact(id, st); });
  }

  var AGENT_IDS = ['anvil', 'compass', 'quill', 'lens', 'reel', 'echo', 'reed', 'assay'];
  /* "Anvil, aaj kya kya kara?" — the named agent takes the turn and owns the thread */
  /* who is being asked: his words, in whatever form he says them — "Reels",
     "reel ko bolo", "video wala", not only the exact desk name */
  var ROLE_WORDS = {
    reel: /\b(video|videos|reel|reels|edit|editing|shoot|cut)\b/i,
    quill: /\b(script|scripts|likho|likhna|writing|copy|caption text)\b/i,
    lens: /\b(image|images|photo|picture|tasveer|thumbnail|design)\b/i,
    echo: /\b(voice|voiceover|awaaz|audio|tts|speak)\b/i,
    compass: /\b(research|khoj|facts|source|information|dhoondo)\b/i,
    assay: /\b(check|verify|review|galti|mistake)\b/i,
    tally: /\b(numbers|analytics|stats|count|kitne|report)\b/i,
    finder: /\b(search|find|dhoondh|media|stock)\b/i
  };
  function namedAgent(text) {
    var t = ' ' + String(text || '').toLowerCase() + ' ';
    for (var i = 0; i < AGENT_IDS.length; i++) {
      var id = AGENT_IDS[i];
      if (new RegExp('\\b' + id + 's?\\b').test(t)) return id;
    }
    /* no name said: the words of the job decide, not whoever happens to be first */
    var best = '', hits = 0;
    Object.keys(ROLE_WORDS).forEach(function (id2) {
      var m = String(text || '').match(ROLE_WORDS[id2]);
      if (m && (agents.indexOf(id2) >= 0 || agents.length <= 1)) { best = id2; hits++; }
    });
    return hits === 1 ? best : '';
  }

  /* one voice at a time: an agent that is not answering does not cut in. If it
     has something to add it asks for the floor first, and only a yes lets it
     speak. Tapping Speaker while someone is talking stops them. */
  var currentSpeaker = null;
  var floorAsk = null;

  function floorChip(askerId, text) {
    var bar = document.getElementById('callSay');
    if (!bar) return;
    floorAsk = { agent: askerId, text: text };
    var who = NAMES[askerId] || 'Agent';
    bar.textContent = who + ': ' + String(text).slice(0, 200) + '  — ' + who + ' poochh raha hai: main beech mein bol sakta hoon?';
    bar.classList.add('on');
    var pick = document.getElementById('callPick');
    if (pick) {
      pick.innerHTML = '';
      pick.hidden = false;
      [['Haan', 1], ['Nahi', 0]].forEach(function (pair) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cvchip';
        b.textContent = pair[0];
        b.addEventListener('click', function () {
          var a = floorAsk; floorAsk = null;
          pick.hidden = true; pick.innerHTML = '';
          if (pair[1] && a) {
            currentSpeaker = a.agent;
            try { speak(a.text, a.agent); } catch (e) {}
            setLine(NAMES[a.agent] + ' bol raha hai');
          } else {
            setLine('Ready');
          }
        });
        pick.appendChild(b);
      });
    }
  }
  window.GuildFloorAsk = floorChip;

  /* the floor: called before any agent speaks */
  function takeFloor(agentId, text, force) {
    var id = agentId || agents[0];
    var addressed = agents[0] === id || window.__addressed === id;
    var talking = false;
    try { talking = !!(window.GuildSpeech && window.GuildSpeech.speaking && window.GuildSpeech.speaking()); } catch (e) {}
    if (!addressed && agents.length > 1 && !force) {
      /* not the one he is talking to: raise a hand and stay silent */
      handUp[id] = String(text || '');
      paintHands();
      setLine((NAMES[id] || 'Agent') + ' haath utha raha hai');
      return false;
    }
    if (talking && currentSpeaker && currentSpeaker !== id && window.GuildSpeech && window.GuildSpeech.stop) {
      try { window.GuildSpeech.stop(); } catch (e) {}
    }
    currentSpeaker = id;
    return true;
  }
  window.GuildTakeFloor = takeFloor;

  /* raise-hand: the agent he is talking to answers straight away; any other
     agent that wants in shows a hand and stays silent until he taps that hand */
  var handUp = {};          /* agent id -> the words it is holding */
  function tileFor(id) {
    var tiles = document.querySelectorAll('.ctile');
    for (var i = 0; i < tiles.length; i++) if (tiles[i].getAttribute('data-agent') === id) return tiles[i];
    return null;
  }
  function paintHands() {
    agents.forEach(function (id) {
      var tile = tileFor(id);
      if (!tile) return;
      var btn = tile.querySelector('.handup');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'handup';
        btn.setAttribute('data-agent', id);
        btn.setAttribute('aria-label', (NAMES[id] || id) + ' wants to speak');
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5V4.5a1.5 1.5 0 0 1 3 0V10m0-.5V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.6a5 5 0 0 1-3.6-1.5L4 16.2a1.6 1.6 0 0 1 2.3-2.2L7 15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        btn.addEventListener('click', function () {
          var who = btn.getAttribute('data-agent');
          var words = handUp[who];
          if (!words) return;
          delete handUp[who];
          paintHands();
          if (window.GuildSpeech && window.GuildSpeech.stop) { try { window.GuildSpeech.stop(); } catch (e) {} }
          currentSpeaker = who;
          setLine(NAMES[who] + ' bol raha hai');
          var el = document.getElementById('callSay');
          if (el) { el.textContent = (NAMES[who] || 'Agent') + ': ' + String(words).slice(0, 400); el.classList.add('on'); }
          try { speak(words, who); } catch (e) {}
        });
        tile.appendChild(btn);
      }
      btn.hidden = !handUp[id];
    });
  }
  window.GuildPaintHands = paintHands;

  function send(text) {
    var job = $('job');
    if (!text) return;
    var target = namedAgent(text);
    window.__addressed = target || (agents[0] || null);
    if (target) {
      if (window.GuildDesk) window.GuildDesk(target);
      if (window.GuildShow) window.GuildShow('call');
      if (agents.indexOf(target) < 0) { agents.push(target); paint(); }
      var ttl = document.getElementById('callNameText');
      if (ttl) ttl.textContent = NAMES[target] || target;
    }
    if (target && window.GuildSpeech && window.GuildSpeech.stop) {
      try { window.GuildSpeech.stop(); } catch (e) {}
    }
    reactAll('thinking');
    logLine('he', text);
    setLine('Soch raha hoon…');
    var sayEl = document.getElementById('callSay');
    if (sayEl) { sayEl.textContent = 'You: ' + String(text || '').slice(0, 200); sayEl.classList.add('on'); }
    /* his line goes into the thread as a record */
    try { if (window.GuildMsg) window.GuildMsg({ who: 'me', text: String(text) }); } catch (e) {}
    var sentAt = Date.now();
    window.__vt = window.__vt || {};
    window.__vt.sent = sentAt;
    var spoken = 0;
    function onDelta(sofar) {
      var el = document.getElementById('callSay');
      if (el) { el.textContent = (NAMES[target || agents[0]] || 'Agent') + ': ' + String(sofar).slice(0, 400); el.classList.add('on'); }
      if (!spoken) {
        var m = String(sofar).match(/^[\s\S]*?[.!?\u0964]/);
        if (m && m[0].trim().length > 12 && takeFloor(target || agents[0], String(sofar))) {
          spoken = 1;
          window.__vt.firstSentenceAt = Date.now();
          window.__vt.gapFirstSentence = (window.__vt.firstSentenceAt - sentAt) / 1000;
          try { speak(m[0].trim(), target || agents[0]); } catch (e) {}
        }
      }
    }
    function finish(ans) {
      ans = window.GuildCompleteSentences ? window.GuildCompleteSentences(ans) : ans;
      var el = document.getElementById('callSay');
      if (el) { el.textContent = (NAMES[target || agents[0]] || 'Agent') + ': ' + String(ans).slice(0, 400); el.classList.add('on'); }
      logLine('agent', ans);
      setLine('Ready');
      reactAll('done'); setTimeout(function () { reactAll('idle'); }, 2200);
      window.__vt.totalAt = Date.now();
      window.__vt.gapTotal = (Date.now() - sentAt) / 1000;
      if (!spoken) { if (takeFloor(target || agents[0], ans)) { try { speak(ans, target || agents[0]); } catch (e) {} } }
      else {
        /* the rest of the answer follows the sentence already speaking */
        var parts = String(ans).split(/(?<=[.!?\u0964])\s+/).filter(Boolean);
        var rest = parts.slice(1).join(' ');
        if (rest) setTimeout(function () { try { speak(rest, target || agents[0]); } catch (e) {} }, 150);
      }
      vtShow();
      try { if (window.GuildMsg) window.GuildMsg({ who: 'guild', label: NAMES[target || agents[0]] || 'Agent', text: ans, noVoice: true }); } catch (e) {}
    }
    /* work that belongs to another desk is named, not improvised: the same rule
       the thread follows, so a call cannot invent a role either */
    var off = window.GuildOutOfScope ? window.GuildOutOfScope(target || agents[0], text) : '';
    if (off) { finish(off); return; }
    if (window.GuildCallStream) {
      window.GuildCallStream(target || agents[0], text, onDelta).then(finish).catch(function (e) {
        finish('Jawab nahi aaya. Dobara bolo ya type karo.');
        if (window.GuildDbg) window.GuildDbg('call stream: ' + ((e && e.message) || e));
      });
    } else if (job) {
      job.value = text;
      job.dispatchEvent(new Event('input', { bubbles: true }));
      window.GuildVoiceTurn = true;
      var btn = $('send');
      if (btn) btn.click();
    }
  }

  var spkTimer = null;
  function spkLevel(v) {
    var p = $('callPanel');
    if (p) p.style.setProperty('--lvl', String(Math.max(0, Math.min(1, v))));
  }
  function spkPulse() {
    var t = 0;
    clearInterval(spkTimer);
    spkTimer = setInterval(function () {
      t += 0.18;
      spkLevel(0.35 + 0.45 * Math.abs(Math.sin(t)));
    }, 110);
  }
  function spkStop() {
    clearInterval(spkTimer);
    spkTimer = null;
    spkLevel(0);
  }

  window.GuildSpeaking = function (id) {
    if (id && window.__vt && window.__vt.sent && window.__vt.audio == null) {
      window.__vt.audio = (Date.now() - window.__vt.sent) / 1000;
      vtShow();
    }
    var tiles = document.querySelectorAll('.ctile');
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].classList.toggle('speaking', !!id && tiles[i].getAttribute('data-agent') === id);
    }
    var panel = $('callPanel');
    var dot = $('spkDot');
    var ico = $('spkIcon');
    var tag = $('listenTag');
    if (id) {
      if (dot) dot.hidden = false;
      setLine((NAMES[id] || 'Agent') + ' is speaking');
      if (ico) ico.hidden = true;
      if (tag) tag.hidden = true;
      spkPulse();
    } else {
      if (dot) dot.hidden = true;
      if (ico) ico.hidden = true;
      spkStop();
      if (live && !muted) setLine(recording ? 'Recording' : 'Tap Record to talk');
    }
  };

  function micNote(msg) {
    setLine(msg);
    if (window.GuildToast) window.GuildToast(msg);
  }

  function groqKey() {
    try { var k = JSON.parse(localStorage.getItem('guild.keys.v1') || '{}'); return k.groq || ''; } catch (e) { return ''; }
  }

  function meter(level) {
    var el = document.getElementById('micLevel');
    if (el) el.style.width = Math.max(2, Math.min(100, Math.round(level * 100))) + '%';
  }

  function listen() {
    if (muted) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      micNote('This browser cannot open the mic. Type the job below.');
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    var MR = window.MediaRecorder;
    if (!AC || !MR) { micNote('This browser cannot record. Type the job below.'); return; }
    if (mic.stream && mic.ctx && mic.stream.getAudioTracks().some(function (t) { return t.readyState === 'live'; })) {
      beginRec(AC, MR);
      return;
    }
    setLine('Mic opening');
    var asked = Date.now();
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(function (stream) {
      mic.stream = stream;
      mic.ctx = new AC();
      try { mic.ctx.resume(); } catch (e) {}
      var openMs = Date.now() - asked;
      if (openMs > 1500 && window.GuildDbg) window.GuildDbg('mic opened in ' + (openMs / 1000).toFixed(1) + 's');
      beginRec(AC, MR);
    }).catch(function (e) {
      var n = (e && e.name) || '';
      if (n === 'NotAllowedError' || n === 'SecurityError') micNote('Mic is blocked. Tap the lock by the address and allow microphone.');
      else if (n === 'NotFoundError') micNote('No microphone found on this phone.');
      else micNote('Mic did not open. Type the job below.');
    });
  }

  /* the recorder and the meter, on the stream the call already holds */
  function beginRec(AC, MR) {
    var src = mic.ctx.createMediaStreamSource(mic.stream);
    mic.gain = mic.ctx.createGain();
    mic.gain.gain.value = 1.0;
    mic.comp = mic.ctx.createDynamicsCompressor();
    /* limiter, not a loudness tool: nothing is allowed to clip */
    mic.comp.threshold.value = -6;
    mic.comp.knee.value = 0;
    mic.comp.ratio.value = 20;
    mic.comp.attack.value = 0.003;
    mic.comp.release.value = 0.25;
    mic.analyser = mic.ctx.createAnalyser();
    mic.analyser.fftSize = 1024;
    var dest = mic.ctx.createMediaStreamDestination();
    src.connect(mic.gain);
    mic.gain.connect(mic.comp);
    mic.comp.connect(dest);
    mic.comp.connect(mic.analyser);
    if (window.GuildDbg) {
      window.GuildDbg('graph: src>gain>limiter>dest+analyser, ctx ' + mic.ctx.state +
        ', dest tracks ' + dest.stream.getAudioTracks().length);
    }
    var mime = (MR.isTypeSupported && MR.isTypeSupported('audio/webm;codecs=opus')) ? 'audio/webm;codecs=opus' : '';
    var rec = new MR(dest.stream, mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : { audioBitsPerSecond: 128000 });
    mic.rec = rec;
    mic.chunks = [];
    rec.ondataavailable = function (e) { if (e.data && e.data.size) mic.chunks.push(e.data); };
    rec.onstop = function () {
      var blob = new Blob(mic.chunks, { type: rec.mimeType || 'audio/webm' });
      mic.chunks = [];
      transcribe(blob);
    };
    rec.start();
    mic.startedAt = Date.now();
    mic.lastLoud = Date.now();
    recording = true;
    var mb = $('callMute');
    if (mb) { mb.classList.add('rec'); var ml = mb.querySelector('.clabel'); if (ml) ml.textContent = 'Stop'; }
    setLine('Recording');
    watchLevel();
  }

  function watchLevel() {
    if (!mic.analyser) return;
    var buf = new Uint8Array(mic.analyser.fftSize);
    var loop = function () {
      if (!mic.analyser || !recording) { meter(0); return; }
      mic.analyser.getByteTimeDomainData(buf);
      var sum = 0;
      for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
      var rms = Math.sqrt(sum / buf.length);
      meter(rms * 3.2);
      if (recording) setLine('Recording ' + Math.max(1, Math.round((Date.now() - mic.startedAt) / 1000)) + 's');
      mic.raf = setTimeout(loop, 120);
    };
    loop();
  }

  function say(msg) {
    setLine(msg);
    if (window.GuildToast) window.GuildToast(msg);
  }

  /* decode the clip, force 16 kHz mono, hand Whisper a wav it definitely accepts */
  function toWav16k(blob, cb) {
    var AC = window.AudioContext || window.webkitAudioContext;
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AC || !OAC || !blob.arrayBuffer) { cb(null, 'no decode support'); return; }
    blob.arrayBuffer().then(function (buf) {
      var ctx = new AC();
      ctx.decodeAudioData(buf.slice(0), function (decoded) {
        var frames = Math.ceil(decoded.duration * 16000);
        var off = new OAC(1, frames, 16000);
        var src = off.createBufferSource();
        src.buffer = decoded;
        src.connect(off.destination);
        src.start(0);
        off.startRendering().then(function (rendered) {
          try { ctx.close(); } catch (e) {}
          var pcm = rendered.getChannelData(0);
          /* trim dead air at both ends: fewer edge hallucinations, shorter upload */
          var thr = 0.012, first = 0, last = pcm.length - 1;
          for (var a = 0; a < pcm.length; a++) { if (Math.abs(pcm[a]) > thr) { first = a; break; } }
          for (var b = pcm.length - 1; b > first; b--) { if (Math.abs(pcm[b]) > thr) { last = b; break; } }
          var pad = Math.floor(16000 * 0.06);
          first = Math.max(0, first - pad);
          last = Math.min(pcm.length - 1, last + pad);
          if (last - first > 1600) pcm = pcm.subarray(first, last + 1);
          /* proof of life: rms and peak of the actual recorded samples */
          var sum2 = 0, peak = 0;
          for (var q = 0; q < pcm.length; q++) {
            var v2 = pcm[q];
            sum2 += v2 * v2;
            var av = Math.abs(v2);
            if (av > peak) peak = av;
          }
          var rms = Math.sqrt(sum2 / Math.max(1, pcm.length));
          window.__vt = window.__vt || {};
          window.__vt.rms = rms;
          window.__vt.peak = peak;
          window.__vt.secs = pcm.length / 16000;
          vtShow();
          var out = new ArrayBuffer(44 + pcm.length * 2);
          var view = new DataView(out);
          var wstr = function (off2, str) { for (var i = 0; i < str.length; i++) view.setUint8(off2 + i, str.charCodeAt(i)); };
          wstr(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); wstr(8, 'WAVE');
          wstr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
          view.setUint16(22, 1, true); view.setUint32(24, 16000, true);
          view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
          wstr(36, 'data'); view.setUint32(40, pcm.length * 2, true);
          var o = 44;
          for (var i = 0; i < pcm.length; i++, o += 2) {
            var v = Math.max(-1, Math.min(1, pcm[i]));
            view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
          }
          cb(new Blob([view], { type: 'audio/wav' }), null);
        }).catch(function (e) { try { ctx.close(); } catch (e2) {} cb(null, 'render failed'); });
      }, function () { try { ctx.close(); } catch (e) {} cb(null, 'decode failed'); });
    }).catch(function () { cb(null, 'read failed'); });
  }

  function vt() { if (!window.__vt) window.__vt = {}; return window.__vt; }
  function vtShow() {
    var t = vt(), parts = [];
    if (t.rec != null) parts.push('rec ' + t.rec.toFixed(1) + 's');
    if (t.up != null) parts.push('up ' + t.up.toFixed(1) + 's');
    if (t.tr != null) parts.push('tr ' + t.tr.toFixed(1) + 's');
    if (t.tok != null) parts.push('tok ' + t.tok.toFixed(1) + 's');
    if (t.audio != null) parts.push('audio ' + t.audio.toFixed(1) + 's');
    if (t.rms != null) parts.push('rms ' + t.rms.toFixed(3) + ' peak ' + t.peak.toFixed(2) + ' len ' + (t.secs || 0).toFixed(1) + 's');
    if (t.blob) parts.push(t.blob);
    var line = (window.__voicePath ? 'voice: ' + window.__voicePath + ' · ' : '') + parts.join(' · ');
    if (window.GuildDbg) window.GuildDbg(line);
  }

  function transcribe(blob) {
    if (!live || muted) return;
    var mime = (blob && blob.type) || 'none';
    var size = blob ? blob.size : 0;
    if (!blob || size < 1500) { releaseMic(); say('That was too short, try again'); return; }
    var key = groqKey();
    if (!key) { say('No Groq key saved, so nothing can transcribe'); return; }
    setLine('Hearing you…');
    window.__vt = { rec: 0 };
    window.__vt.blob = Math.round(size / 1024) + 'KB ' + mime.replace('audio/', '');
    vtShow();
    var tUp = Date.now();
    toWav16k(blob, function (wav, why) {
      if (!wav) { releaseMic(); say('That did not record, try again'); return; }
      if (window.__vt && window.__vt.rms != null && window.__vt.rms < 0.01) {
        releaseMic();
        say('Mic went quiet, tap to retry');
        return;
      }
      var fd = new FormData();
      var slow = 0;
      try { slow = parseInt(localStorage.getItem('guild.stt.slow') || '0', 10) || 0; } catch (e) {}
      fd.append('file', wav, 'clip.wav');
      fd.append('model', slow >= 2 ? 'whisper-large-v3-turbo' : 'whisper-large-v3');
      fd.append('response_format', 'json');
      fd.append('prompt', 'Haan bhai, main abhi check karta hoon. Kal shaam ko milte hain, tab tak ye kaam ho jayega.');
      fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key },
        body: fd
      }).then(function (r) {
        return r.text().then(function (txt) {
          if (!r.ok) throw new Error(r.status + ' ' + String(txt).slice(0, 90));
          try { return JSON.parse(txt); } catch (e) { return { text: String(txt) }; }
        });
      }).then(function (j) {
        var t = (j && j.text ? j.text : '').trim();
        vt().tr = (Date.now() - tUp) / 1000;
        try {
          if (vt().tr > 4.5) localStorage.setItem('guild.stt.slow', String((parseInt(localStorage.getItem('guild.stt.slow') || '0', 10) || 0) + 1));
          else localStorage.setItem('guild.stt.slow', '0');
        } catch (e) {}
        if (t && t.replace(/[^\p{L}\p{N}]/gu, '').length >= 3) {
          if (window.GuildHeard) window.GuildHeard(t);
          setLine('You: ' + t.slice(0, 40));
          vtShow();
          send(t);
        }
        else {
          if (window.GuildDbg) window.GuildDbg('stt empty: ' + JSON.stringify(j).slice(0, 120));
          say('Could not hear that, try again');
        }
      }).catch(function (e) {
        if (window.GuildDbg) window.GuildDbg('stt ' + String(e.message || e).slice(0, 120));
        say('Could not hear that, try again');
      }).then(function () { releaseMic(); });
    });
  }

  function releaseMic() {
    /* the turn is over, the call is not: keep the stream and the context open so
       the next tap records straight away instead of asking the phone again */
    recording = false;
    if (mic.raf) { clearTimeout(mic.raf); mic.raf = null; }
    if (mic.rec && mic.rec.state === 'recording') { try { mic.rec.stop(); } catch (e) {} }
    mic.rec = null; mic.chunks = [];
    meter(0);
    if (!live) stopListening();
  }

  /* ---- speech to text without a key -------------------------------------
     Chrome can turn speech into words on the phone itself. That is the path
     that has to work when no key is saved; Groq stays for when one is. */
  function srSupported() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }
  function makeSR() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    try {
      var r = new SR();
      r.continuous = false;
      r.interimResults = true;
      r.maxAlternatives = 1;
      r.lang = langDef().code;
      return r;
    } catch (e) { return null; }
  }
  function focusType() {
    var el = document.getElementById('callType');
    if (el) { try { el.focus(); } catch (e) {} }
  }
  var srText = '';
  function srStart() {
    var r = makeSR();
    if (!r) { micNote('Is phone se mic se likhna nahi chalta. Neeche type karo.'); focusType(); return; }
    recog = r;
    srText = '';
    recording = true;
    setLine('Sun raha hoon…');
    var mb = $('callMute');
    if (mb) { mb.classList.add('rec'); var ml = mb.querySelector('.clabel'); if (ml) ml.textContent = 'Stop'; }
    r.onresult = function (e) {
      var out = '';
      for (var i = e.resultIndex; i < e.results.length; i++) out += e.results[i][0].transcript;
      if (out) srText = (srText + ' ' + out).replace(/\s+/g, ' ').trim();
      if (srText) setLine('You: ' + srText.slice(0, 40));
    };
    r.onerror = function (e) {
      recording = false; recog = null;
      var n = (e && e.error) || '';
      if (n === 'no-speech') say('Sunai nahi diya. Dobara bolo ya type karo.');
      else if (n === 'not-allowed' || n === 'service-not-allowed' || n === 'audio-capture') {
        micBlocked = true;
        micNote('Mic band hai. Neeche type karke bhejo.');
      } else say('Mic se samajh nahi aaya. Neeche type karke bhejo.');
      var mb2 = $('callMute');
      if (mb2) { mb2.classList.remove('rec'); var ml2 = mb2.querySelector('.clabel'); if (ml2) ml2.textContent = 'Record'; }
      focusType();
    };
    r.onend = function () {
      recording = false;
      var t = String(srText || '').trim();
      recog = null;
      var mb3 = $('callMute');
      if (mb3) { mb3.classList.remove('rec'); var ml3 = mb3.querySelector('.clabel'); if (ml3) ml3.textContent = 'Record'; }
      if (t && t.replace(/[^\p{L}\p{N}]/gu, '').length >= 2) {
        if (window.GuildHeard) window.GuildHeard(t);
        setLine('You: ' + t.slice(0, 40));
        send(t);
      } else if (!micBlocked) {
        say('Kuch sunai nahi diya. Dobara bolo ya type karo.');
        focusType();
      }
    };
    try { r.start(); }
    catch (e) {
      recording = false; recog = null;
      micNote('Mic shuru nahi hua. Neeche type karke bhejo.');
      focusType();
    }
  }

  function pttStart() {
    if (!live || recording) return;
    /* unlock speech on the tap, before anything slow happens */
    if (window.GuildSpeech && window.GuildSpeech.prime) { try { window.GuildSpeech.prime(); } catch (e) {} }
    if (window.GuildSpeech && window.GuildSpeech.speaking && window.GuildSpeech.speaking()) {
      window.GuildSpeech.stop();
      setTimeout(function () { if (live && !recording) listen(); }, 250);
      return;
    }
    if (window.GuildSpeech && window.GuildSpeech.speaking()) window.GuildSpeech.stop();
    if (!groqKey() && srSupported()) { srStart(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (srSupported()) { srStart(); return; }
      micNote('Is phone se mic nahi khulta. Neeche type karo.');
      focusType();
      return;
    }
    listen();
  }

  function pttStop() {
    if (!recording) return;
    recording = false;
    if (recog) { try { recog.stop(); } catch (e) {} return; }
    if (window.GuildPttSent) window.GuildPttSent();
    var mb2 = $('callMute');
    if (mb2) { mb2.classList.remove('rec'); var ml2 = mb2.querySelector('.clabel'); if (ml2) ml2.textContent = 'Record'; }
    setLine('Sending…');
    if (mic.rec && mic.rec.state === 'recording') { try { mic.rec.stop(); } catch (e) {} }
    if (mic.raf) { clearTimeout(mic.raf); mic.raf = null; }
  }

  function stopListening() {
    live = false;
    clearTimeout(mic.raf);
    if (mic.rec && mic.rec.state !== 'inactive') { try { mic.rec.stop(); } catch (e) {} }
    if (mic.stream) { try { mic.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} }
    if (mic.ctx) { try { mic.ctx.close(); } catch (e) {} }
    mic.stream = null; mic.ctx = null; mic.analyser = null; mic.rec = null; mic.chunks = [];
    meter(0);
  }

  function tickLoop() {
    tick();
    /* re-align to the next whole second, so a throttled or late interval never
       drifts the clock behind the real elapsed time */
    var wait = 1000 - ((Date.now() - started) % 1000);
    timer = setTimeout(tickLoop, wait + 15);
  }

  function tick() {
    var sec = Math.floor((Date.now() - started) / 1000);
    setClock(fmt(sec));
  }

  /* ---- what was said in a call: kept so a new call starts clean and the old
     conversation is still there in the menu, as text ---- */
  var CALLS_KEY = 'guild.calls.v1';
  var log = [];
  function callsRead() {
    try { var v = JSON.parse(localStorage.getItem(CALLS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function callsWrite(list) { try { localStorage.setItem(CALLS_KEY, JSON.stringify(list.slice(0, 20))); } catch (e) {} }
  function logLine(who, text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return;
    log.push({ who: who, text: t.slice(0, 600), at: Date.now() });
  }
  function saveCall() {
    if (!log.length) { log = []; return; }
    var list = callsRead();
    list.unshift({
      agent: agents[0] || 'anvil',
      startedAt: started || Date.now(),
      endedAt: Date.now(),
      seconds: Math.max(1, Math.round((Date.now() - (started || Date.now())) / 1000)),
      lines: log.slice(-60)
    });
    callsWrite(list);
    log = [];
  }
  window.GuildCalls = callsRead;
  function fmtWhen(ts) {
    var d = new Date(ts), now = new Date();
    var same = d.toDateString() === now.toDateString();
    var hh = d.getHours(), mm = d.getMinutes();
    var ap = hh < 12 ? 'am' : 'pm';
    hh = hh % 12; if (!hh) hh = 12;
    var t = hh + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ap;
    return same ? 'Today ' + t : (d.getDate() + '/' + (d.getMonth() + 1) + ' ' + t);
  }
  window.GuildCallHistoryNode = function () {
    var wrap = document.createElement('div');
    wrap.className = 'callhist';
    var h = document.createElement('h3');
    h.textContent = 'Call history';
    wrap.appendChild(h);
    var list = callsRead();
    if (!list.length) {
      var p0 = document.createElement('p');
      p0.className = 'chempty';
      p0.textContent = 'Abhi koi call nahi hui.';
      wrap.appendChild(p0);
      return wrap;
    }
    list.forEach(function (c) {
      var row = document.createElement('details');
      row.className = 'chrow';
      var sum = document.createElement('summary');
      var who = NAMES[c.agent] || 'Agent';
      sum.textContent = who + ' · ' + fmtWhen(c.startedAt) + ' · ' + fmt(c.seconds || 0);
      row.appendChild(sum);
      (c.lines || []).forEach(function (l) {
        var p = document.createElement('p');
        p.className = 'chline ' + (l.who === 'he' ? 'me' : 'ag');
        p.textContent = (l.who === 'he' ? 'He' : (NAMES[c.agent] || 'Agent')) + ': ' + l.text;
        row.appendChild(p);
      });
      wrap.appendChild(row);
    });
    return wrap;
  };

  function barShow() {
    var bar = document.getElementById('callBar');
    if (!bar) return;
    var who = NAMES[agents[0]] || 'Agent';
    var w = document.getElementById('callBarWho'); if (w) w.textContent = who;
    var img = document.getElementById('callBarImg'); if (img) img.src = (agents[0] || 'anvil') + '-hi.webp?v=2';
    bar.hidden = false;
    barTick();
  }
  function barHide() { var bar = document.getElementById('callBar'); if (bar) bar.hidden = true; }
  var barTimer = null;
  function barTick() {
    clearInterval(barTimer);
    barTimer = setInterval(function () {
      var el = document.getElementById('callBarTime');
      if (!el) return;
      if (!window.GuildCallActive) { clearInterval(barTimer); return; }
      el.textContent = 'Call live · ' + fmt(Math.floor((Date.now() - started) / 1000)) + (recording ? ' · mic on' : '');
    }, 1000);
  }
  window.GuildCallBar = barShow;

  window.GuildCallStart = function (id) {
    window.GuildCallActive = true;
    var sayEl0 = document.getElementById('callSay');
    if (sayEl0) { sayEl0.textContent = ''; sayEl0.classList.remove('on'); }
    agents = [id || 'anvil'];
    live = true; muted = false; speaker = true; micBlocked = false;
    if (window.GuildDesk) window.GuildDesk(id || 'anvil');
    var view = $('view-call');
    ['chat', 'agents', 'approvals'].forEach(function (v) { var el = $('view-' + v); if (el) el.hidden = true; });
    if (view) view.hidden = false;
    document.body.setAttribute('data-view', 'call');
    paint();
    paintLang();
    started = Date.now();
    clearInterval(timer);
    clearTimeout(timer);
    tickLoop();
    var tst = document.getElementById('toast');
    if (tst) tst.classList.remove('show');
    setLine('Connecting…');
    if (window.GuildSpeech && window.GuildSpeech.probeTts) setTimeout(function () { window.GuildSpeech.probeTts(); }, 250);
    /* the line has to say what is true now: connected, not "connecting" forever */
    setTimeout(function () { if (live && !recording && stateText === 'Connecting…') setLine('Ready'); }, 1600);
    var muteBtn = $('callMute');
    if (muteBtn) muteBtn.classList.remove('on');
    setTimeout(function () {
      speak('Hi, this is ' + (NAMES[agents[0]] || 'your agent') + '. What do you need?', agents[0]);
    }, 1200);
  };

  window.GuildCallEnd = function () {
    try { saveCall(); } catch (e) {}
    window.GuildCallActive = false;
    stopListening();
    clearInterval(timer);
    clearTimeout(timer);
    if (window.GuildSpeech && window.GuildSpeech.hush) window.GuildSpeech.hush();
    else if (window.GuildSpeech) window.GuildSpeech.stop();
    else if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    if (mic.stream) { try { mic.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} }
    if (mic.ctx) { try { mic.ctx.close(); } catch (e) {} mic.ctx = null; }
    live = false;
    agents = [];
    var view = $('view-call');
    if (view) view.hidden = true;
    barHide();
    if (window.GuildShow) window.GuildShow('chat');
    else { var chat = $('view-chat'); if (chat) chat.hidden = false; }
  };

  (function dbgGestures() {
    var pressTimer = null, longPressed = false;
    document.addEventListener('pointerdown', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('#callLine') : null;
      if (!el) return;
      longPressed = false;
      pressTimer = setTimeout(function () {
        longPressed = true;
        document.body.classList.toggle('dbgshow');
        if (window.GuildToast) window.GuildToast(document.body.classList.contains('dbgshow') ? 'Debug on' : 'Debug off');
      }, 550);
    }, true);
    document.addEventListener('pointerup', function (e) {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      if (longPressed) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    document.addEventListener('pointercancel', function () { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } }, true);
  })();

  window.GuildCallAdd = function (id) {
    if (agents.indexOf(id) >= 0) return;
    agents.push(id);
    paint();
    setLine('Connected · ' + agents.length + ' on the call');
  };

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.id || f.id !== 'callTypeForm') return;
    e.preventDefault();
    var inp = document.getElementById('callType');
    var t = inp && inp.value ? inp.value.trim() : '';
    if (!t) return;
    if (window.GuildSpeech && window.GuildSpeech.prime) { try { window.GuildSpeech.prime(); } catch (e) {} }
    inp.value = '';
    if (window.GuildHeard) window.GuildHeard(t);
    send(t);
  }, true);

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#callEnd')) { window.GuildCallEnd(); return; }
    if (t.closest('#callMin')) {
      /* minimising keeps the call running, so it has to stay visible */
      if (window.GuildShow) window.GuildShow('chat');
      else { var c = $('view-chat'); if (c) c.hidden = false; var v = $('view-call'); if (v) v.hidden = true; }
      if (window.GuildCallActive) barShow();
      return;
    }
    if (t.closest('#callBarBack')) {
      if (window.GuildShow) window.GuildShow('call');
      var vc = $('view-call'); if (vc) vc.hidden = false;
      barHide();
      return;
    }
    if (t.closest('#callBarEnd')) { window.GuildCallEnd(); return; }
    if (t.closest('#callMute')) {
      if (recording) pttStop(); else pttStart();
      return;
    }
    if (t.closest('#callSpk')) {
      /* tapping Speaker while someone is talking stops them: a hard stop */
      var talking = false;
      try { talking = !!(window.GuildSpeech && window.GuildSpeech.speaking && window.GuildSpeech.speaking()); } catch (e) {}
      if (talking && window.GuildSpeech && window.GuildSpeech.stop) {
        window.GuildSpeech.stop();
        currentSpeaker = null;
        setLine('Ready');
        return;
      }
      speaker = !speaker;
      var s = $('callSpk');
      if (s) { s.classList.toggle('on', !speaker); var sl = s.querySelector('.clabel'); if (sl) sl.textContent = speaker ? 'Speaker' : 'Speaker off'; }
      if (!speaker) { if (window.GuildSpeech) window.GuildSpeech.stop(); else if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (err) {} } }
      return;
    }
    if (t.closest && t.closest('#cvLang')) { cycleLang(); return; }
    var chip = t.closest ? t.closest('.cvchip') : null;
    if (chip) {
      var n = chip.getAttribute('data-preset');
      var who = agents[0] || 'anvil';
      if (window.GuildSpeech) window.GuildSpeech.setAgentVoice(who, n);
      playSample(n);
        return;
    }
    if (t.closest('#callAdd')) {
      var list = $('callPick');
      if (!list) return;
      list.hidden = !list.hidden;
      if (!list.hidden) {
        list.innerHTML = '';
        Object.keys(NAMES).forEach(function (id) {
          if (agents.indexOf(id) >= 0) return;
          var b2 = document.createElement('button');
          b2.type = 'button';
          b2.className = 'cpick';
          var im = document.createElement('img'); im.src = id + '-512.webp?v=2'; im.alt = '';
          var sp = document.createElement('span'); sp.textContent = NAMES[id];
          b2.appendChild(im); b2.appendChild(sp);
          b2.addEventListener('click', function () { window.GuildCallAdd(id); list.hidden = true; });
          list.appendChild(b2);
        });
      }
      return;
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || t.id !== 'cvPitch') return;
    var v = window.GuildSpeech ? window.GuildSpeech.setPitch(t.value) : t.value;
    var out = $('cvPitchVal');
    if (out) out.textContent = Number(v).toFixed(2).replace(/0$/, '');
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.id !== 'cvPitch') return;
    if (window.GuildSpeech) window.GuildSpeech.sample(null);
  });
})();
