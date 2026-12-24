/* Guild — layer effects. Data only: each one is drawn by render.js and by the
   preview, so a card in the picker is a promise that something happens.
   kind: text = caption layers, media = image and PNG layers.
   Only effects seen working in a rendered file are listed. Slide, typewriter,
   glow, shake and the three image moves are built in render.js but are not
   offered until each one has been rendered and looked at. */
(function () {
  'use strict';
  window.GuildEffects = [
    { id: 'none', name: 'None', kind: 'text', note: 'Words simply appear.' },
    { id: 'fade', name: 'Fade in', kind: 'text', note: 'The line fades up over 0.35s.' },
    { id: 'pop', name: 'Pop in', kind: 'text', note: 'The line lands at 1.35x and settles.' }
  ];
  window.GuildEffectById = function (id) {
    var list = window.GuildEffects || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  };
})();
