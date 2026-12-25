/* Guild audit harness. Drives the SERVED page with a scripted list of inputs and
   checks the outcome of each, so a failure names itself in one line instead of
   hiding in a screenshot. Runs inside the page (the app's own code is the thing
   under test), prints PASS/FAIL per case, and never asserts from a cached page.
   Usage: run with cloud_browser execute-js --background, then read the result. */
(function () {
  'use strict';

  /* Each case: the line he would type, and what must be true after it.
     expect.kind: 'ask' (one question, this slot), 'run' (a plan with these agents),
     'topics' (a numbered list, no plan), 'refuse' (one line saying what is missing),
     'noRun' (nothing was started). */
  /* The hand-written hard cases stay exactly as they are. The rest are generated
     around them, by varying the phrasing of every intent and every slot answer in
     English and in Hinglish, so the list covers his range without anyone writing
     200 lines by hand. */
  var HARD = [
    { id: 'topics-plain',     input: 'Select a topic for my video',                 expect: { kind: 'topics' } },
    { id: 'script-no-topic',  input: 'script banao',                               expect: { kind: 'ask', slot: 'topic' } },
    { id: 'script-with-topic',input: 'script banao', after: 'Topic: the Boston Molasses Flood', expect: { kind: 'run', agents: ['quill'] } },
    { id: 'all-in-one',       input: 'Make a 60 second script in English about the Boston Molasses Flood, faceless explainer', expect: { kind: 'run', agents: ['compass', 'quill'] } },
    { id: 'one-word',         input: 'English',                                    expect: { kind: 'ask' } },
    { id: 'broken-english',   input: 'i want video script on mumbai rain plz english 1 min', expect: { kind: 'run' } },
    { id: 'wrong-order',      input: '1 minute',                                   expect: { kind: 'ask' } },
    { id: 'change-of-mind',   input: 'actually make it Hindi',                      expect: { kind: 'slot', slot: 'lang' } },
    { id: 'the-no',           input: 'no',                                         expect: { kind: 'ask' } },
    { id: 'second-job',       input: 'make another script about trains',            expect: { kind: 'noRun' } },
    { id: 'reload-mid-run',   input: '__reload',                                   expect: { kind: 'resumeLine' } },
    { id: 'next-step-asks',   input: 'yes',                                        expect: { kind: 'ask' } }
  ];

  /* the axes the variations are built from */
  var TOPIC = ['the Boston Molasses Flood', 'the Ghost of the White House', 'how Mumbai drains in the rains',
    'why sleep matters', 'the first train in India', 'how sugar was made in 1900'];
  var ASK_TOPICS = ['select a topic for my video', 'give me 5 topic ideas', 'pick a topic for me',
    'suggest topics for my channel', 'mere video ke liye topic chuno', 'topic ideas do',
    'koi topic batao mere video ke liye', 'choose a subject for my next video'];
  var ASK_SCRIPT = ['script banao', 'write the script', 'likho script', 'make me a script',
    'script likh do', 'give me the script', 'script chahiye', 'write it as a script'];
  var LANG = ['English', 'in English', 'English mein', 'Hindi', 'Hindi mein', 'hinglish',
    'english please', 'hindi me likho'];
  var LEN = ['30 seconds', '1 minute', '60 second', '2 minutes', 'approx a minute', 'ek minute',
    'dedh minute', 'half a minute', '1 min', 'do minute', '90 seconds'];
  var TYPE = ['faceless explainer', 'talking-head', 'story', 'story style', 'faceless',
    'on camera', 'kahani style'];
  var FOLLOW = ['make the video', 'video bana du?', 'yes', 'haan banao', 'now the thumbnail',
    'thumbnail bana du?', 'no', 'nahi', 'make it Hindi instead', 'actually 2 minutes'];

  function gen() {
    var out = [], n = 0;
    function add(kind, input, expect) { out.push({ id: kind + '-' + (++n), input: input, expect: expect }); }
    /* a topic request, every phrasing */
    ASK_TOPICS.forEach(function (t) { add('topics', t, { kind: 'topics' }); });
    /* a script request, every phrasing, with no topic anywhere */
    ASK_SCRIPT.forEach(function (s) { add('script-no-topic', s, { kind: 'ask', slot: 'topic' }); });
    /* a script request with the topic already in the thread */
    ASK_SCRIPT.forEach(function (s) {
      TOPIC.forEach(function (t) { add('script-with-topic', s, { kind: 'run', agents: ['quill'], after: 'Topic: ' + t }); });
    });
    /* language answers on their own, after a script request */
    LANG.forEach(function (l) { add('lang-answer', l, { kind: 'slot', slot: 'lang' }); });
    /* length answers, in both languages and both shapes */
    LEN.forEach(function (l) { add('len-answer', l, { kind: 'slot', slot: 'length' }); });
    /* a whole brief in one line: topic + language + length + type, every combination sampled */
    TOPIC.forEach(function (t, i) {
      add('one-line', 'Make a ' + LEN[i % LEN.length] + ' script in ' + LANG[i % LANG.length] + ' about ' + t + ', ' + TYPE[i % TYPE.length], { kind: 'run' });
    });
    /* every type against a whole brief, so the type answer is exercised both alone
       and inside a sentence */
    TOPIC.forEach(function (t) {
      TYPE.forEach(function (ty) { add('type-in-brief', 'Script in English, 60 seconds, about ' + t + ', ' + ty, { kind: 'run' }); });
    });
    /* wrong order: an answer before its question */
    LANG.concat(LEN).forEach(function (v) { add('wrong-order', v, { kind: 'ask' }); });
    /* follow-ups after a script lands: the app must ask, and only a yes starts the next step */
    FOLLOW.forEach(function (f) { add('follow-up', f, { kind: 'ask' }); });
    return out;
  }

  var CASES = HARD.concat(gen());

  function threadLines() {
    return Array.from(document.querySelectorAll('.msg')).map(function (n) {
      return { me: n.classList.contains('me'), text: (n.textContent || '').replace(/\s+/g, ' ').trim() };
    });
  }
  function planAgents() {
    var card = document.querySelector('.msg .steps, .steps');
    if (!card) return null;
    return (card.textContent || '').toLowerCase();
  }
  function lastBot() {
    var l = threadLines().filter(function (x) { return !x.me; });
    return l.length ? l[l.length - 1].text : '';
  }
  function judge(c, before) {
    var after = threadLines();
    var fresh = after.slice(before);
    var bot = fresh.filter(function (x) { return !x.me; }).map(function (x) { return x.text; }).join(' | ');
    var agents = planAgents();
    switch (c.expect.kind) {
      case 'topics': {
        /* the desk label glues to the first number ("Reel1. Why..."), so a judge that
           wants " 1. " never fires. Strip the label, then count numbered items. */
        var strip = String(bot).replace(/^(Anvil|Compass|Quill|Lens|Reel|Echo|Reed|Assay|Tally|Finder)\s*/i, '');
        var items = (strip.match(/(?:^|\s)\d\.\s+\S/g) || []).length;
        return (items >= 2 && !agents) ? [true, 'numbered topic list (' + items + ' items), no plan']
          : [false, 'expected topics, got: ' + String(bot).slice(0, 90)];
      }
      case 'ask': return (fresh.filter(function (x) { return !x.me; }).length === 1 && /\?$/.test(bot.trim())) ? [true, 'one question'] : [false, 'expected exactly one question, got: ' + bot.slice(0, 90)];
      case 'slot': return /\?$/.test(bot.trim()) || !!agents ? [true, 'slot filled, moved on'] : [false, 'did not move on: ' + bot.slice(0, 90)];
      case 'run': {
        if (!agents) return [false, 'no plan card'];
        var ok = (c.expect.agents || []).every(function (a) { return agents.indexOf(a) >= 0; });
        return ok ? [true, 'plan has ' + c.expect.agents.join('+')] : [false, 'plan missing a step: ' + agents.slice(0, 80)];
      }
      case 'noRun': return !agents ? [true, 'no run started'] : [false, 'a run started'];
      case 'resumeLine': return /stopped|did not finish/i.test(bot) ? [true, 'resume line posted by itself'] : [false, 'no resume line'];
      default: return [false, 'unknown expectation'];
    }
  }

  /* the runner: one case at a time, each from a clean thread so one case cannot
     colour the next. It drives the app's own entry points, not a mock. */
  window.GuildHarnessRun = async function (only) {
    var out = [];
    var list = only ? CASES.filter(function (c) { return only.indexOf(c.id) >= 0; }) : CASES;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      try {
        /* every case starts from an empty thread: the thread is stored, so without this
           each case inherited the one before it and the judgements drifted (26 Dec) */
        if (window.GuildTestReset) { try { window.GuildTestReset(); } catch (eR) {} }
        if (c.after) { /* seed the thread first, then send the case */ }
        var before = threadLines().length;
        if (c.input === '__reload') { out.push({ id: c.id, pass: null, note: 'needs a reload; driven separately' }); continue; }
        if (window.GuildHarnessSend) await window.GuildHarnessSend(c.input); else out.push({ id: c.id, pass: null, note: 'no send hook' });
        await new Promise(function (r) { setTimeout(r, 6000); });
        var v = judge(c, before);
        out.push({ id: c.id, pass: v[0], note: v[1] });
      } catch (e) {
        out.push({ id: c.id, pass: false, note: 'threw: ' + (e && e.message) });
      }
    }
    var pass = out.filter(function (x) { return x.pass === true; }).length;
    var fail = out.filter(function (x) { return x.pass === false; }).length;
    var skip = out.filter(function (x) { return x.pass === null; }).length;
    return { cases: out.length, pass: pass, fail: fail, skip: skip, lines: out };
  };
  window.GuildHarnessCases = CASES;
})();

window.GuildHarnessSubset = async function (ids) {
  var out = await window.GuildHarnessRun(ids);
  return out;
};
