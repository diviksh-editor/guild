/* Guild — caption presets. Data only: adding a style here adds a card in the
   picker, nothing else to change.
   Each preset carries:
     cap   — what the renderer's caption block reads (colour, box, size, case)
     style — what the renderer's style block reads (entrance, accent, base)
     look  — how the card and the preview draw it in the browser
   Sources are noted per preset: "alfaaz" means it was measured from the app's
   own output, "guild" means it is ours. Do not add a preset without saying
   which. */
(function () {
  'use strict';
  window.GuildCaptionPresets = [
    {
      id: 'alfaaz-gold-block',
      name: 'Gold keyword',
      category: 'Shayari',
      source: 'alfaaz',
      note: 'One keyword gold and about twice the size, the rest cool white, stacked in two to four centred lines, soft glow, no box.',
      cap: { color: '#E7F3FE', size: 64, box: false, upper: false, outline: 0, position: 'center' },
      style: { entrance: 'fade', accent: '#FCD37C', base: '#E7F3FE', bold: true, words_at_once: 1 },
      look: { font: 'Georgia, "Times New Roman", serif', weight: 700, italic: true, glow: '0 0 12px rgba(252,211,124,.55)', shadow: '0 2px 8px rgba(0,0,0,.55)', lines: 3 }
    },
    {
      id: 'alfaaz-gold-line',
      name: 'White with a gold word',
      category: 'Romantic',
      source: 'alfaaz',
      note: 'Heavy sans in warm white on one line, a single word in gold, soft warm glow, no box. Words arrive one at a time.',
      cap: { color: '#FAF2E7', size: 62, box: false, upper: false, outline: 0, position: 'top' },
      style: { entrance: 'fade', accent: '#F9B944', base: '#FAF2E7', bold: true, words_at_once: 1 },
      look: { font: 'Inter, sans-serif', weight: 700, italic: false, glow: '0 0 14px rgba(249,185,68,.45)', shadow: '0 2px 6px rgba(0,0,0,.5)', lines: 1 }
    },
    {
      id: 'alfaaz-hand',
      name: 'Handwriting',
      category: 'Romantic',
      source: 'alfaaz',
      note: 'White handwriting over the footage, no box, no glow, one line at a time.',
      cap: { color: '#FFFFFF', size: 66, box: false, upper: false, outline: 0, position: 'bottom' },
      style: { entrance: 'fade', accent: '#FFFFFF', base: '#FFFFFF', bold: false, words_at_once: 1 },
      look: { font: '"Segoe Script", "Bradley Hand", cursive', weight: 400, italic: false, glow: 'none', shadow: '0 2px 6px rgba(0,0,0,.5)', lines: 2 }
    },
    {
      id: 'alfaaz-count',
      name: 'Number counter',
      category: 'Shayari',
      source: 'alfaaz',
      note: 'A large number with a short label under it, one at a time.',
      cap: { color: '#FFFFFF', size: 96, box: false, upper: false, outline: 0, position: 'center' },
      style: { entrance: 'pop', accent: '#FFD400', base: '#FFFFFF', bold: true, words_at_once: 1 },
      look: { font: 'Inter, sans-serif', weight: 700, italic: false, glow: '0 0 10px rgba(255,255,255,.25)', shadow: '0 2px 8px rgba(0,0,0,.6)', lines: 1 }
    },
    {
      id: 'guild-box',
      name: 'Boxed white',
      category: 'Clean',
      source: 'guild',
      note: 'Our default: white text on a black box, word by word with a pop. This is what every cut uses today.',
      cap: { color: '#FFFFFF', size: 64, box: true, upper: false, outline: 0, position: 'bottom' },
      style: { entrance: 'pop', accent: '#FFD400', base: '#FFFFFF', bold: true, words_at_once: 1 },
      look: { font: 'Inter, sans-serif', weight: 700, italic: false, glow: 'none', shadow: 'none', lines: 2, box: true }
    },
    {
      id: 'guild-caps',
      name: 'Shouted capitals',
      category: 'Clean',
      source: 'guild',
      note: 'Our own: everything in capitals, white on a black box, the live word in yellow.',
      cap: { color: '#FFFFFF', size: 66, box: true, upper: true, outline: 0, position: 'center' },
      style: { entrance: 'pop', accent: '#FFD400', base: '#FFFFFF', bold: true, words_at_once: 1 },
      look: { font: 'Inter, sans-serif', weight: 700, italic: false, glow: 'none', shadow: 'none', lines: 2, box: true, upper: true }
    }
  ];
  window.GuildPresetById = function (id) {
    var list = window.GuildCaptionPresets || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || null;
  };
})();
