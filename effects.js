/* Guild — layer effects. Data only: each one is drawn by render.js, so a card in
   the picker is a promise that something happens in the exported file.
   kind: text = caption layers, media = image and PNG layers.
   Every effect listed here was rendered into a real file and its frames looked
   at. Shake is built in render.js (3px at 540 wide) but was too small to see in
   the export, so it is not offered. */
(function () {
  'use strict';
  window.GuildEffects = [
    { id: 'none', name: 'None', kind: 'text', note: 'Words simply appear.' },
    { id: 'fade', name: 'Fade in', kind: 'text', note: 'The line fades up over 0.35s.' },
    { id: 'pop', name: 'Pop in', kind: 'text', note: 'The line lands at 1.35x and settles.' },
    { id: 'slide', name: 'Slide up', kind: 'text', note: 'The line rises 26px into place.' },
    { id: 'type', name: 'Typewriter', kind: 'text', note: 'Words appear one at a time.' },
    { id: 'glow', name: 'Glow', kind: 'text', note: 'A yellow halo sits behind every word.' },
    { id: 'none', name: 'None', kind: 'media', note: 'The picture stays still.' },
    { id: 'm-zoom', name: 'Zoom in', kind: 'media', note: 'The picture pushes in 14% over the clip.' },
    { id: 'm-slide', name: 'Slide in', kind: 'media', note: 'The picture slides in from the right.' },
    { id: 'm-fade', name: 'Fade in', kind: 'media', note: 'The picture fades up over 0.4s.' }
  ];
  window.GuildEffectById = function (id) {
    var list = window.GuildEffects || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  };
})();
