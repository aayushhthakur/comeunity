// ─────────────────────────────────────────────────────────────────────────────
// tokens.js — SINGLE SOURCE OF VISUAL TRUTH for StratEdge.
//
// Not to be confused with src/data/theme.js, which themes CONTENT (what the
// Groq prompts talk about). This file themes PIXELS.
//
// Rules of the road:
//   • A component must never invent a colour, radius, or font size. Reach for a
//     token. If no token fits, add one here — that is the design decision.
//   • Names describe ROLE, not appearance (`text.secondary`, not `slate400`),
//     so a restyle changes values here without touching a single call site.
//   • Every token is also emitted as a CSS custom property (see cssVars below +
//     the :root block in index.css), so stylesheets and inline styles agree.
// ─────────────────────────────────────────────────────────────────────────────

// ── Surfaces ────────────────────────────────────────────────────────────────
// A violet-cool near-black ramp. The app canvas sits DARKER than the cards so
// cards genuinely lift off it — the previous flat scheme had card and canvas
// within a few points of each other, which read as flat no matter the shadow.
const bg = {
  canvas:    '#07070B', // app background (deepest)
  sunken:    '#0B0B12', // wells, inset areas, code blocks
  surface:   '#101018', // default card
  raised:    '#16161F', // hovered card / popovers
  overlay:   '#1C1C27', // menus, tooltips, modals
  scrim:     'rgba(4, 4, 8, 0.72)', // modal backdrop
};

// ── Text ────────────────────────────────────────────────────────────────────
// Solid values, not alpha-on-alpha. Translucent text stacked over translucent
// cards was the main source of muddy, unpredictable contrast in the old build.
const text = {
  primary:   '#ECEEF4', // headings, key numbers
  secondary: '#A9B1C2', // body copy
  tertiary:  '#6E7789', // supporting meta, axis labels
  quaternary:'#4B5364', // disabled, faintest hints
  onAccent:  '#07070B', // text sitting on a filled accent
};

// ── Borders ─────────────────────────────────────────────────────────────────
const border = {
  subtle:  'rgba(255, 255, 255, 0.06)', // default card edge
  default: 'rgba(255, 255, 255, 0.10)', // inputs, buttons
  strong:  'rgba(255, 255, 255, 0.16)', // hover / emphasis
};

// ── Accents ─────────────────────────────────────────────────────────────────
// Each accent is a 3-stop ramp so gradients, glows and fills stop being
// one-off hand-mixed hexes.
const accent = {
  teal:    { light: '#62DAC2', base: '#1FC1A1', deep: '#18957C' }, // brand / primary
  amber:   { light: '#EDC35A', base: '#E5A22E', deep: '#B45309' }, // streaks, warnings
  violet:  { light: '#C1B1F1', base: '#997BE0', deep: '#6D28D9' }, // XP, brain graph
  emerald: { light: '#5CCCA3', base: '#2FB186', deep: '#047857' }, // success, health
  blue:    { light: '#7BADEA', base: '#5C8FE0', deep: '#1D4ED8' }, // info, routine
  rose:    { light: '#EB8484', base: '#DE5E5E', deep: '#B91C1C' }, // errors, loss
};

// Alpha compositing so components stop writing `${color}18`, which silently
// produced a different opacity for every call site.
/** Compose a token hex over transparency. Accepts #rgb or #rrggbb. */
export function alpha(hex, a) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, a))})`;
}

export const tokens = {
  bg,
  text,
  border,
  accent,

  // ── Type ──────────────────────────────────────────────────────────────────
  // Instrument Serif carries display + card titles (it is the personality),
  // DM Sans carries UI copy, JetBrains Mono carries anything numeric.
  font: {
    display: '"Instrument Serif", ui-serif, Georgia, serif',
    ui:      '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    mono:    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },

  // A real scale. The old build had 29 sizes including 9.5 / 11.5 / 13.5, which
  // land on half pixels and render soft. Everything now snaps to these.
  size: {
    xs:   11,  // eyebrows, tags, axis ticks
    sm:   12,  // meta, captions
    base: 13,  // dense UI copy (the app's workhorse)
    md:   14,  // body copy
    lg:   16,  // lead paragraphs, card titles (sans)
    xl:   20,  // card titles (serif)
    '2xl': 26, // section headings
    '3xl': 34, // page titles
    '4xl': 44, // hero numerals
  },

  weight: { regular: 400, medium: 500, semibold: 600, bold: 700 },

  // Tighter tracking as type grows; looser as it shrinks. This is most of what
  // separates "typeset" from "typed".
  tracking: {
    tight:  '-0.02em', // display sizes
    normal: '0',
    wide:   '0.04em',  // small caps meta
    wider:  '0.10em',  // eyebrow labels
  },

  leading: { tight: 1.15, snug: 1.35, normal: 1.55, relaxed: 1.7 },

  // ── Space ─────────────────────────────────────────────────────────────────
  // 4pt rhythm. Card padding is `lg`, grid gutters are `lg`, section breaks `2xl`.
  space: { xs: 4, sm: 8, md: 12, lg: 20, xl: 24, '2xl': 32, '3xl': 48 },

  // ── Radius ────────────────────────────────────────────────────────────────
  // Was 19 distinct values; now 5. Nested corners use one step down (a control
  // inside a `lg` card takes `md`) so the concentric curves stay parallel.
  radius: { sm: 6, md: 10, lg: 14, xl: 20, full: 9999 },

  // ── Elevation ─────────────────────────────────────────────────────────────
  // The inset top hairline is doing the heavy lifting: it simulates a light
  // source catching the card's top edge, which is what makes a dark surface
  // read as a crafted object rather than a lighter rectangle.
  shadow: {
    e1: '0 1px 2px rgba(0,0,0,0.40), inset 0 1px 0 rgba(255,255,255,0.04)',
    e2: '0 2px 6px -2px rgba(0,0,0,0.50), 0 10px 28px -12px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.05)',
    e3: '0 4px 12px -4px rgba(0,0,0,0.55), 0 24px 60px -20px rgba(0,0,0,0.75), inset 0 1px 0 rgba(255,255,255,0.06)',
  },

  /** Coloured ambient glow, for accent-bearing surfaces only. Use sparingly. */
  glow: (hex, strength = 0.18) => `0 0 28px -6px ${alpha(hex, strength)}`,

  // ── Motion ────────────────────────────────────────────────────────────────
  motion: {
    fast:   '120ms',
    base:   '200ms',
    slow:   '360ms',
    // A gentle overshoot-free ease-out. Everything interactive uses `standard`.
    standard: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
    enter:    'cubic-bezier(0.16, 1, 0.30, 1)',
  },

  // ── Layout ────────────────────────────────────────────────────────────────
  layout: {
    sidebar: 248,
    contentMax: 1240,
    gutter: 32,
  },
};

// Semantic aliases for the recurring "what colour is this concept" questions,
// so a page never has to remember that XP is violet.
export const semantic = {
  brand:   accent.teal.base,
  streak:  accent.amber.base,
  xp:      accent.violet.base,
  health:  accent.emerald.base,
  info:    accent.blue.base,
  danger:  accent.rose.base,
  phase:   { 1: accent.teal.base, 2: accent.amber.base, 3: accent.emerald.base },
};

/** Flatten the token tree to CSS custom properties consumed by index.css. */
export function cssVars() {
  return {
    '--bg-canvas':  bg.canvas,
    '--bg-sunken':  bg.sunken,
    '--bg-surface': bg.surface,
    '--bg-raised':  bg.raised,
    '--bg-overlay': bg.overlay,
    '--bg-scrim':   bg.scrim,

    '--text-primary':    text.primary,
    '--text-secondary':  text.secondary,
    '--text-tertiary':   text.tertiary,
    '--text-quaternary': text.quaternary,
    '--text-on-accent':  text.onAccent,

    '--border-subtle':  border.subtle,
    '--border-default': border.default,
    '--border-strong':  border.strong,

    '--accent-teal':       accent.teal.base,
    '--accent-teal-light': accent.teal.light,
    '--accent-teal-deep':  accent.teal.deep,
    '--accent-amber':      accent.amber.base,
    '--accent-violet':     accent.violet.base,
    '--accent-emerald':    accent.emerald.base,
    '--accent-blue':       accent.blue.base,
    '--accent-rose':       accent.rose.base,

    '--font-display': tokens.font.display,
    '--font-ui':      tokens.font.ui,
    '--font-mono':    tokens.font.mono,

    '--radius-sm': `${tokens.radius.sm}px`,
    '--radius-md': `${tokens.radius.md}px`,
    '--radius-lg': `${tokens.radius.lg}px`,
    '--radius-xl': `${tokens.radius.xl}px`,

    '--shadow-e1': tokens.shadow.e1,
    '--shadow-e2': tokens.shadow.e2,
    '--shadow-e3': tokens.shadow.e3,

    '--motion-fast': tokens.motion.fast,
    '--motion-base': tokens.motion.base,
    '--ease-standard': tokens.motion.standard,
    '--ease-enter': tokens.motion.enter,
  };
}

export default tokens;
