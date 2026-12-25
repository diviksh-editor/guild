/* Guild — what the app knows across every chat, on the phone, in the browser.
   He told it something five minutes earlier and it forgot, and then it invented a
   reason for forgetting. A thread is now sent with every reply, but a thread is
   only one conversation: he wants every chat to know what the earlier chats
   decided. So this keeps a small digest beside the threads already stored here,
   updated as he talks, and every prompt carries it.
   Rules: no account, no server, nothing leaves the phone. The store is capped so
   a long history cannot slow a reply or fill the context; older lines fold into
   one summary line per thread instead of being deleted from the thread itself. */
(function () {
  'use strict';
  var KEY = 'guild.mem.v1';
  var TAIL = 40;          /* lines kept word for word per thread */
  var DIGEST_MAX = 1500;  /* characters handed to the model */
  var THREADS_IN_DIGEST = 4;

  function read() {
    try {
      var m = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (!m || typeof m !== 'object') m = {};
      m.facts = m.facts || {};
      m.threads = m.threads || {};
      return m;
    } catch (e) { return { facts: {}, threads: {} }; }
  }
  function write(m) {
    try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) {}
  }
  function one(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n || 220); }

  /* The standing facts come from his own words by rule, not from a model call:
     this has to work when every route is limited, which is most of the time. */
  function learnFacts(text) {
    var t = String(text || '');
    var f = {};
    var ch = /\b(youtube|youtube shorts|instagram|insta|reels?|tiktok|facebook)\b/i.exec(t);
    if (ch) f.channel = ch[1].toLowerCase().replace('insta', 'instagram');
    if (/\benglish\b/i.test(t) && !/\bhindi\b/i.test(t)) f.language = 'English';
    else if (/\bhinglish\b/i.test(t)) f.language = 'Hinglish';
    else if (/\bhindi\b/i.test(t)) f.language = 'Hindi';
    var secs = /\b(\d{1,3})\s*(second|seconds|sec|secs|s)\b/i.exec(t);
    var mins = /\b(\d{1,2})\s*(minute|minutes|min|mins)\b/i.exec(t);
    if (secs) f.length = parseInt(secs[1], 10) + 's';
    else if (mins) f.length = parseInt(mins[1], 10) + 'm';
    if (/\b(faceless|vlog|explainer|documentary|history|story|news)\b/i.test(t)) {
      var st = /\b(faceless|vlog|explainer|documentary|history|story|news)\b/i.exec(t);
      f.style = st[1].toLowerCase();
    }
    return f;
  }

  /* one exchange, recorded against the thread it happened in */
  function note(desk, who, text) {
    var body = one(text, 300);
    if (!body) return;
    var m = read();
    var d = String(desk || 'Anvil');
    var th = m.threads[d] || { tail: [], folded: '' };
    th.tail = (th.tail || []);
    th.tail.push((who === 'me' ? 'He: ' : d + ': ') + body);
    if (th.tail.length > TAIL) {
      /* fold, do not delete: the thread itself still holds every message */
      var drop = th.tail.length - TAIL;
      var gone = th.tail.splice(0, drop);
      th.folded = one((th.folded ? th.folded + ' ' : '') + gone.join(' '), 400);
    }
    m.threads[d] = th;
    if (who === 'me') {
      var f = learnFacts(text);
      Object.keys(f).forEach(function (k) { m.facts[k] = f[k]; });
    }
    /* keep the store small: the newest threads win */
    var names = Object.keys(m.threads);
    if (names.length > 8) {
      names.sort(function (a, b) { return (m.threads[b].tail || []).length - (m.threads[a].tail || []).length; });
      names.slice(8).forEach(function (n) { delete m.threads[n]; });
    }
    write(m);
  }

  /* the block every prompt carries: the facts first, then the newest lines of the
     newest threads, cut to a hard size so it can never crowd out the question */
  function digest(desk) {
    var m = read();
    var out = [];
    var fk = Object.keys(m.facts);
    if (fk.length) {
      out.push('What is already known about him, from his own words: '
        + fk.map(function (k) { return k + ' ' + m.facts[k]; }).join(', ') + '.');
    }
    var names = Object.keys(m.threads);
    names.sort(function (a, b) { return (m.threads[b].tail || []).length - (m.threads[a].tail || []).length; });
    var here = String(desk || 'Anvil');
    if (names.indexOf(here) >= 0) { names = [here].concat(names.filter(function (n) { return n !== here; })); }
    names.slice(0, THREADS_IN_DIGEST).forEach(function (n) {
      var th = m.threads[n] || {};
      var tail = (th.tail || []).slice(-6);
      if (!tail.length) return;
      out.push('Thread with ' + n + ' (newest last):' + (th.folded ? ' earlier: ' + th.folded : '') + '\n' + tail.join('\n'));
    });
    var s = out.join('\n');
    if (s.length > DIGEST_MAX) s = s.slice(s.length - DIGEST_MAX);
    return s ? ('What this app already knows, from earlier chats on this phone. Use it; do not ask again for anything it answers.\n' + s) : '';
  }

  /* He refers back in time - "I told you", "the day before yesterday", "pehle bola
     tha" - and the thing he means may have aged out of the 1,500 character digest.
     So when, and only when, a message looks like a reference back, the stored
     threads are searched on this phone, by keyword, with no model call, and a few
     matching lines are pulled into the turn. A normal message never pays for this. */
  var BACK = /\b(i (told|said|mentioned|asked|gave)|told you|as i said|like i said|we (discussed|talked|decided|agreed)|earlier|yesterday|day before yesterday|last (week|month|time|night)|before i|already (told|said)|pehle bola|pehle bataya|kal bola|kal bataya|parso|pichhle|yaad hai|maine bola tha|bataya tha|abhi bola)\b/i;
  var STOP = ('a an the and or but if then that this these those is are was were be been being do does did ' +
    'to of in on for with at by from as it its i me my we our you your he she they them what which who ' +
    'how why when where can could should would will shall just about like so not no yes please tell said ' +
    'say says told ask asked want wants need needs give gave make made ' +
    'day days before yesterday week weeks month months earlier already mentioned discussed talked decided ' +
    'agreed remember forget forgot same thing things again').split(' ');

  function looksBack(text) { return BACK.test(String(text || '')); }

  function keyWords(text) {
    var seen = {}, out = [];
    String(text || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F ]+/g, ' ').split(/\s+/).forEach(function (w) {
      if (w.length < 3 || STOP.indexOf(w) >= 0 || seen[w]) return;
      seen[w] = 1; out.push(w);
    });
    return out;
  }

  function storedThreads() {
    try { return JSON.parse(localStorage.getItem('guild.threads.v1') || '{}') || {}; } catch (e) { return {}; }
  }

  function recall(text, max) {
    if (!looksBack(text)) return '';
    var q = keyWords(text);
    if (!q.length) return '';
    var threads = storedThreads(), hits = [];
    Object.keys(threads).forEach(function (desk) {
      var list = threads[desk] || [];
      list.forEach(function (m) {
        if (!m || !m.text || m.image) return;
        if (m.who !== 'me' && m.who !== 'guild') return;
        /* the line he just typed is already in the thread: a search that finds
           itself pulls nothing from the past, so it is skipped, along with
           anything from the last two minutes */
        var age = Date.now() - (m.ts || 0);
        if (age < 120000) return;
        var body = one(m.text, 260), low = body.toLowerCase(), sc = 0, best = 0;
        /* and a line that is just this message again is not a memory */
        var q0 = String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().slice(0, 40);
        if (q0 && low.replace(/[^a-z0-9 ]+/g, ' ').trim().indexOf(q0) === 0) return;
        q.forEach(function (w) { if (low.indexOf(w) >= 0) { sc++; if (w.length > best) best = w.length; } });
        /* one long distinctive word ("channel") is a better sign than two short
           common ones, and "I told you what my channel is" carries only one */
        if (sc >= 2 || (sc >= 1 && best >= 5)) hits.push({ sc: sc * 10 + best, ts: m.ts || 0, line: (m.who === 'me' ? 'He said' : (m.label || desk) + ' said') + ': ' + body });
      });
    });
    /* When he names a time ("the day before yesterday", "last week"), the line he
       means is the one from around then, not the newest one that happens to share a
       word. Without a time word, the newest match wins. */
    var t = String(text || '').toLowerCase();
    var ago = 0;
    if (/day before yesterday|parso/.test(t)) ago = 2;
    else if (/yesterday|kal\b/.test(t)) ago = 1;
    else if (/last week|pichhle hafta|pichle hafte/.test(t)) ago = 7;
    else if (/last month|pichhle mahine/.test(t)) ago = 30;
    var target = ago ? (Date.now() - ago * 86400000) : 0;
    hits.sort(function (a, b) {
      if (b.sc !== a.sc) return b.sc - a.sc;
      if (target) return Math.abs(a.ts - target) - Math.abs(b.ts - target);
      return b.ts - a.ts;
    });
    var out = [], len = 0;
    hits.slice(0, max || 4).forEach(function (h) {
      if (len + h.line.length > 600) return;
      out.push(h.line); len += h.line.length;
    });
    return out.length
      ? ('He is referring back to something he said earlier. These are the lines from the stored threads that match what he means; use them and do not ask him to repeat it.\n' + out.join('\n'))
      : '';
  }

  window.GuildMemory = {
    note: note,
    digest: digest,
    looksBack: looksBack,
    recall: recall,
    facts: function () { return read().facts; },
    threads: function () { var m = read(); return Object.keys(m.threads); },
    size: function () { try { return (localStorage.getItem(KEY) || '').length; } catch (e) { return 0; } },
    clear: function () { try { localStorage.removeItem(KEY); } catch (e) {} }
  };
})();
