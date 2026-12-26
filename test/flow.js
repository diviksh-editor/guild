/* Guild — the decision layer, in code. No model decides what he wants.
   His rule (25 Dec): one explicit intent list matched from HIS messages only; a slot
   machine with topic, language and seconds required; a message fills the open slot and
   may fill several; a run starts only when every required slot is filled; the job is
   built from the slots, never parsed back out of thread text; one fixed question per
   missing slot, the same wording every time; and after a step finishes the app asks
   before doing the next thing.
   This file is pure logic on purpose: it can be tested in node without a browser. */
(function (root) {
  'use strict';

  /* Every question, the offer and the refusals speak the language of HIS last message:
     he wrote in English and got Hinglish back ("Hey can you edit video for me" ->
     Hinglish), which is the rule broken (main, 26 Dec 10:53am). app.js sets this before
     the flow runs, from the last message he sent. */
  var LANG = 'hi';
  function setLang(l) { LANG = (String(l || '').toLowerCase() === 'en') ? 'en' : 'hi'; }
  var Q = {
    topic: { hi: 'Video kis baare me hai?', en: 'What is the video about?' },
    lang: { hi: 'Bhasha kaunsi - Hindi ya English?', en: 'Which language - Hindi or English?' },
    secs: { hi: 'Kitne second ka - 30 second, 1 minute ya 2 minute?', en: 'How long - 30 seconds, 1 minute, or 2 minutes?' },
    /* main, 26 Dec 11:39am: length, language AND type before a video is made */
    type: { hi: 'Kis type ka - documentary, explainer, ya kuch aur?', en: 'What kind - a documentary, an explainer, or something else?' }
  };
  /* the offer is the editor, where photos + captions + voice become a real file;
     a raw video file is the one thing it cannot take (main, 26 Dec 5:01pm) */
  var NEXT_STEP = { hi: 'Photos aur captions se video banau?', en: 'Want the video from photos and captions?' };

  /* --- intent, from his words only -------------------------------------- */
  var ASK_TOPICS = /\b(topics?|ideas?|subjects?)\b/i;
  var ASK_SCRIPT = /\b(script|scripts|likho|likh do|write|copy|voiceover)\b/i;
  var ASK_EDIT = /\b(edit|trim|cut|timeline|split|caption)\b/i;
  var ASK_EXPORT = /\b(export|render|download|save the video)\b/i;
  /* batao and bata do are how he asks for topics in Hinglish. Without them
     koi topic batao mere video ke liye fell through and started a script run
     (driven 25 Dec on the test page). */
  var VERB = /\b(select|choose|pick|give|suggest|de|do|banao|chuno|list|need|want|make|write|likho|batao|bataao|bata do|bata de)\b/i;

  function detectIntent(text) {
    var t = String(text || '');
    if (!t.trim()) return 'unknown';
    /* a script request wins over a topics request when both words appear, because
       "script banao for these topics" is a script */
    if (ASK_SCRIPT.test(t) && !/^\s*(topics?|ideas?)\b/i.test(t)) return 'script';
    if (ASK_TOPICS.test(t) && VERB.test(t)) return 'topics';
    if (ASK_EDIT.test(t)) return 'edit';
    if (ASK_EXPORT.test(t)) return 'export';
    if (/\?\s*$/.test(t) || /^(what|why|how|when|where|who|which|can|could|should|is|are|do|does|kya|kaise|kyun|kaun)\b/i.test(t)) return 'question';
    return 'unknown';
  }

  /* --- slots ------------------------------------------------------------- */
  var NUM = { one: 1, two: 2, three: 3, ek: 1, do: 2, teen: 3, half: 0.5, aadha: 0.5, dedh: 1.5 };

  function secs(text) {
    var t = String(text || '').toLowerCase();
    var m = t.match(/(\d{1,3})\s*(s\b|sec|secs|second|seconds)/i);
    if (m) return parseInt(m[1], 10);
    m = t.match(/(\d{1,2})\s*(m\b|min|mins|minute|minutes)/i);
    if (m) return parseInt(m[1], 10) * 60;
    if (/\b(half a minute|aadha minute|30 ?s(econds?)?)\b/.test(t)) return 30;
    if (/\b(one and a half|dedh|1\.5)\s*(minute|min)\b/.test(t)) return 90;
    if (/\b(a minute|one minute|ek minute|1 minute|60 ?s(econds?)?)\b/.test(t)) return 60;
    if (/\b(two minutes|do minute|2 minutes)\b/.test(t)) return 120;
    return 0;
  }

  function lang(text) {
    var t = String(text || '').toLowerCase();
    if (/\bhinglish\b/.test(t)) return 'Hinglish';
    if (/\bhindi\b|\bहिंदी\b/.test(t)) return 'Hindi';
    if (/\benglish\b|\bangrezi\b/.test(t)) return 'English';
    return '';
  }

  function type(text) {
    var t = String(text || '').toLowerCase();
    if (/faceless/.test(t)) return 'faceless explainer';
    if (/talking|on camera|muh se/.test(t)) return 'talking-head';
    if (/story|kahani/.test(t)) return 'story';
    if (/documentary|documentry/.test(t)) return 'documentary';
    if (/explainer|explained/.test(t)) return 'explainer';
    if (/tutorial|how to/.test(t)) return 'tutorial';
    if (/vlog/.test(t)) return 'vlog';
    if (/advert|ad\b|promo|commercial/.test(t)) return 'promo';
    if (/skit|sketch/.test(t)) return 'skit';
    if (/podcast|interview/.test(t)) return 'podcast';
    if (/shorts?\b/.test(t)) return 'short';
    return '';
  }

  var FILLER = /^(on|in|about|for|of|ke|ka|ki|par|pe|se|to|the|a|an|and|approx|approximately|around|only|please|plz)$/i;
  var TIME_WORD = /^(s|sec|secs|second|seconds|m|min|mins|minute|minutes|half|dedh|ek|one|two|do|three|teen|aadha|1\.5)$/i;
  var BUTTON = /^\s*(no reference|choose a video|no reference video|yes|no|ok|okay)\s*$/i;
  var LANGWORD = /^(hindi|english|hinglish|roman)$/i;
  /* Words that belong to the REQUEST, not to its subject. Without this, "mujhe script
     chahiye" left "mujhe chahiye" as the topic and the app asked for the language
     instead of the subject (driven on the test page 25 Dec). */
  var ASKWORD = /^(mujhe|mera|mere|chahiye|chaahiye|banao|bana|banade|banado|karo|kar|kardo|do|de|dedo|need|want|like|can|could|you|me|my|i|kuch|koi|please|plz|ek|some|something)$/i;

  function topic(text) {
    var t = String(text || '').trim();
    /* a question is not a topic, and neither is a button label */
    if (!t || /\?\s*$/.test(t) || BUTTON.test(t)) return '';
    var s = t
      .replace(/\b(make|banao|bana\s*do|banade|create|likho|likh\s*do|write|give me|select|choose|pick|suggest|script|scripts|video|reel|shayari|monologue|voiceover|voice-over|topic|topics|ideas?|subjects?)\b/gi, ' ')
      .replace(/\d{1,3}\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes)\b/gi, ' ')
      .replace(/\b(hindi|english|hinglish|roman|faceless|explainer|talking-head|talking head|story|approx|approximately|around|half|dedh|ek|do|one|two)\b/gi, ' ')
      .replace(/[^\w\s\u0900-\u097F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    var words = s.split(' ').filter(Boolean);
    /* drop leading fillers only: "the Ghost of the White House" keeps its "of the" */
    while (words.length && FILLER.test(words[0])) words.shift();
    /* a message that is only a length or a language is not a topic */
    var real = words.filter(function (w) { return !FILLER.test(w) && !TIME_WORD.test(w) && !LANGWORD.test(w) && !ASKWORD.test(w) && w.length > 2; });
    /* One real word is a subject: "tea" is what a video can be about, and asking
       "What is the video about?" again after he answered "tea" is a loop (driven on
       the served page 26 Dec 1:48pm). Two was the old floor, chosen to keep "ok"
       and "yes" out; those are already dropped above as buttons and ask-words. */
    if (!real.length) return '';
    return words.join(' ');
  }

  /* fill every slot this message can fill. Never reads the app's own words: the
     caller passes HIS message only. */
  function fill(slots, text) {
    var out = Object.assign({}, slots || {});
    var t = String(text || '');
    /* a language or a length he says now wins over the earlier one: "actually 2
       minutes" and "make it Hindi" are changes of mind, not noise */
    var change = /\b(actually|instead|change|make it|kar do|badlo|no wait|rather)\b/i.test(t);
    var l = lang(t); if (l && (!out.lang || change)) out.lang = l;
    var s = secs(t); if (s && (!out.secs || change)) out.secs = s;
    if (!out.type) { var ty = type(t); if (ty) out.type = ty; }
    /* A new subject replaces the old one: a slot that is already filled must not
       swallow his new request and leave the app asking about the old video (driven
       25 Dec: a new topic was ignored and the app repeated "How long"). */
    var tp = topic(t);
    if (tp && tp !== out.topic) out.topic = tp;
    return out;
  }

  function missing(slots) {
    var s = slots || {};
    if (!s.topic) return 'topic';
    if (!s.lang) return 'lang';
    if (!s.secs) return 'secs';
    if (!s.type) return 'type';
    return '';
  }

  function question(slot) {
    var q = Q[slot];
    if (!q) return '';
    return (typeof q === 'string') ? q : (q[LANG] || q.hi);
  }

  /* the job is BUILT from the slots, never parsed back out of the thread */
  function jobText(slots) {
    var s = slots || {};
    return 'Video: ' + s.topic + '. Language: ' + s.lang + '. Length: ' + s.secs + ' seconds.'
      + (s.type ? ' Type: ' + s.type + '.' : '');
  }

  /* the next thing is offered, never started */
  function nextStepLine(what) {
    if (what === 'thumbnail') return LANG === 'en' ? 'Want the thumbnail now?' : 'Thumbnail bana doon ab?';
    return NEXT_STEP[LANG] || NEXT_STEP.hi;
  }
  function isYes(text) {
    return /^\s*(yes|yeah|yep|ok|okay|sure|haan|han|ha|banao|karo|do it|go ahead|chalo|theek hai)\b/i.test(String(text || ''));
  }
  function isNo(text) {
    return /^\s*(no|nope|nahi|nahin|not now|baad me|baad mein|skip|later)\b/i.test(String(text || ''));
  }

  /* The script must be in the language the slot says. English means English: a
     Devanagari character, or more than a few Hinglish function words, fails it. */
  var HINGLISH_MARK = /\b(hai|hain|nahi|nahin|kya|kaise|kyun|aap|tum|mera|meri|hum|kar|karo|karta|hota|hogi|hoga|bhi|aur|par|se|ko|ka|ki|ke|ek|yeh|woh|jo|tha|thi|the)\b/gi;
  function langMatches(text, lang) {
    var t = String(text || '');
    if (!t.trim()) return false;
    var want = String(lang || '').toLowerCase();
    var devanagari = /[\u0900-\u097F]/.test(t);
    var marks = (t.match(HINGLISH_MARK) || []).length;
    var words = t.split(/\s+/).filter(Boolean).length || 1;
    var hinglishShare = marks / words;
    if (want === 'english') return !devanagari && hinglishShare < 0.06;
    if (want === 'hindi') return devanagari || hinglishShare > 0.06;
    if (want === 'hinglish') return !devanagari || hinglishShare >= 0;
    return true;
  }
  /* A line that asks for WORK, as opposed to a value that answers the question the
     app just asked. Used only while a question is open: a job typed there is held and
     the question is re-asked, instead of being taken as the answer. Driven on the test
     page 25 Dec: "make the video now" was taken as the topic of a script. */
  var JOB_VERB = /\b(make|banao|bana do|banado|create|start|run|chalao|karo|kar do)\b/i;
  var JOB_NOUN = /\b(video|videos|script|thumbnail|thumb|reel|edit|voiceover|export)\b/i;
  var ANSWERISH = /\b(about|on|ke baare|regarding)\b/i;
  function isNewRequest(text) {
    var t = String(text || '');
    if (!t.trim()) return false;
    if (ANSWERISH.test(t)) return false;              /* "a video about trains" is an answer */
    if (!JOB_NOUN.test(t)) return false;
    if (!JOB_VERB.test(t) && !/\b(now|abhi)\b/i.test(t)) return false;
    return true;
  }

  function languageLine(lang) {
    var l = String(lang || 'English');
    return 'Write the whole script in ' + l + '. This is absolute: every sentence in ' + l
      + (l.toLowerCase() === 'english' ? ', with no Hindi or Hinglish words in it at all.' : '.');
  }

  var API = { detectIntent: detectIntent, langMatches: langMatches, languageLine: languageLine, fill: fill, missing: missing, question: question,
    jobText: jobText, secs: secs, lang: lang, topic: topic, nextStepLine: nextStepLine,
    isYes: isYes, isNo: isNo, isNewRequest: isNewRequest, QUESTIONS: Q, setLang: setLang };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.GuildFlow = API;
})(typeof window !== 'undefined' ? window : this);
