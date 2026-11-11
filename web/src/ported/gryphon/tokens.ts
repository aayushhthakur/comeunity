/**
 * tokens.ts — the single source of visual truth for the Skill Universe client.
 *
 * 3b (chrome, in Claude Design) and 3c (brain-canvas rebuild) restyle by editing the VALUES
 * here — never by adding a colour to a component. Adding a raw hex / rgb / hsl literal to a
 * component instead of a token is a BUILD ERROR: see `npm run check:tokens`.
 *
 * Names describe ROLE, not colour (accent.warn, never amber500), so a restyle changes values
 * without renaming call sites. Values below reproduce the CURRENT look; near-duplicate hexes
 * that did the same job were collapsed (see the Phase 3a summary).
 */

// Accents are defined first so the canvas glyph tokens below can REFERENCE them — editing
// accent.primary here re-colours both chrome (panels) and the brain (soma glow / halo).
const accent = {
  primary:       '#a78bfa', // violet ramp anchor
  primaryLight:  '#c4b5fd',
  primaryDeep:   '#7c3aed',
  violet:        '#8b5cf6',
  violetBright:  '#a855f7',

  secondary:     '#06b6d4', // cyan/teal ramp anchor
  teal:          '#00c9a7',

  info:          '#3b82f6', // blue
  infoLight:     '#60a5fa',
  infoLighter:   '#93c5fd',
  infoDeep:      '#1e3a8a',
  infoBorder:    '#1e40af',
  action:        '#1d4ed8', // primary button fill

  success:       '#34d399',
  successAlt:    '#10b981',
  successBg:     '#0f3027',
  successBgDeep: '#052e16',
  successBorder: '#065f46',
  successBorder2:'#065f39',

  warn:          '#f59e0b',
  warnBright:    '#fbbf24',
  warnPale:      '#fde68a',
  warnBorder:    '#92400e',
  warnBorderDeep:'#3a1a00',
  warnBg:        '#1c1000',
  warnBgDeep:    '#3d2400',
  warnBgDeeper:  '#130c00',
  warnDeep:      '#7c5200',
  orange:        '#f97316',
  orangeLight:   '#fb923c',
  gold:          '#f5c518',

  danger:        '#ef4444',
  dangerLight:   '#f87171',
  dangerBorder:  '#7f1d1d',
  dangerBorderDeep:'#3d0000',
  dangerBg:      '#1a0000',

  magenta:       '#ec4899',
  magentaLight:  '#f9a8d4',
  magentaDeep:   '#9d174d',
  magentaBorder: '#831843',
  violetMeta:    '#7b2fff', // meta-and-leverage cluster hue
} as const;

export const tokens = {
  // ── Backgrounds (violet-darks) ──────────────────────────────────────────────
  bg: {
    app:         '#06000e',
    panel:       '#0a0118',
    raised:      '#160733',
    inset:       '#0c0125',
    insetAlt:    '#120830', // disabled control fill
    violetDeep:  '#1e003d',
  },

  // ── Borders ─────────────────────────────────────────────────────────────────
  border: {
    subtle: '#1a0840',
    strong: '#2a0a5a',
    accent: '#4c1d95', // violet accent border (chips)
    violet: '#5b21b6',
    // Approved 3b change: #334155 fails as body text on bg.app (~1.9:1). It is a HAIRLINE /
    // disabled-fill role, not text. Faint-but-readable copy uses text.faint (#475569, ~3.1:1).
    faint:  '#334155',
  },

  // ── Text (slate ramp, light → faint) ────────────────────────────────────────
  text: {
    brightest: '#f8fafc',
    bright:    '#f1f5f9',
    primary:   '#e2e8f0',
    strong:    '#cbd5e1',
    secondary: '#94a3b8',
    muted:     '#64748b',
    faint:     '#475569',
    fainter:   '#334155',
    faintest:  '#1e3a5f',
    slateDeep: '#1e293b',
    grey:      '#6b7280',
    onAccent:  '#fff',
    white:     '#ffffff',
  },

  // ── Accents (role-anchored ramps; defined as a const above so glyph can reference it) ──
  accent,

  // ── Semantic UI states (Phase 2.6 top bar + badges) ─────────────────────────
  // Same values as the accents today, distinct tokens because 3b may separate them.
  state: {
    freshnessFresh: '#34d399',
    freshnessStale: '#f59e0b',
    freshnessError: '#ef4444',
    stale:          '#f59e0b',
    ambiguous:      '#f59e0b',
    padding:        '#f59e0b',
    untested:       '#64748b',
  },

  // ── Effects ─────────────────────────────────────────────────────────────────
  effect: {
    scrim: '#000000', // black overlay base (compose with rgba)
  },

  // ── Type / spacing / radius ─────────────────────────────────────────────────
  // Approved 3b change: single all-mono family (JetBrains Mono, weights 400/600/700). The
  // woff2 is loaded via @fontsource in main.tsx; the stack falls back to the system mono if
  // the font is unavailable, preserving the all-mono look. Scale unchanged.
  type: {
    display: "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace",
    ui:      "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace",
    mono:    "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace",
    scale:   { xs: 9, sm: 10.5, base: 12, md: 13, lg: 16, xl: 22 },
  },
  space:  { xs: 4, sm: 8, md: 12, lg: 20, xl: 32 },
  radius: { sm: 4, md: 7, lg: 12 },

  // ── Canvas / glyph tokens (the 3c seam) ─────────────────────────────────────
  glyph: {
    // score 0→10 colour stops — consumed by scoreColor() below
    somaRamp: [
      { at: 0, color: '#ef4444' },
      { at: 4, color: '#f59e0b' },
      { at: 6, color: '#34d399' },
      { at: 8, color: '#10b981' },
    ],
    somaGlow:     { color: accent.primary, intensityMax: 1, decayDays: 60 }, // ← accent.primary
    dendrite:     { stroke: accent.info },      // input side (blue)
    axonTerminal: { color: accent.secondary },  // output side (teal)
    halo:         { color: accent.primary, width: 1.5 }, // ← accent.primary
    pathwayPulse: accent.primaryDeep,
    // Recency lens (Phase 3c) — ONE decay clock shared with the review queue (/api/recall/summary).
    // Tested notes fade by monthsDecayed: opacityAt(0mo)=full … opacityAt(≥staleMonths)=floor.
    // Untested notes never earned freshness → they render at `untestedAlpha` with a dashed quiet
    // ring instead of a glow, so "never tested" reads differently from "tested and fading".
    recency: {
      freshAlpha:    0.95, // tested, 0 months decayed (brightest; also earns a glow)
      floorAlpha:    0.28, // tested, ≥ staleMonths decayed (fades darkest — a known, decaying gap)
      staleMonths:   4,    // months at which the fade hits the floor
      untestedAlpha: 0.80, // never-tested: crisp but glow-less; the dashed ring carries "untested"
      fileFallbackDays: 60, // documented fallback: untested fade still nods to file age
    },
    // Tissue palette for the point-cloud brain. The four tones are what give the
    // cloud volume: crowns of the gyri catch the light, the cortical ribbon sits
    // mid-blue, sulcal floors fall into shadow (this is the fake ambient
    // occlusion that makes folds read as folds), and the deep white matter goes
    // violet so the core reads as *inside* rather than as more surface.
    tissue: {
      crown:  accent.infoLighter, // gyral crest, lit
      cortex: accent.info,        // cortical ribbon
      sulcus: accent.infoDeep,    // fissure floor, shadowed
      core:   accent.primary,     // deep white matter (matches the soma glow)
    },
    // migrated CLUSTER_COLORS, keyed by cluster id (reference the accent ramp)
    cluster: {
      'c-finance-and-quantitative':    accent.info,
      'c-operations':                  accent.warn,
      'c-economics':                   accent.violetBright,
      'c-marketing-and-consumer':      accent.magenta,
      'c-strategy-and-sustainability': accent.successAlt,
      'c-organization':                accent.orange,
      'c-meta-and-leverage':           accent.violetMeta,
      'c-term-vi-electives':           accent.teal,
    } as Record<string, string>,
    // one-off canvas / legacy-graph literals (preserved exactly to keep the current look)
    canvas: {
      bgA:        '#0d0d14',
      bgB:        '#1a1a2e',
      bgC:        '#150a2e',
      bgD:        '#1e1050',
      bgE:        '#200040',
      violetE:    '#2a0055',
      violetF:    '#2d1d6b',
      violetPale: '#b7a6e0',
      blueDeep:   '#0c1f40',
      blueDeep2:  '#0f2040',
      nearBlack:  '#050508',
      greenBlack: '#020f06',
      greenBlack2:'#052010',
      greenDeep:  '#0b2416',
      tealBright: '#00ffaa',
      violetGlow: '#9b30ff',
      dangerBright:'#ff4444',
      grey888:    '#888',
      grey555:    '#555',
      grey444:    '#444',
      greyLight:  '#f0f0f0',
      greyMid:    '#d8d8d8',
    },
  },
} as const;

// ── Alpha compositing (lifted from BrainCanvas) ─────────────────────────────────
/** Compose a token hex over transparency. Accepts #rgb or #rrggbb. */
export function rgba(hex: string, a: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, a)).toFixed(2)})`;
}

// ── Score ramp as a function (3c consumes a function, not the array) ────────────
/** Map a 0–10 score to its soma colour over glyph.somaRamp stops (step ramp). */
export function scoreColor(score: number): string {
  const stops = tokens.glyph.somaRamp;
  let color: string = stops[0].color;
  for (const s of stops) if (score >= s.at) color = s.color;
  return color;
}

/** Flatten the token tree to CSS custom properties for the stylesheet bridge (index.css). */
export function cssVars(): Record<string, string> {
  return {
    '--bg-app':        tokens.bg.app,
    '--bg-inset':      tokens.bg.inset,
    '--text-bright':   tokens.text.bright,
    '--text-fainter':  tokens.text.fainter,
    '--font-ui':       tokens.type.ui,
    '--border-faint':  tokens.border.faint,
  };
}
