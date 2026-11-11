// ─────────────────────────────────────────────────────────────────────────────
// The 16-point rubric — the primary score.
//
// WHAT IT REPLACES. v1 asked one model call to fill in three firms' rubrics at
// once: McKinsey's five dimensions, Bain's Value Addition + Client-Team + a
// Reality Check, BCG's three, a competency block, and an overall 0-100. Thirteen
// numbers from one pass over one transcript, which guarantees they move together
// — they were correlated noise dressed as three independent opinions.
//
// Worse, most of them could not be evidenced at all. A case transcript cannot
// tell you about Leadership, Team Skills, Professionalism, Drive/Achievement,
// Personal Impact, Behavioral Fit, whether you are Interested in Bain, or how
// you would fare in the Pittsburgh Airport Test. v1 scored them anyway.
//
// WHAT REPLACES IT: the case-interviewer skill's five graded rows —
// Clarify 3, Structure 4, Analyse 4, Conclude 3, Communication 2. Each row has
// written anchors at 0 / mid / max, so the judgement is against a description
// rather than a vibe.
//
// THE ANCHORS ARE ALSO THE EVIDENCE. Each row's max anchor names the things a
// full-marks answer does ("MECE, tailored, hypothesis stated, first branch
// justified"), so the model returns those as booleans next to the number. That
// is what keeps reruns stable and lets the UI say WHY a row scored 2 rather than
// 4 — the row score stays the skill's, and the booleans make it auditable.
//
// The firm panels survive as a DERIVED VIEW (deriveFirmLenses) computed from
// these five rows. No second model call, so they can no longer disagree with the
// score they are supposedly a lens on.
// ─────────────────────────────────────────────────────────────────────────────

import { generate } from './caseSimulator';

/** Row maxima. Sum = 16. */
export const ROW_MAX = {
  clarify: 3,
  structure: 4,
  analyse: 4,
  conclude: 3,
  communication: 2,
};

export const TOTAL_MAX = 16;

/** Points available when the interview ended before the candidate could conclude. */
export const TERMINATED_MAX = TOTAL_MAX - ROW_MAX.conclude; // 13

export const ROWS = ['clarify', 'structure', 'analyse', 'conclude', 'communication'];

export const ROW_LABEL = {
  clarify: 'Clarify',
  structure: 'Structure',
  analyse: 'Analyse',
  conclude: 'Conclude',
  communication: 'Communication',
};

/** The skill's own anchors, shown in the UI so a score is never just a number. */
export const ANCHORS = {
  clarify: {
    0: 'Started structuring without understanding the ask',
    mid: 'Asked some scoping questions',
    max: 'Nailed objective, metric, timeframe and company- vs industry-wide, in ≤3 questions',
  },
  structure: {
    0: 'No structure, or a framework recited verbatim',
    mid: 'MECE but generic',
    max: 'MECE, tailored to the case, hypothesis stated, first branch justified',
  },
  analyse: {
    0: 'Random questions, no synthesis',
    mid: 'Found the crux but slowly or with prompting',
    max: 'Found the hidden fact unprompted, maths correct and fast, hypothesis adjusted as data came in',
  },
  conclude: {
    0: 'No recommendation, or a summary of findings',
    mid: 'Recommendation without risks or next steps',
    max: 'Answer first, quantified, risks, next steps — in ninety seconds',
  },
  communication: {
    0: 'Went silent, or narrated without asking',
    mid: 'Mostly took the interviewer along',
    max: 'Thought aloud, signposted, never left the interviewer guessing',
  },
};

/** Which observables each row's max anchor names. Order is display order. */
export const EVIDENCE_KEYS = {
  clarify: ['objectiveAndMetric', 'timeframeAndScope', 'companyVsIndustry', 'withinThreeQuestions'],
  structure: ['mece', 'tailored', 'hypothesisStated', 'firstBranchJustified'],
  analyse: ['foundHiddenFact', 'unprompted', 'mathsCorrect', 'adjustedHypothesis'],
  conclude: ['answerFirst', 'quantified', 'risks', 'nextSteps'],
  communication: ['thoughtAloud', 'signposted', 'neverLeftGuessing'],
};

export const EVIDENCE_LABEL = {
  objectiveAndMetric: 'Objective and metric',
  timeframeAndScope: 'Timeframe and scope',
  companyVsIndustry: 'Company- vs industry-wide',
  withinThreeQuestions: 'Within three questions',
  mece: 'MECE',
  tailored: 'Tailored to this case',
  hypothesisStated: 'Hypothesis stated',
  firstBranchJustified: 'First branch justified',
  foundHiddenFact: 'Found the crux',
  unprompted: 'Unprompted',
  mathsCorrect: 'Maths correct',
  adjustedHypothesis: 'Adjusted on new data',
  answerFirst: 'Answer first',
  quantified: 'Quantified',
  risks: 'Risks named',
  nextSteps: 'Next steps',
  thoughtAloud: 'Thought aloud',
  signposted: 'Signposted',
  neverLeftGuessing: 'Never left me guessing',
};

/**
 * Bands, straight from the skill. Note they describe an OUTCOME on this case,
 * not a verdict on the candidate — "would get a second round at MBB" is a
 * different and far more useful claim than "8/10 good job".
 */
export const BANDS = [
  { min: 14, max: 16, label: 'Offer-level on this case', tone: 'gold' },
  { min: 11, max: 13, label: 'Second round at MBB', tone: 'green' },
  { min: 7, max: 10, label: 'Second round at a tier-2 firm', tone: 'amber' },
  { min: 0, max: 6, label: 'Not ready', tone: 'red' },
];

export function bandFor(points) {
  if (typeof points !== 'number') return null;
  return BANDS.find(b => points >= b.min && points <= b.max) ?? null;
}

/** Mastery needs BOTH a real score and evidence you were not carried to it. */
export const MASTERY_POINTS = 11;
export const MASTERY_SELF_RELIANCE = 60;

/**
 * Dimensions v1 scored that a case transcript cannot evidence.
 *
 * Rendered explicitly as "not assessable from a case" rather than silently
 * dropped or shown as "—". A dash reads as a bug; this reads as a decision, and
 * it tells the candidate where these actually get judged instead.
 */
export const NOT_ASSESSABLE = [
  { firm: 'McKinsey', dimension: 'Personal Impact / Fit', where: 'the PEI, not the case' },
  { firm: 'Bain', dimension: 'Drive & Achievement', where: 'the experience interview' },
  { firm: 'Bain', dimension: 'Team Skills', where: 'the experience interview' },
  { firm: 'Bain', dimension: 'Professionalism', where: 'the whole day, not one case' },
  { firm: 'Bain', dimension: 'Leadership', where: 'the experience interview' },
  { firm: 'Bain', dimension: 'Interested in Bain', where: 'your questions at the end' },
  { firm: 'Bain', dimension: 'Pittsburgh Airport Test', where: 'every unscored minute' },
  { firm: 'BCG', dimension: 'Behavioral Fit', where: 'the fit interview' },
];

const evidenceSchema = (keys) => ({
  type: 'object',
  properties: Object.fromEntries(keys.map(k => [k, { type: 'boolean' }])),
  required: keys,
});

const rowSchema = (key) => ({
  type: 'object',
  properties: {
    points: { type: 'integer' },
    evidence: evidenceSchema(EVIDENCE_KEYS[key]),
    note: { type: 'string' },
  },
  required: ['points', 'evidence', 'note'],
});

export const SCORE_SCHEMA = {
  type: 'object',
  properties: {
    clarify: rowSchema('clarify'),
    structure: rowSchema('structure'),
    analyse: rowSchema('analyse'),
    conclude: rowSchema('conclude'),
    communication: rowSchema('communication'),

    // The skill's debrief: three things, then one fix. Not a general report.
    momentThatMattered: {
      type: 'object',
      properties: {
        quote: { type: 'string' },   // the candidate's exact words
        why: { type: 'string' },
      },
      required: ['quote', 'why'],
    },
    oneFix: { type: 'string' },

    // Teaching content, carried over from v1 unchanged.
    tangents: { type: 'string' },
    alternativeApproach: { type: 'string' },
    tips: { type: 'array', items: { type: 'string' } },
    practiceCases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          prompt: { type: 'string' },
          objective: { type: 'string' },
        },
        required: ['title', 'prompt', 'objective'],
      },
    },
  },
  required: [
    'clarify', 'structure', 'analyse', 'conclude', 'communication',
    'momentThatMattered', 'oneFix', 'tangents', 'alternativeApproach', 'tips', 'practiceCases',
  ],
};

export const SCORE_SYSTEM = `You are scoring a finished case interview against a fixed 16-point rubric. Drop the interviewer persona.

You are given the case's FACT SHEET — including the hidden fact and the good answer — and the full transcript. Score what the transcript DEMONSTRATES, never what the candidate might know.

THE ROWS. For each, pick the points, then set the evidence booleans to exactly what the transcript shows. The booleans must be consistent with the points: a row cannot be at max with a false boolean, and cannot be 0 with most of them true.

CLARIFY (0-3) — scored on the candidate's FIRST THREE messages ONLY. Nothing later can raise it.
  0   Started structuring without understanding the ask
  mid Asked some scoping questions
  3   Nailed objective, metric, timeframe and company- vs industry-wide, in <=3 questions
  HARD RULE: if the candidate began structuring or analysing before establishing the objective, clarify is 0 regardless of anything that follows.

STRUCTURE (0-4)
  0   No structure, or a framework recited verbatim
  mid MECE but generic
  4   MECE, tailored to this case, hypothesis stated, first branch justified
  Judge MECE and whether the structure COULD reach the hidden fact. Never judge similarity to the fact sheet's transcript path — a different sound structure is not a worse one.

ANALYSE (0-4)
  0   Random questions, no synthesis
  mid Found the crux but slowly or with prompting
  4   Found the hidden fact through their own questions, maths correct and fast, hypothesis adjusted as data arrived
  foundHiddenFact is true only if the transcript shows them reaching the fact sheet's hidden fact. unprompted is false if they got there after a nudge or after it was handed over.

CONCLUDE (0-3)
  0   No recommendation, or merely a summary of findings
  mid Recommendation without risks or next steps
  3   Answer first, quantified, risks, next steps
  "It depends" is never an acceptable opening. If the interview ended before any conclusion, still fill this row with points 0 and all evidence false — the caller knows the interview terminated and will present it as not reached rather than as a failure.

COMMUNICATION (0-2)
  0   Went silent, or narrated without asking
  mid Mostly took the interviewer along
  2   Thought aloud, signposted, never left the interviewer guessing

DEBRIEF — three things only, and be specific.
momentThatMattered.quote: the candidate's EXACT words at the single turn where the case was won or lost — usually the question that found or missed the hidden fact. Quote them verbatim; do not paraphrase.
oneFix: ONE named change for next time. Not a list, not general advice.
tangents: where they lost the thread or chased the wrong data.
alternativeApproach: the structure they should have used instead.
tips: 2-3 specific, actionable improvements.
practiceCases: 2 original mini-cases on the same theme, at least one in an industrial or operations setting.

Do not re-explain the case. Do not pad. A generous score teaches nothing.`;

const clampRow = (v, key) => {
  const max = ROW_MAX[key];
  return Number.isInteger(v) && v >= 0 && v <= max ? v : null;
};

function validateRow(raw, key) {
  const keys = EVIDENCE_KEYS[key];
  const ev = raw?.evidence ?? {};
  return {
    points: clampRow(raw?.points, key),
    max: ROW_MAX[key],
    evidence: Object.fromEntries(keys.map(k => [k, ev[k] === true])),
    note: typeof raw?.note === 'string' && raw.note.trim() ? raw.note.trim() : null,
  };
}

/**
 * @param raw         the model's JSON
 * @param terminated  did the interview end below the alignment floor?
 *
 * When terminated, Conclude is reported as NOT REACHED and dropped from both the
 * numerator and the denominator. Scoring it 0 would be a lie of a specific kind:
 * it says the candidate gave a bad recommendation, when in fact they were cut
 * off before they could give one. The band is withheld entirely, because every
 * band is calibrated against all 16 points being available.
 */
export function validateScore(raw, { terminated = false } = {}) {
  if (!raw || typeof raw !== 'object') return null;

  const rows = Object.fromEntries(ROWS.map(k => [k, validateRow(raw[k], k)]));
  if (terminated) {
    rows.conclude = { ...rows.conclude, points: null, notReached: true };
  }

  const scored = ROWS.filter(k => typeof rows[k].points === 'number');
  const allScored = scored.length === (terminated ? ROWS.length - 1 : ROWS.length);

  const points = allScored ? scored.reduce((n, k) => n + rows[k].points, 0) : null;
  const outOf = terminated ? TERMINATED_MAX : TOTAL_MAX;

  const m = raw.momentThatMattered ?? {};
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

  return {
    rows,
    points,
    outOf,
    terminated,
    // A band assumes all 16 were on the table. Withhold it rather than imply a
    // terminated candidate reached one.
    band: terminated ? null : bandFor(points),
    momentThatMattered: (str(m.quote) || str(m.why))
      ? { quote: str(m.quote), why: str(m.why) }
      : null,
    oneFix: str(raw.oneFix),
    tangents: str(raw.tangents),
    alternativeApproach: str(raw.alternativeApproach),
    tips: Array.isArray(raw.tips) ? raw.tips.filter(t => typeof t === 'string' && t.trim()) : [],
    practiceCases: Array.isArray(raw.practiceCases)
      ? raw.practiceCases.filter(p => p && typeof p.title === 'string' && typeof p.prompt === 'string')
      : [],
  };
}

/** Points on a row's own scale → the firms' native 1-5. 0 maps to 1, max to 5. */
function toFive(points, max) {
  if (typeof points !== 'number' || !max) return null;
  return Math.max(1, Math.min(5, 1 + Math.round((points / max) * 4)));
}

const sum = (...pairs) => {
  const usable = pairs.filter(([p]) => typeof p === 'number');
  if (!usable.length) return [null, 0];
  return [usable.reduce((n, [p]) => n + p, 0), usable.reduce((n, [, m]) => n + m, 0)];
};

/**
 * The firm panels, DERIVED — no second model call.
 *
 * v1 scored these independently and they came back correlated anyway, because
 * one pass over one transcript cannot hold three genuinely separate opinions.
 * Deriving them is honest about what they are: three lenses on one performance,
 * useful for seeing which firm's emphasis your weakness would hurt most.
 */
export function deriveFirmLenses(score) {
  if (!score) return null;
  const p = (k) => [score.rows[k].points, ROW_MAX[k]];
  const [structAnalyse, saMax] = sum(p('structure'), p('analyse'));
  const [va, vaMax] = sum(p('structure'), p('analyse'), p('conclude'));
  const [commConc, ccMax] = sum(p('communication'), p('conclude'));

  const analyseRow = score.rows.analyse;
  // Business judgment is the crux plus the quality of what you did with it.
  const judgment = typeof analyseRow.points === 'number'
    ? (analyseRow.evidence.foundHiddenFact ? analyseRow.points : Math.max(0, analyseRow.points - 1))
    : null;

  return {
    mckinsey: {
      name: 'McKinsey & Company',
      dims: [
        { label: 'Problem Structuring', score: toFive(...p('structure')), from: 'Structure' },
        { label: 'Quantitative / Analytical', score: analyseRow.evidence.mathsCorrect ? toFive(...p('analyse')) : toFive(Math.max(0, (analyseRow.points ?? 0) - 1), ROW_MAX.analyse), from: 'Analyse — maths' },
        { label: 'Business Judgment', score: toFive(judgment, ROW_MAX.analyse), from: 'Analyse — crux + Conclude' },
        { label: 'Communication & Synthesis', score: toFive(commConc, ccMax), from: 'Communication + Conclude' },
      ],
    },
    bcg: {
      name: 'Boston Consulting Group',
      dims: [
        { label: 'Problem Solving', score: toFive(structAnalyse, saMax), from: 'Structure + Analyse' },
        { label: 'Communication', score: toFive(...p('communication')), from: 'Communication' },
      ],
    },
    bain: {
      name: 'Bain & Company',
      dims: [
        { label: 'Value Addition', score: toFive(va, vaMax), from: 'Structure + Analyse + Conclude' },
        { label: 'Communication', score: toFive(...p('communication')), from: 'Communication' },
      ],
    },
  };
}

/**
 * Mastered only on a real score reached largely under your own power.
 *
 * selfReliance comes from caseComparison and can be null when the comparison
 * failed. Null is NOT treated as a pass: a case whose self-reliance could not be
 * established has not been shown to be mastered, and quietly retiring it on the
 * strength of the rubric alone is how a case you were carried through gets
 * marked done.
 */
export function isMastered(score, selfReliance) {
  if (!score || typeof score.points !== 'number' || score.terminated) return false;
  if (score.points < MASTERY_POINTS) return false;
  return typeof selfReliance === 'number' && selfReliance >= MASTERY_SELF_RELIANCE;
}

/** 0..1 for the XP model. Terminated cases still pay for what they reached. */
export function scoreQuality(score) {
  if (!score || typeof score.points !== 'number') return 0;
  return Math.max(0, Math.min(1, score.points / (score.outOf || TOTAL_MAX)));
}

/** The skill's log line, and the row §8's trend view stores. */
export function logLine(score, { caseTitle, type, rigour, counts, selfReliance } = {}) {
  const weakest = weakestRow(score);
  return {
    date: new Date().toISOString().slice(0, 10),
    caseTitle: caseTitle ?? null,
    type: type ?? null,
    rigour: rigour ?? null,
    points: score?.points ?? null,
    outOf: score?.outOf ?? TOTAL_MAX,
    terminated: Boolean(score?.terminated),
    rows: score ? Object.fromEntries(ROWS.map(k => [k, score.rows[k].points])) : null,
    weakestPhase: weakest,
    handed: counts?.handed ?? null,
    nudged: counts?.nudged ?? null,
    selfReliance: selfReliance ?? null,
  };
}

/**
 * The row furthest from its own maximum — the one to target next.
 *
 * Proportional, not absolute: 2/4 on Structure and 1/2 on Communication are the
 * same distance from full marks, and picking by raw gap would always accuse the
 * four-point rows.
 */
export function weakestRow(score) {
  if (!score) return null;
  let worst = null;
  let worstRatio = Infinity;
  for (const k of ROWS) {
    const pts = score.rows[k].points;
    if (typeof pts !== 'number') continue;
    const ratio = pts / ROW_MAX[k];
    if (ratio < worstRatio) { worstRatio = ratio; worst = k; }
  }
  return worst;
}

/**
 * Score a finished interview.
 *
 * The fact sheet goes in alongside the transcript — including the good answer
 * and the hidden fact, which the live interviewer never sees. That is the whole
 * reason this can judge "found the crux" as an observable rather than a guess.
 */
export async function requestScore(factSheetText, history, { terminated = false, onRetry } = {}) {
  const transcript = history
    .map(m => `${m.role === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.text}`)
    .join('\n\n');

  const res = await generate({
    contents: [{
      role: 'user',
      parts: [{
        text: `FACT SHEET (includes the hidden fact and the good answer — you may use both to score):\n\n${factSheetText}\n\n`
          + `${terminated ? 'NOTE: this interview was TERMINATED early. The candidate never reached a conclusion.\n\n' : ''}`
          + `TRANSCRIPT:\n\n${transcript}`,
      }],
    }],
    config: {
      systemInstruction: SCORE_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: SCORE_SCHEMA,
    },
  }, { label: 'Scoring', onRetry });

  try {
    return validateScore(JSON.parse(res.text || 'null'), { terminated });
  } catch {
    return null;
  }
}
