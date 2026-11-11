// ─────────────────────────────────────────────────────────────────────────────
// Fact sheets — the territory, not the path.
//
// WHY THIS EXISTS. v1 handed the whole casebook PDF to the model on EVERY turn
// and asked it to be an interviewer. That has four failure modes, all of which
// showed up in practice:
//
//   1. Self-contradiction. Re-reading a 200-page PDF each turn, the model
//      answers "costs are up 25%" on turn 4 and "up 30%" on turn 9. Nothing
//      holds it to its own earlier answers.
//   2. Hidden-fact leakage. There is no named crux, so "the candidate seems
//      stuck" is enough for the model to volunteer the answer — which destroys
//      the only thing the case was measuring.
//   3. No level-of-detail discipline. "Tell me about costs" gets the full
//      breakdown, because the PDF has the breakdown and nothing says withhold it.
//   4. Cost. A 5-20MB PDF re-read ten times per interview.
//
// The fix is the skill's core mechanic (docs/case-interviewer/SKILL.md): convert
// the case ONCE into a structured fact sheet, then run the interview off that.
// The PDF is touched exactly twice per case — extraction, and the post-hoc
// comparison — instead of once per turn.
//
// The fact sheet is INTERNAL. It is never rendered. Showing it to the candidate
// is showing them the answers; the skill is explicit that a candidate who has
// seen the fact sheet cannot have a scored case.
// ─────────────────────────────────────────────────────────────────────────────

import { generate, pickCase } from './caseSimulator';

export const FACT_TAGS = [
  'scope', 'objective', 'revenue', 'cost',
  'customer', 'competitor', 'quant', 'hidden', 'trap',
];

export const CASE_TYPES = [
  'Profitability', 'Market Entry', 'Pricing', 'Growth', 'M&A-DD', 'Unconventional',
];

export const RIGOUR = ['Easy', 'Moderate', 'Challenging'];

/**
 * Mirrors references/fact-sheet-template.md field for field. Where the template
 * writes free text (ASSUME-IF-ASKED, DEAD ENDS) this uses arrays of pairs, so
 * the interviewer can look a value up rather than re-parsing prose mid-turn.
 */
export const FACT_SHEET_SCHEMA = {
  type: 'object',
  properties: {
    caseTitle: { type: 'string' },
    type: { type: 'string', enum: CASE_TYPES },
    rigour: { type: 'string', enum: RIGOUR },
    industry: { type: 'string' },
    source: { type: 'string' },

    // Read verbatim to the candidate. 2-3 sentences: client, situation, ask.
    opening: { type: 'string' },

    facts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },                  // F1, F2, …
          tag: { type: 'string', enum: FACT_TAGS },
          text: { type: 'string' },                // as the interviewer would say it
          unlocksOn: { type: 'string' },           // the KIND of question that earns it
          detailLevels: { type: 'string' },        // '' when the fact has no layers
        },
        required: ['id', 'tag', 'text', 'unlocksOn'],
      },
    },

    hiddenId: { type: 'string' },                  // the crux — never volunteered
    trapIds: { type: 'array', items: { type: 'string' } },
    quant: { type: 'string' },                     // expected calculation + correct answer

    assumeIfAsked: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          value: { type: 'string' },
        },
        required: ['item', 'value'],
      },
    },

    deadEnds: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          branch: { type: 'string' },
          why: { type: 'string' },                 // flat / no data / not the issue
        },
        required: ['branch', 'why'],
      },
    },

    goodAnswer: { type: 'string' },                // debrief only — never shown live
    transcriptPath: { type: 'string' },            // '' when the case has no dialogue

    // True when the source case was linear and we ADDED a hidden fact per the
    // skill's "When the transcript has no hidden fact" rule. Surfaced in the
    // debrief so the candidate knows the case was harder than the book's.
    hiddenSynthesised: { type: 'boolean' },
  },
  required: [
    'caseTitle', 'type', 'rigour', 'opening', 'facts',
    'hiddenId', 'quant', 'goodAnswer', 'hiddenSynthesised',
  ],
};

export const EXTRACT_SYSTEM = `You convert one case from the attached casebook into a FACT SHEET.

A transcript is a PATH through a case. A fact sheet is the TERRITORY. The candidate will not ask questions in the transcript's order, so the fact sheet must let any sensible question earn the fact it targets, in any order, phrased any way.

IDs. Number the facts F1, F2, F3 … in the order you list them. Nothing else.

FACTS. Every fact the case establishes becomes one atomic entry with a tag and an unlock condition.
- Tag exactly one fact 'hidden'. Tag any assumption a weak candidate makes without checking as 'trap'.

unlocksOn — THE FIELD THAT MOST OFTEN COMES BACK WRONG.
It must describe a CATEGORY of question, so that any phrasing with that intent unlocks the fact. It must NOT be the literal question the transcript's candidate happened to ask. Copying the transcript's wording re-encodes the path and destroys the order-independence this whole format exists for.
  WRONG: "Who is the client?"
  RIGHT: "any question about the client, what they do, their scale or footprint"
  WRONG: "Should I analyze revenues or costs?"
  RIGHT: "any question about which side of the P&L the problem sits on, or about scope"
  WRONG: "What is the capacity utilization?"
  RIGHT: "any question about utilisation, throughput, or how hard the plants are run"
Every unlocksOn must begin with "any question about". No entry may end in a question mark.

detailLevels — REQUIRED wherever a fact has layers; empty string ONLY for genuinely atomic facts.
A fact has layers whenever it has a total and a breakdown, a figure and its drivers, or a claim and its reasons. Say what each layer costs:
  "total on a general costs question; the per-head breakdown only on 'which costs' or a request to decompose"
Cost, revenue and quant facts almost always have layers. If you are returning an empty detailLevels for one of those, look again.

ASSUME-IF-ASKED — a VALUE, never a description of absence.
The interviewer reads these aloud as "Assume X". So the value field must be a concrete figure or fact that can be handed over.
  WRONG: "Details on specific cost increases are not provided unless requested."
  WRONG: "The client's market share is not provided."
  RIGHT: "Market share: assume 12%, stable over the period"
  RIGHT: "Average selling price: assume ₹85 per bottle, flat"
If the case genuinely should not have the item (a competitor's internal costs), leave it OUT of this list entirely — the interviewer already knows to say "we don't have that". Never write an entry whose value is a sentence about the case not specifying something.

THE HIDDEN FACT is the case's crux: the single piece of information that, once known, makes the recommendation obvious. Its unlock condition must require DECOMPOSITION — if "tell me about costs" would reveal it, the condition is too broad and you must tighten it. A good candidate should have to ask one level down.

IF THE CASE HAS NO NATURAL CRUX (the source is linear and gives everything away on request), CREATE ONE: take the most important fact and require one extra level of decomposition to unlock it. Set hiddenSynthesised=true. The case is now harder than the book's version, which is correct — the book's version is too easy.

DEAD ENDS are branches that are flat, have no data, or are not the issue. The interviewer nudges once if the candidate goes deep here.

ASSUME-IF-ASKED holds reasonable values for things the case does not specify, so the interviewer can hand one over rather than stalling. Each one handed costs the candidate points, so do not pad this list.

GOOD ANSWER is the 2-3 line recommendation a strong candidate reaches. Debrief only.

TRANSCRIPT PATH: if the source case contains an actual interviewer/candidate dialogue, summarise how the book's candidate got there in three lines. If it does not, return an empty string — do NOT invent a path.

Write facts as the interviewer would SAY them: short, flat, no hedging.`;

/**
 * Convert the selected case into a fact sheet. One call, once per case.
 *
 * @param file       Files API handle for the casebook
 * @param caseTitle  the case chosen by the pick step
 */
export async function extractFactSheet(file, caseTitle, { onRetry } = {}) {
  const res = await generate({
    contents: [{
      role: 'user',
      parts: [
        { fileData: { fileUri: file.uri, mimeType: file.mimeType } },
        { text: `Convert this case into a fact sheet: "${caseTitle}"` },
      ],
    }],
    config: {
      systemInstruction: EXTRACT_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: FACT_SHEET_SCHEMA,
    },
  }, { label: 'Building the fact sheet', onRetry });

  try {
    return validateFactSheet(JSON.parse(res.text || 'null'));
  } catch {
    return null;
  }
}

/**
 * A fact sheet with no hidden fact is not usable — the crux is what the whole
 * interview is scored against. Returning null here is correct: the caller
 * re-extracts or surfaces the failure. It must never fall back to running the
 * case without a crux, because that case silently cannot be scored on Analyse.
 */
export function validateFactSheet(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const facts = (raw.facts ?? [])
    .filter(f => f && typeof f.id === 'string' && typeof f.text === 'string')
    .map(f => ({
      id: f.id,
      tag: FACT_TAGS.includes(f.tag) ? f.tag : 'scope',
      text: f.text,
      unlocksOn: typeof f.unlocksOn === 'string' ? f.unlocksOn : '',
      detailLevels: typeof f.detailLevels === 'string' ? f.detailLevels : '',
    }));

  if (!facts.length) return null;

  const hiddenId = typeof raw.hiddenId === 'string' ? raw.hiddenId : null;
  if (!hiddenId || !facts.some(f => f.id === hiddenId)) return null;

  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');

  return {
    caseTitle: str(raw.caseTitle) || 'Untitled case',
    type: CASE_TYPES.includes(raw.type) ? raw.type : 'Profitability',
    rigour: RIGOUR.includes(raw.rigour) ? raw.rigour : 'Moderate',
    industry: str(raw.industry),
    source: str(raw.source),
    opening: str(raw.opening),
    facts,
    hiddenId,
    trapIds: (raw.trapIds ?? []).filter(id => facts.some(f => f.id === id)),
    quant: str(raw.quant),
    assumeIfAsked: (raw.assumeIfAsked ?? [])
      .filter(a => a && typeof a.item === 'string' && typeof a.value === 'string'),
    deadEnds: (raw.deadEnds ?? [])
      .filter(d => d && typeof d.branch === 'string'),
    goodAnswer: str(raw.goodAnswer),
    transcriptPath: str(raw.transcriptPath),
    hiddenSynthesised: raw.hiddenSynthesised === true,
  };
}

/**
 * Render the fact sheet for the interviewer's system prompt.
 *
 * Deliberately the template's own text layout rather than raw JSON: the model
 * was trained on documents shaped like this, and the UNLOCKS ON / DETAIL lines
 * read as instructions when indented under their fact. JSON reads as data to be
 * summarised, which is the opposite of what we want.
 *
 * GOOD ANSWER and TRANSCRIPT PATH are omitted — they are debrief material, and
 * an interviewer that can see the model answer leaks it.
 */
export function factSheetForPrompt(fs) {
  if (!fs) return '';
  const lines = [];

  lines.push(`CASE:     ${fs.caseTitle}`);
  lines.push(`TYPE:     ${fs.type}    RIGOUR: ${fs.rigour}${fs.industry ? `    INDUSTRY: ${fs.industry}` : ''}`);
  lines.push('');
  lines.push('FACTS:');
  for (const f of fs.facts) {
    lines.push(`  ${f.id} [${f.tag}]  ${f.text}`);
    lines.push(`      UNLOCKS ON: ${f.unlocksOn}`);
    if (f.detailLevels) lines.push(`      DETAIL LEVELS: ${f.detailLevels}`);
  }
  lines.push('');
  lines.push(`HIDDEN:   ${fs.hiddenId} — never volunteer. Only on a question that specifically targets it.`);
  if (fs.trapIds.length) lines.push(`TRAPS:    ${fs.trapIds.join(', ')} — reveal only when asked; note if never asked.`);
  if (fs.quant) lines.push(`QUANT:    ${fs.quant}`);

  if (fs.assumeIfAsked.length) {
    lines.push('ASSUME-IF-ASKED (each one handed is logged against the candidate):');
    for (const a of fs.assumeIfAsked) lines.push(`  ${a.item}: ${a.value}`);
  }
  if (fs.deadEnds.length) {
    lines.push('DEAD ENDS (nudge once if they go deep here, then let them):');
    for (const d of fs.deadEnds) lines.push(`  ${d.branch} — ${d.why}`);
  }

  return lines.join('\n');
}

/** The crux fact itself — needed by scoring and the debrief, never by the UI. */
export function hiddenFact(fs) {
  return fs?.facts.find(f => f.id === fs.hiddenId) ?? null;
}

/**
 * The full sheet, for the POST-HOC scorer only.
 *
 * Adds what factSheetForPrompt withholds: GOOD ANSWER and TRANSCRIPT PATH. The
 * live interviewer must never see these — an interviewer holding the model
 * answer leaks it — but the scorer needs them, and that difference is precisely
 * what lets it judge "found the crux" as an observable rather than a guess.
 */
export function factSheetForScoring(fs) {
  if (!fs) return '';
  const parts = [factSheetForPrompt(fs)];
  const hidden = hiddenFact(fs);
  if (hidden) parts.push(`\nHIDDEN FACT IN FULL:\n  ${hidden.id} — ${hidden.text}\n  Earned by: ${hidden.unlocksOn}`);
  if (fs.goodAnswer) parts.push(`\nGOOD ANSWER (what a strong candidate reaches):\n  ${fs.goodAnswer}`);
  if (fs.transcriptPath) {
    parts.push(
      `\nTRANSCRIPT PATH — ONE path, not THE path. Never score similarity to it:\n  ${fs.transcriptPath}`,
    );
  }
  if (fs.hiddenSynthesised) {
    parts.push('\nNOTE: this case had no natural crux, so one was added. It is harder than the book\'s version.');
  }
  return parts.join('\n');
}

/**
 * Open a case: pick one, then convert it. Two calls where v1 made one.
 *
 * The extra call buys the whole rest of the design — a closed fact sheet the
 * interview runs against — and it is paid once per case, not once per turn, so
 * a ten-turn interview is now CHEAPER than v1 despite the extra step.
 *
 * onStage reports which half is running: picking a case and converting it feel
 * like one long wait otherwise, and the Case Room already had a hang complaint.
 */
export async function openCase(file, { avoidTitle, onRetry, onStage } = {}) {
  onStage?.('picking');
  const title = await pickCase(file, { avoidTitle, onRetry });
  if (!title) throw new Error('Could not identify a case in this casebook. Try a different book, or re-upload this one.');

  onStage?.('extracting');
  const factSheet = await extractFactSheet(file, title, { onRetry });
  if (!factSheet) {
    throw new Error(
      `Could not build a usable fact sheet for "${title}". The case may be too thin, ` +
      `or missing a crux. Press start again to draw a different case.`,
    );
  }

  return factSheet;
}
