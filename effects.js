/* Guild — layer effects. Data only: each one is drawn by render.js and by the
   preview, so a card in the picker is a promise that something happens.
   kind: text = caption layers, media = image and PNG layers. */
(function () {
  'use strict';
  window.GuildEffects = [
    { id: 'none', name: 'None', kind: 'text', note: 'Words simply appear.' },
    { id: 'fade', name: 'Fade in', kind: 'text', note: 'The line fades up over 0.35s.' },
    { id: 'pop', name: 'Pop in', kind: 'text', note: 'The line lands at 1.35x and settles.' },
    { id: 'slide', name: 'Slide up', kind: 'text', note: 'The line rises 26px into place.' },
    { id: 'type', name: 'Typewriter', kind: 'text', note: 'Words appear one after another as they are spoken.' },
    { id: 'glow', name: 'Glow', kind: 'text', note: 'A soft glow behind the live word.' },
    { id: 'shake', name: 'Shake', kind: 'text', note: 'The live word trembles a few pixels.' },
    { id: 'm-zoom', name: 'Slow zoom', kind: 'media', note: 'The picture drifts in over its whole time.' },
    { id: 'm-slide', name: 'Slide in', kind: 'media', note: 'The picture slides in from the right.' },
    { id: 'm-fade', name: 'Fade in', kind: 'media', note: 'The picture fades up.' }
  ];
  window.GuildEffectById = function (id) {
    var list = window.GuildEffects || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  };
})();
