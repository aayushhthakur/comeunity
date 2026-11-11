// ─────────────────────────────────────────────────────────────────────────────
// Transcript comparison — your case against the casebook's own dialogue.
//
// This is the sharpest signal in the whole system, because case performance
// under a fresh prompt cannot be faked by re-reading notes.
//
// THREE DESIGN RULES, each guarding a specific failure:
//
// 1. SEMANTIC, NOT LITERAL. A different-but-sound route to a necessary insight
//    counts as reached. The casebook is a coverage and quality benchmark, not a
//    script to match — otherwise a valid alternative approach scores as a miss.
//
// 2. MATERIALITY ON EXTENSIONS. An insight the casebook lacks only counts as an
//    extension if it would have moved the interviewer's assessment. Without this
//    test, "extension" is gamed by volume and you learn to pad with true but
//    irrelevant observations.
//
// 3. NEVER INVENT THE BENCHMARK. If the selected case carries no interviewer
//    dialogue, the comparison reports itself unavailable. Reconstructing an
//    "ideal path" and then grading against it would mean measuring you against
//    a hallucination — the exact failure this codebase has now fixed three times.
//
// Metrics are computed HERE, from the returned arrays. The model does the
// judging, which it is good at; the arithmetic stays local, because a model
// asked to self-report its own score has every incentive to be generous.
// ─────────────────────────────────────────────────────────────────────────────

import { getClient, generate } from './caseSimulator';

export const PHASES = ['clarify', 'structure', 'analyze', 'math', 'synthesize', 'recommend'];

/** Attribution states, worst to best. Order matters for the sphere radius. */
export const STATE = {
  MISSED: 'missed',       // never reached it at all
  SUPPLIED: 'supplied',   // the interviewer had to hand it over
  PROMPTED: 'prompted',   // reached it, but only after a nudge
  SELF: 'self',           // raised it unprompted
};

const COMPARISON_SCHEMA = {
  type: 'object',
  properties: {
    hasDialogue: { type: 'boolean' },
    caseTitle: { type: 'string' },
    sectors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          phase: { type: 'string', enum: PHASES },
          status: { type: 'string', enum: ['self', 'prompted', 'supplied', 'missed'] },
          evidence: { type: 'string' },
          note: { type: 'string' },
          confident: { type: 'boolean' },
        },
        required: ['label', 'phase', 'status', 'note', 'confident'],
      },
    },
    extensions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          phase: { type: 'string', enum: PHASES },
          material: { type: 'boolean' },
          rationale: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['label', 'phase', 'material', 'rationale'],
      },
    },
    unsound: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          phase: { type: 'string', enum: PHASES },
          why: { type: 'string' },
          evidence: { type: 'string' },
          severity: { type: 'string', enum: ['minor', 'major'] },
        },
        required: ['label', 'phase', 'why', 'severity'],
      },
    },
    recovery: { type: 'string' },
  },
  required: ['hasDialogue', 'sectors', 'extensions', 'unsound', 'recovery'],
};

const COMPARISON_SYSTEM = `You compare a candidate's case interview transcript against the SAME case's worked dialogue in the attached casebook.

FIRST, locate that case in the casebook and check whether it contains an actual interviewer/candidate DIALOGUE (interviewer turns and candidate turns), not merely a solution outline.
- If it does NOT, set hasDialogue=false, return empty arrays, and stop. Do NOT reconstruct an ideal answer. Comparing the candidate to an invented benchmark is worse than not comparing at all.

If it does, build the comparison:

SECTORS — the necessary insights the casebook's dialogue establishes. One entry each. For every one, judge how the candidate got there:
- "self": they raised it unprompted.
- "prompted": they got there, but only after the interviewer nudged.
- "supplied": they never reached it; the interviewer handed it over.
- "missed": absent entirely.
Judge on MEANING, not wording. A candidate who reaches the same necessary conclusion by a differently-shaped framework has reached it — mark "self". Never penalise a valid alternative route.
Set confident=false where the transcript is too thin to attribute safely (spoken answers are lossy; structure may have existed in the candidate's head without surviving into text). Put the candidate's own words in evidence where you can.

EXTENSIONS — sound insights the candidate raised that the casebook does NOT contain.
Set material=true ONLY if the insight would plausibly have changed the interviewer's assessment. A true but tangential observation is material=false. Be strict: rewarding volume here teaches padding.

UNSOUND — claims the candidate asserted that do not hold. severity="major" if it would materially mislead the client, "minor" otherwise. Do not soften these into "alternative approaches"; a confident wrong answer must be named.

RECOVERY — one paragraph: after a nudge, did the candidate take the hint and run, or stall again? Recovery quality predicts real interview outcomes better than the initial miss does.`;

/** Local metric computation — deliberately not asked of the model. */
export function computeMetrics(c) {
  const sectors = c?.sectors ?? [];
  const reached = sectors.filter(s => s.status !== STATE.MISSED);
  const selfGen = sectors.filter(s => s.status === STATE.SELF);
  const materialExt = (c?.extensions ?? []).filter(e => e.material);
  const validCount = reached.length + materialExt.length;
  const unsoundCount = (c?.unsound ?? []).length;

  const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : null);

  return {
    // Did you hit the necessary insights, by any route?
    coverage: pct(reached.length, sectors.length),
    // Validated original thinking beyond the benchmark. Can exceed the nucleus.
    extension: materialExt.length,
    // When you diverged, were you right?
    soundness: pct(validCount, validCount + unsoundCount),
    // The headline: how much did you generate without help?
    selfReliance: pct(selfGen.length, sectors.length),
    counts: {
      total: sectors.length,
      self: selfGen.length,
      prompted: sectors.filter(s => s.status === STATE.PROMPTED).length,
      supplied: sectors.filter(s => s.status === STATE.SUPPLIED).length,
      missed: sectors.filter(s => s.status === STATE.MISSED).length,
      extensionsMaterial: materialExt.length,
      extensionsImmaterial: (c?.extensions ?? []).length - materialExt.length,
      unsound: unsoundCount,
      lowConfidence: sectors.filter(s => s.confident === false).length,
    },
  };
}

/** Prompt-dependency per phase — the sharpest single view of where you need rescuing. */
export function phaseBreakdown(c) {
  const out = {};
  for (const p of PHASES) out[p] = { self: 0, prompted: 0, supplied: 0, missed: 0, total: 0 };
  for (const s of c?.sectors ?? []) {
    const row = out[s.phase] || out.structure;
    row[s.status] = (row[s.status] || 0) + 1;
    row.total += 1;
  }
  return out;
}

function validate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.hasDialogue !== true) {
    return { hasDialogue: false, sectors: [], extensions: [], unsound: [], recovery: null, caseTitle: raw.caseTitle ?? null };
  }
  const okPhase = p => (PHASES.includes(p) ? p : 'structure');
  return {
    hasDialogue: true,
    caseTitle: typeof raw.caseTitle === 'string' ? raw.caseTitle : null,
    sectors: (raw.sectors ?? [])
      .filter(s => s && typeof s.label === 'string' && Object.values(STATE).includes(s.status))
      .map(s => ({
        label: s.label, phase: okPhase(s.phase), status: s.status,
        evidence: typeof s.evidence === 'string' ? s.evidence : '',
        note: typeof s.note === 'string' ? s.note : '',
        confident: s.confident !== false,
      })),
    extensions: (raw.extensions ?? [])
      .filter(e => e && typeof e.label === 'string')
      .map(e => ({
        label: e.label, phase: okPhase(e.phase), material: e.material === true,
        rationale: typeof e.rationale === 'string' ? e.rationale : '',
        evidence: typeof e.evidence === 'string' ? e.evidence : '',
      })),
    unsound: (raw.unsound ?? [])
      .filter(u => u && typeof u.label === 'string')
      .map(u => ({
        label: u.label, phase: okPhase(u.phase),
        why: typeof u.why === 'string' ? u.why : '',
        evidence: typeof u.evidence === 'string' ? u.evidence : '',
        severity: u.severity === 'major' ? 'major' : 'minor',
      })),
    recovery: typeof raw.recovery === 'string' && raw.recovery.trim() ? raw.recovery.trim() : null,
  };
}

/**
 * Compare a finished transcript against the casebook.
 * @returns validated comparison, or null when the model's reply was unusable.
 *          `hasDialogue: false` means the casebook had no dialogue for this case
 *          — a legitimate outcome, not an error.
 */
export async function compareTranscript(file, history, caseTitle, { onRetry } = {}) {
  const ai = getClient();
  if (!ai) throw new Error('VITE_GEMINI_API_KEY is not set');

  const transcript = history
    .map(m => `${m.role === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.text}`)
    .join('\n\n');

  const res = await generate({
    contents: [{
      role: 'user',
      parts: [
        { fileData: { fileUri: file.uri, mimeType: file.mimeType } },
        { text: `Case under review: ${caseTitle || '(title not captured — identify it from the transcript)'}\n\nCANDIDATE TRANSCRIPT:\n\n${transcript}` },
      ],
    }],
    config: {
      systemInstruction: COMPARISON_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: COMPARISON_SCHEMA,
    },
  }, { label: 'Transcript comparison', onRetry });

  try {
    return validate(JSON.parse(res.text || 'null'));
  } catch {
    return null;
  }
}
