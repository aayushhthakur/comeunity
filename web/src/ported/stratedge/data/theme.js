// ─────────────────────────────────────────────────────────────────────────────
// SINGLE SOURCE OF TRUTH for content theming. Priority-weighted.
// Every Groq prompt (brain games, resources, voyage, wisdom) reads from here,
// and the roadmap / resource copy is themed to match.
//   1) MBB case prep            (~60%)
//   2) AI Products / AI PM       (~30%)
//   3) Other consulting firms    (~10%)
// ─────────────────────────────────────────────────────────────────────────────

export const PRIORITIES = [
  { id: 'mbb',   label: 'MBB Case Prep',           weight: 0.6 },
  { id: 'aipm',  label: 'AI Products',             weight: 0.3 },
  { id: 'firms', label: 'Other Consulting Firms',  weight: 0.1 },
];

export const TOPICS = {
  mbb: [
    'guesstimates & market sizing', 'profitability diagnosis', 'M&A and synergies',
    'growth strategy', 'market entry', 'pricing strategy', 'competitive response',
    'operations & cost reduction', 'MECE structuring', 'hypothesis-driven problem solving',
  ],
  aipm: [
    'AI/ML product management fundamentals', 'AI product sense & 0→1 ideation',
    'GenAI use-case selection & feasibility', 'product metrics & North Star (AARRR, activation, retention)',
    'experimentation & A/B testing', 'AI go-to-market & pricing', 'data & eval strategy for AI features',
    'responsible-AI guardrails',
  ],
  firms: [
    'Big 4 strategy (Deloitte Monitor, PwC Strategy&, EY-Parthenon, KPMG)',
    'boutiques (L.E.K., OC&C, Kearney)',
    'Tier-2 (Oliver Wyman, Roland Berger, Strategy&)',
  ],
};

// MBB-readiness skill taxonomy — tags every Brain Games problem and drives the radar.
export const SKILLS = {
  mathSpeed:        { label: 'Math Speed',     note: 'fast, accurate mental arithmetic' },
  structuring:      { label: 'Structuring',    note: 'MECE issue trees & framework selection' },
  estimation:       { label: 'Estimation',     note: 'market sizing & assumption-building' },
  businessJudgment: { label: 'Biz Judgment',   note: 'commercial sense & recommendations' },
  productSense:     { label: 'Product Sense',  note: 'AI / PM product thinking' },
  creativity:       { label: 'Creativity',     note: 'idea generation & prompt craft' },
};
export const SKILL_KEYS = Object.keys(SKILLS);

// Skills each game predominantly trains — fallback when a problem isn't explicitly tagged.
export const GAME_DEFAULT_SKILLS = {
  case:       ['structuring', 'businessJudgment'],
  estimation: ['estimation', 'mathSpeed'],
  puzzles:    ['structuring', 'businessJudgment'],
  prompt:     ['productSense', 'creativity'],
  // A full case interview exercises structuring and judgment hardest, but it is
  // the only game that also tests live communication under pressure.
  casesim:    ['structuring', 'businessJudgment'],
};

// Human-readable theme block injected into every Groq system/user prompt.
// Counts, not percentages — percentages drift under model sampling; explicit
// counts (verified in practice via groqResources.js) hold.
export function themeContext() {
  const lines = [
    'CONTENT PRIORITY — use these exact counts per 10 items generated:',
    `1. MBB consulting case prep (6 of every 10): ${TOPICS.mbb.join(', ')}.`,
    `2. AI Products / AI Product Management (3 of every 10): ${TOPICS.aipm.join(', ')}.`,
    `3. Other consulting firms (1 of every 10): ${TOPICS.firms.join(', ')}.`,
  ];
  // Weakness signal from the Gryphon brain (read-only cache written by
  // src/lib/brainBridge.js — key kept in sync manually to avoid an import cycle).
  try {
    const cached = JSON.parse(localStorage.getItem('se_brain_focus') || 'null');
    const focus = cached?.focus || [];
    if (focus.length) {
      lines.push(
        `WEAK-SKILL FOCUS (from my knowledge graph — bias content toward these): ${focus.map(f => f.title).join('; ')}.`
      );
    }
  } catch { /* focus bias is best-effort */ }
  return lines.join('\n');
}

// Promptable instruction to make Groq tag each item with skills for the radar.
export function skillTagInstruction() {
  const list = SKILL_KEYS.map(k => `"${k}" (${SKILLS[k].label})`).join(', ');
  return `Also tag each item with a "skills" array containing 1-2 of these keys: ${list}.`;
}

// Themed category set for resources (static + Groq feed share this vocabulary).
export const RESOURCE_CATEGORIES = [
  'Case Prep',
  'AI Product & Data',
  'Strategy & Business',
  'Mental Models',
  'Books',
];
