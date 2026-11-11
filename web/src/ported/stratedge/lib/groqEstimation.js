import groq from './groqClient';
import { getWeeklyCachedContent, setWeeklyCachedContent } from './weeklyContentCache';
import { themeContext, skillTagInstruction } from '../data/theme';
import { generateGroundedPool, buildCardBlock } from './groundedGeneration';

function stripFence(raw) {
  return raw.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim();
}

// Shared estimation rules — a range beats a point (real benchmarks are never
// exact), and the assumption steps are the thing actually being graded.
const ESTIMATION_RULES = `
ESTIMATION RULES (non-negotiable):
- "benchmarkRange" must be a realistic [low, high] numeric range for the true answer, not a single point — width should reflect genuine real-world uncertainty (typically 1.5-3x low to high).
- "benchmarkAsOf" is the year this range is accurate as of.
- Populate "expectedAssumptions": 4-6 MECE assumption/driver steps a strong candidate must state to structure this estimate (e.g. population, penetration rate, frequency, price point). Each has "canonical" (the step name), "aliases" (common alternative phrasings a candidate might legitimately use), and "keywords" (discriminating terms only — omit generic words like "market" or "estimate").
- "expectedPath" is whichever structuring approach — "Top-down" or "Bottom-up" — is more natural for this specific question.
- "commonPitfall" names the single most common reasoning mistake solvers make on this question (e.g. confusing household count with population, ignoring replacement cycle, double-counting a segment).`;

const SCHEMA_TEMPLATE = `{
  "id": "groq_est_w_N",
  "title": "Short title",
  "question": "Full question",
  "difficulty": "Easy" | "Medium" | "Hard",
  "hint": "One structural hint",
  "benchmarkRange": [4000000000, 6000000000],
  "benchmarkUnit": "USD",
  "benchmarkAsOf": 2024,
  "expectedAssumptions": [
    { "canonical": "Step name", "aliases": ["alt phrasing 1", "alt phrasing 2"], "keywords": ["term1", "term2"] }
  ],
  "expectedPath": "Top-down" | "Bottom-up",
  "commonPitfall": "one sentence on the most common reasoning mistake here",
  "explanation": "Step-by-step approach",
  "skills": ["estimation"]
}`;

const GROUNDED_SYSTEM = `You are a market sizing coach for MBB consulting interviews, building questions grounded in specific source material the user has already read and approved.
FACT-CHECKING RULES: Every question must be answerable from the cited card plus standard consulting assumptions. Never state a figure as fact unless it appears in the card's numbers. Figures the solver is expected to DERIVE (not given as fact) are not cited — only numbers you assert as true, sourced from the card, belong in citedNumbers.
${ESTIMATION_RULES}`;

// ── Grounded: one batched call, question i built from card i (positional) ────
async function callGroqBatchEstimation(cards, diffText) {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: GROUNDED_SYSTEM },
      {
        role: 'user',
        content: `Generate exactly ${cards.length} unique ${diffText}-difficulty market sizing questions — question i MUST be built from card i below (positional, in order). Do not swap cards between questions.

SOURCE MATERIAL — build each question from exactly one card below.
${buildCardBlock(cards)}

Return this exact JSON shape for each (plus source_id/citedNumbers/theme_tag):
${SCHEMA_TEMPLATE.replace('"skills": ["estimation"]', '"skills": ["estimation"],\n  "source_id": "card_xxx (the exact id of the card this question is built from)",\n  "citedNumbers": [<numeric values from the card taken as fact>],\n  "theme_tag": "mbb|aipm|firms (the card\'s theme)"')}

${skillTagInstruction()}
Return a JSON array of ${cards.length} only, in card order. No markdown.`,
      },
    ],
    temperature: 0.7,
  });
  return JSON.parse(stripFence(completion.choices[0]?.message?.content?.trim() || '[]'));
}

async function callGroqRetryEstimation(card, reason, diffText) {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: GROUNDED_SYSTEM },
      {
        role: 'user',
        content: `Your previous attempt was rejected: "${reason}". Regenerate ONE ${diffText}-difficulty market sizing question using card ${card.id} below, citing only figures present in it.

${buildCardBlock([card])}

Return exactly one JSON object, same shape as before with source_id="${card.id}" and theme_tag="${card.theme_tag}". No markdown, no array wrapper.`,
      },
    ],
    temperature: 0.7,
  });
  return JSON.parse(stripFence(completion.choices[0]?.message?.content?.trim() || '{}'));
}

// ── Post-processing shared by both paths ────────────────────────────────────
// - benchmarkAnswer/benchmarkValue kept populated as the range midpoint so the
//   existing normalizer and any already-cached weeks keep working unchanged.
// - benchmarkBasis is never trusted from the model: forced deterministically,
//   same pattern as realCase.verified in groqCaseScenarios — "grounded" only
//   when the item is hard-grounded, "recall" (model recall, indicative only)
//   otherwise.
function finalizeEstimationItem(item, isGrounded) {
  const out = { ...item };
  if (Array.isArray(out.benchmarkRange) && out.benchmarkRange.length === 2) {
    const [lo, hi] = out.benchmarkRange;
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      out.benchmarkAnswer = (lo + hi) / 2;
    }
  }
  out.benchmarkBasis = isGrounded ? 'grounded' : 'recall';
  if (!out.expectedPath && out.approach) out.expectedPath = out.approach;
  return out;
}

export async function fetchWeeklyEstimationQuestions(difficulty = 'Mixed') {
  const cacheKey = `estimation_${difficulty}`;
  const cached = getWeeklyCachedContent(cacheKey);
  if (cached) return cached;

  const diffText = difficulty === 'Mixed' ? 'a mix of Easy, Medium, and Hard' : difficulty;

  // Hard grounding: ground on approved ingest source cards when enough exist.
  // Falls through silently to the ungrounded path below if the card store is
  // thin, offline, or the grounded call fails for any reason.
  try {
    const { grounded } = await generateGroundedPool({
      n: 10,
      weights: { mbb: 6, aipm: 3, firms: 1 },
      gameType: 'estimation',
      callGroqBatch: (cards) => callGroqBatchEstimation(cards, diffText),
      callGroqRetry: (card, reason) => callGroqRetryEstimation(card, reason, diffText),
    });
    if (grounded && grounded.length >= 3) {
      const finalized = grounded.map(item => finalizeEstimationItem(item, true));
      setWeeklyCachedContent(cacheKey, finalized);
      return finalized;
    }
  } catch (e) {
    console.warn('groqEstimation grounded generation failed, falling back to ungrounded:', e);
  }

  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [
        {
          role: 'system',
          content: `You are a market sizing coach for MBB consulting interviews. FACT-CHECKING RULES: All benchmark ranges must be realistic and defensible. Use current markets (AI, EV, sustainability, healthcare, etc.). Verify each benchmark range is within realistic bounds for that market. Assumptions must be industry-standard.
${ESTIMATION_RULES}`,
        },
        {
          role: 'user',
          content: `Generate 10 unique ${diffText}-difficulty market sizing / guesstimate questions for this week.

${themeContext()}
6 of the 10 should be classic MBB-style market-sizing questions, 3 of the 10 should be AI-product markets specifically (e.g. an enterprise GenAI copilot's market, daily AI inference calls in a region, addressable market for an AI PM tool), and 1 of the 10 may reference a Big-4/Tier-2 consulting firm context.

Return this exact JSON shape for each (plus theme_tag):
${SCHEMA_TEMPLATE.replace('"skills": ["estimation"]', '"skills": ["estimation"],\n  "theme_tag": "mbb|aipm|firms"')}

${skillTagInstruction()} Return a JSON array of 10 only. No markdown.`,
        },
      ],
      temperature: 0.8,
    });

    const raw = completion.choices[0]?.message?.content?.trim();
    const data = JSON.parse(stripFence(raw)).map(item => finalizeEstimationItem(item, false));
    setWeeklyCachedContent(cacheKey, data);
    return data;
  } catch (e) {
    console.warn('groqEstimation fetch failed:', e);
    return null;
  }
}

export { fetchWeeklyEstimationQuestions as fetchEstimationQuestions };
