/* Guild - caption presets. Data only: this list comes from PACKAGES.md, the
   presets grouped by category. alfaaz = measured from Alfaaz's own footage;
   guild = ours, filling the set. Names and categories are copied as they are
   in that file: do not rename or merge them here. */
(function () {
  'use strict';
  window.GuildCaptionPresets = [
  {
    "id": "g-insider",
    "code": "G-INSIDER",
    "name": "Insider Bold",
    "category": "Reel (7)",
    "source": "guild",
    "note": "heavy grotesk, all caps, white with a tight dark stroke; the current word goes yellow.",
    "cap": {
      "color": "#FFFFFF",
      "size": 76,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.06,
      "shadow": false,
      "highlight": "#FFD400",
      "spacing": 0
    },
    "style": {
      "accent": "#FFD400",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 900,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-left",
    "code": "G-LEFT",
    "name": "Left Kicker",
    "category": "Reel (7)",
    "source": "guild",
    "note": "same weight as Insider but set flush left, lower left corner; the lit word is lime.",
    "cap": {
      "color": "#FFFFFF",
      "size": 72,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "left",
      "stroke": 0.06,
      "shadow": false,
      "highlight": "#C6F24E",
      "spacing": 0
    },
    "style": {
      "accent": "#C6F24E",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 800,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-soft",
    "code": "G-SOFT",
    "name": "Soft Shadow",
    "category": "Reel (7)",
    "source": "guild",
    "note": "sentence case, no stroke, soft shadow only; the lit word is sky blue.",
    "cap": {
      "color": "#FFFFFF",
      "size": 74,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0,
      "shadow": true,
      "highlight": "#4DA3FF",
      "spacing": 0
    },
    "style": {
      "accent": "#4DA3FF",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 800,
      "italic": false,
      "glow": "none",
      "shadow": "soft"
    }
  },
  {
    "id": "g-red",
    "code": "G-RED",
    "name": "Red Punch",
    "category": "Reel (7)",
    "source": "guild",
    "note": "the loudest one: heaviest weight, tight stroke, the lit word in red.",
    "cap": {
      "color": "#FFFFFF",
      "size": 78,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.07,
      "shadow": false,
      "highlight": "#FF3B30",
      "spacing": 0
    },
    "style": {
      "accent": "#FF3B30",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 900,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-cream",
    "code": "G-CREAM",
    "name": "Warm Cream",
    "category": "Reel (7)",
    "source": "guild",
    "note": "warm off-white for cafe and food footage; the lit word is amber.",
    "cap": {
      "color": "#FFF3E0",
      "size": 70,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0,
      "shadow": true,
      "highlight": "#FFB35C",
      "spacing": 0
    },
    "style": {
      "accent": "#FFB35C",
      "base": "#FFF3E0",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "soft"
    }
  },
  {
    "id": "g-mint",
    "code": "G-MINT",
    "name": "Mint Highlight",
    "category": "Reel (7)",
    "source": "guild",
    "note": "tight stroke, sentence case, the lit word in mint.",
    "cap": {
      "color": "#FFFFFF",
      "size": 72,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.05,
      "shadow": false,
      "highlight": "#7BE0C6",
      "spacing": 0
    },
    "style": {
      "accent": "#7BE0C6",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 800,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-heavy",
    "code": "G-HEAVY",
    "name": "Heavy White",
    "category": "Reel (7)",
    "source": "guild",
    "note": "the largest and heaviest, one colour, no highlight: for busy footage.",
    "cap": {
      "color": "#FFFFFF",
      "size": 80,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.08,
      "shadow": false,
      "highlight": "#FFFFFF",
      "spacing": 0
    },
    "style": {
      "accent": "#FFFFFF",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 900,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-serif",
    "code": "G-SERIF",
    "name": "Editorial Serif",
    "category": "Serif (3)",
    "source": "guild",
    "note": "bold serif, cream, soft shadow; the lit word in old gold.",
    "cap": {
      "color": "#F5EFE6",
      "size": 72,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0,
      "shadow": true,
      "highlight": "#D9B26A",
      "spacing": 0
    },
    "style": {
      "accent": "#D9B26A",
      "base": "#F5EFE6",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "soft"
    }
  },
  {
    "id": "g-serif-caps",
    "code": "G-SERIF-CAPS",
    "name": "Serif Caps",
    "category": "Serif (3)",
    "source": "guild",
    "note": "serif in capitals with a tight stroke; the lit word in pale tan.",
    "cap": {
      "color": "#FFFFFF",
      "size": 70,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.05,
      "shadow": false,
      "highlight": "#E8C7A0",
      "spacing": 0
    },
    "style": {
      "accent": "#E8C7A0",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-italic",
    "code": "G-ITALIC",
    "name": "Serif Italic",
    "category": "Serif (3)",
    "source": "guild",
    "note": "the softest: serif italic, near-white, the lit word in rose.",
    "cap": {
      "color": "#FFF6F8",
      "size": 70,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0,
      "shadow": true,
      "highlight": "#F2B8C6",
      "spacing": 0
    },
    "style": {
      "accent": "#F2B8C6",
      "base": "#FFF6F8",
      "bold": false,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Georgia, \"Times New Roman\", serif",
      "weight": 400,
      "italic": true,
      "glow": "none",
      "shadow": "soft"
    }
  },
  {
    "id": "g-mono",
    "code": "G-MONO",
    "name": "Mono Kicker",
    "category": "Type (2)",
    "source": "guild",
    "note": "monospace capitals with letter spacing, like a label; the lit word in mint.",
    "cap": {
      "color": "#FFFFFF",
      "size": 62,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.05,
      "shadow": false,
      "highlight": "#7BE0C6",
      "spacing": 4
    },
    "style": {
      "accent": "#7BE0C6",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "\"DejaVu Sans Mono\", ui-monospace, Menlo, monospace",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-wide",
    "code": "G-WIDE",
    "name": "Wide Track",
    "category": "Type (2)",
    "source": "guild",
    "note": "smaller, widely tracked capitals, soft shadow; the lit word in lime.",
    "cap": {
      "color": "#FFFFFF",
      "size": 58,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0,
      "shadow": true,
      "highlight": "#C6F24E",
      "spacing": 8
    },
    "style": {
      "accent": "#C6F24E",
      "base": "#FFFFFF",
      "bold": false,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 600,
      "italic": false,
      "glow": "none",
      "shadow": "soft"
    }
  },
  {
    "id": "g-black",
    "code": "G-BLACK",
    "name": "Black On Light",
    "category": "Contrast (2)",
    "source": "guild",
    "note": "dark text with a white stroke for bright footage; the lit word in red.",
    "cap": {
      "color": "#16130f",
      "size": 74,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0.07,
      "strokeColor": "rgba(255,255,255,.92)",
      "shadow": false,
      "highlight": "#E11D2E",
      "spacing": 0
    },
    "style": {
      "accent": "#E11D2E",
      "base": "#16130f",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 800,
      "italic": false,
      "glow": "none",
      "shadow": "none"
    }
  },
  {
    "id": "g-left-small",
    "code": "G-LEFT-SMALL",
    "name": "Small Caps Left",
    "category": "Contrast (2)",
    "source": "guild",
    "note": "small tracked capitals set flush left, like a caption credit; the lit word in yellow.",
    "cap": {
      "color": "#FFFFFF",
      "size": 56,
      "box": false,
      "upper": true,
      "outline": 0,
      "position": "bottom",
      "align": "left",
      "stroke": 0,
      "shadow": true,
      "highlight": "#FFD400",
      "spacing": 5
    },
    "style": {
      "accent": "#FFD400",
      "base": "#FFFFFF",
      "bold": true,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 700,
      "italic": false,
      "glow": "none",
      "shadow": "soft"
    }
  },
  {
    "id": "g-plain",
    "code": "G-PLAIN",
    "name": "Plain",
    "category": "Plain (1)",
    "source": "guild",
    "note": "the plain one, kept as an option and not the default: sentence case, one colour, soft shadow.",
    "cap": {
      "color": "#FFFFFF",
      "size": 68,
      "box": false,
      "upper": false,
      "outline": 0,
      "position": "bottom",
      "align": "center",
      "stroke": 0,
      "shadow": true,
      "highlight": "#FFFFFF",
      "spacing": 0
    },
    "style": {
      "accent": "#FFFFFF",
      "base": "#FFFFFF",
      "bold": false,
      "words_at_once": 1,
      "entrance": "none"
    },
    "look": {
      "font": "Inter, sans-serif",
      "weight": 600,
      "italic": false,
      "glow": "none",
      "shadow": "soft"
    }
  }
];
  /* the default style id the editor asks for resolves here, not to the first
     entry in the list: that is what quietly made the shayari preset the default */
  window.GuildPresetById = function (id) {
    var list = window.GuildCaptionPresets || [];
    var want = (id === 'guild-box' || !id) ? 'g-insider' : id;
    for (var i2 = 0; i2 < list.length; i2++) if (list[i2].id === want) return list[i2];
    for (var i3 = 0; i3 < list.length; i3++) if (list[i3].id === 'g-insider') return list[i3];
    return list[0] || null;
  };
})();
