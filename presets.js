/* Guild - caption presets. Data only: this list comes from PACKAGES.md, the
   presets grouped by category. alfaaz = measured from Alfaaz's own footage;
   guild = ours, filling the set. Names and categories are copied as they are
   in that file: do not rename or merge them here. */
(function () {
  'use strict';
  window.GuildCaptionPresets = [
  {
    "id": "v1",
    "code": "V1",
    "name": "Gold Script Lyric",
    "category": "Shayari (4)",
    "source": "alfaaz",
    "note": "one keyword in a bold italic display serif/script at ~2× the size, gold **#FCD37C**; the rest in a bold geometric sans, cool white **#E7F3FE**, sentence case.",
    "cap": {
      "color": "#E7F3FE",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#E7F3FE",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 700,
      "italic": true,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v12",
    "code": "V12",
    "name": "White Box, Red Outline",
    "category": "Shayari (4)",
    "source": "alfaaz",
    "note": "heavy sans, black **#111**, all caps, one line, tight, inside the box; the line above it is the same face in white with its first character in red (\"**1** APP.\").",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": true,
      "upper": true,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": true
    }
  },
  {
    "id": "o1",
    "code": "O1",
    "name": "Nastaliq Gold",
    "category": "Shayari (4)",
    "source": "guild",
    "note": "Nastaliq (Noto Nastaliq Urdu), 2 lines, right-aligned; keyword in gold **#F0C868**, rest warm white **#F5EFE6**.",
    "cap": {
      "color": "#F5EFE6",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#F0C868",
      "base": "#F5EFE6",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 400,
      "italic": false,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o2",
    "code": "O2",
    "name": "Midnight Ghazal",
    "category": "Shayari (4)",
    "source": "guild",
    "note": "thin serif caps, letterspaced +8%, white **#EDEDED**, keyword in the same face but gold **#D9B26A** and slightly larger.",
    "cap": {
      "color": "#EDEDED",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#D9B26A",
      "base": "#EDEDED",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v3",
    "code": "V3",
    "name": "Handwritten Whisper",
    "category": "Romantic (3)",
    "source": "alfaaz",
    "note": "white handwriting/marker script, 2 short lines, sentence case.",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o3",
    "code": "O3",
    "name": "Soft Serif Duet",
    "category": "Romantic (3)",
    "source": "guild",
    "note": "high-contrast serif italic, two lines: first line white 48px, second line blush **#F2B8C6** 64px, same face.",
    "cap": {
      "color": "#F2B8C6",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#F2B8C6",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 400,
      "italic": true,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o4",
    "code": "O4",
    "name": "Rose Gold Box",
    "category": "Romantic (3)",
    "source": "guild",
    "note": "heavy sans, white, one line; keyword sits in a rose-gold filled rounded box **#C08457** with white text.",
    "cap": {
      "color": "#C08457",
      "size": 64,
      "box": true,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#C08457",
      "base": "#C08457",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": true
    }
  },
  {
    "id": "o5",
    "code": "O5",
    "name": "Grey Whisper",
    "category": "Sad & Motivational (2)",
    "source": "guild",
    "note": "small caps, light weight, cool grey **#C9C9C9**, no keyword colour.",
    "cap": {
      "color": "#C9C9C9",
      "size": 64,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#C9C9C9",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o6",
    "code": "O6",
    "name": "Impact Stack",
    "category": "Sad & Motivational (2)",
    "source": "guild",
    "note": "condensed heavy sans, 3 stacked lines, black **#111** on light or white on dark; the middle line's keyword in a yellow filled box **#FFD400** with black text.",
    "cap": {
      "color": "#FFD400",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#FCD37C",
      "base": "#FFD400",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o7",
    "code": "O7",
    "name": "Diya Warm",
    "category": "Celebration (3)",
    "source": "guild",
    "note": "serif caps, warm cream **#FFF1D0**, keyword in amber **#FFB84D** with a strong outer glow.",
    "cap": {
      "color": "#FFF1D0",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FFB84D",
      "base": "#FFF1D0",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 400,
      "italic": false,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o8",
    "code": "O8",
    "name": "Shaadi Gold Serif",
    "category": "Celebration (3)",
    "source": "guild",
    "note": "serif caps, letterspaced +12%, gold **#D4AF37** on deep maroon; a thin gold rule above and below the block.",
    "cap": {
      "color": "#D4AF37",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#D4AF37",
      "base": "#D4AF37",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o9",
    "code": "O9",
    "name": "Confetti Pop",
    "category": "Celebration (3)",
    "source": "guild",
    "note": "rounded heavy sans, white, one line; keyword in pink **#FF5C8A**.",
    "cap": {
      "color": "#FF5C8A",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#FCD37C",
      "base": "#FF5C8A",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v2",
    "code": "V2",
    "name": "Gold Key Promo",
    "category": "Promo & Business (5)",
    "source": "alfaaz",
    "note": "heavy geometric grotesque, 2–5 words, one line; keyword gold **#F9B944**, body warm white **#FAF2E7**.",
    "cap": {
      "color": "#FAF2E7",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#F9B944",
      "base": "#FAF2E7",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v4",
    "code": "V4",
    "name": "Red Box Keyword (light)",
    "category": "Promo & Business (5)",
    "source": "alfaaz",
    "note": "heavy geometric sans, black **#111**, sentence case, one line; the keyword sits in a **red filled rounded box #E11D2E with white text**, inline in the sentence.",
    "cap": {
      "color": "#E11D2E",
      "size": 64,
      "box": true,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#E11D2E",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": true
    }
  },
  {
    "id": "v5",
    "code": "V5",
    "name": "Red Box On Footage",
    "category": "Promo & Business (5)",
    "source": "alfaaz",
    "note": "",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v11",
    "code": "V11",
    "name": "Yellow Caret",
    "category": "Promo & Business (5)",
    "source": "alfaaz",
    "note": "heavy sans, white, one line, with a **yellow vertical caret bar #FFD400** trailing the last character (a typing cursor).",
    "cap": {
      "color": "#FFD400",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#FCD37C",
      "base": "#FFD400",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o10",
    "code": "O10",
    "name": "Price Tag",
    "category": "Promo & Business (5)",
    "source": "guild",
    "note": "heavy sans, white; the price in a green filled box **#1DB954** with black text, the rest of the line plain.",
    "cap": {
      "color": "#1DB954",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#1DB954",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v6",
    "code": "V6",
    "name": "Dialogue Bubble",
    "category": "Dialogue & Story (2)",
    "source": "alfaaz",
    "note": "black heavy sans inside white rounded cards; small red letterspaced labels above each (\"CLIENT KI DEMAND\", \"CLIENT UNCLE\"); one keyword per bubble in red.",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o11",
    "code": "O11",
    "name": "Chat Green",
    "category": "Dialogue & Story (2)",
    "source": "guild",
    "note": "the platform-chat look: white text on WhatsApp green **#25D366** bubbles, right-aligned for \"me\", left for \"them\", timestamp in 9px at 60% opacity.",
    "cap": {
      "color": "#25D366",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#FCD37C",
      "base": "#25D366",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v10",
    "code": "V10",
    "name": "Two-Colour Stack",
    "category": "Bold & Kinetic (4)",
    "source": "alfaaz",
    "note": "two stacked lines of very heavy condensed sans: first line **red #E11D2E**, second line black **#111** (on light) or white (on dark). Sentence case in the DhDTfGdgguA version, all caps in the DhF4IhyxiXq version.",
    "cap": {
      "color": "#E11D2E",
      "size": 64,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#E11D2E",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v7",
    "code": "V7",
    "name": "Neon Lime Stroke",
    "category": "Bold & Kinetic (4)",
    "source": "alfaaz",
    "note": "keyword in heavy caps, lime **#C6F24E**, with a **violet outline #7B4DFF** and a faint outer glow; the rest of the block in white heavy sans, sentence case.",
    "cap": {
      "color": "#C6F24E",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#7B4DFF",
      "base": "#C6F24E",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v8",
    "code": "V8",
    "name": "Section Kicker",
    "category": "Bold & Kinetic (4)",
    "source": "alfaaz",
    "note": "a large red **outlined numeral** (\"01\") with the counter shape open, a small gold letterspaced caps kicker above (\"PEHLI KHAAS CHEEZ\"), and a white heavy caps headline beside it (\"AUDIO → VIDEO\").",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o12",
    "code": "O12",
    "name": "Word Punch",
    "category": "Bold & Kinetic (4)",
    "source": "guild",
    "note": "one word at a time, heavy sans, white; the stressed word in the accent colour.",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "v9",
    "code": "V9",
    "name": "Counter Gold",
    "category": "Data (2)",
    "source": "alfaaz",
    "note": "fixed white heavy caps line at the top (\"SIRF 2 DIN MEIN\"), a gold **#F9B944** bold number below it, then a white label under the number (\"DOWNLOADS!\").",
    "cap": {
      "color": "#F9B944",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#F9B944",
      "base": "#F9B944",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "0 0 12px rgba(255,210,120,.5)",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o13",
    "code": "O13",
    "name": "Number Pop",
    "category": "Data (2)",
    "source": "guild",
    "note": "one large number (120px) in white heavy sans with the unit at 40% size beside it; label in caps below.",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o14",
    "code": "O14",
    "name": "Chalk",
    "category": "Educational (1)",
    "source": "guild",
    "note": "chalk-style handwriting, off-white **#F3F0E7**, slight texture, 2–3 lines.",
    "cap": {
      "color": "#F3F0E7",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "pop",
      "accent": "#FCD37C",
      "base": "#F3F0E7",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "\"Segoe Script\", \"Bradley Hand\", cursive",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  },
  {
    "id": "o15",
    "code": "O15",
    "name": "Clean Caption",
    "category": "Minimal (1)",
    "source": "guild",
    "note": "medium-weight sans, white **#FFFFFF**, sentence case, max 2 lines, 42 characters per line.",
    "cap": {
      "color": "#FFFFFF",
      "size": 64,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "center"
    },
    "style": {
      "entrance": "fade",
      "accent": "#FCD37C",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 400,
      "italic": false,
      "glow": "none",
      "shadow": "0 2px 8px rgba(0,0,0,.55)",
      "lines": 2,
      "box": false
    }
  }
];
  window.GuildPresetById = function (id) {
    var list = window.GuildCaptionPresets || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || null;
  };
})();
