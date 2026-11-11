import groq from './groqClient';
import { getWeeklyCachedContent, setWeeklyCachedContent } from './weeklyContentCache';
import { themeContext, skillTagInstruction } from '../data/theme';
import { generateGroundedPool, buildCardBlock } from './groundedGeneration';

function stripFence(raw) {
  return raw.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim();
}

// Shared diagnostic rules — the scenario must describe symptoms, never name the
// diagnosis, and the distractor frameworks must be genuinely competitive.
const DIAGNOSTIC_RULES = `
DIAGNOSTIC RULES (non-negotiable):
- Describe SYMPTOMS, never the DIAGNOSIS. The scenario must not contain the correct framework's name, nor its distinctive vocabulary used as a label for the problem. Write what the client observes — falling numbers, a competitor move, a failed launch — not what kind of analysis it needs.
- At least two of the three framework options must be genuinely defensible on a partial reading of the scenario. A reader who has not thought carefully should be able to make a plausible wrong choice.
- Populate "whyNotOthers": one sentence per OTHER framework option (not the correct one) on why it fails here — this is real discrimination, not filler.
- Populate "expectedBranches": 4-5 MECE first-level issue-tree branches a strong candidate would produce. Each has "canonical" (the branch name), "aliases" (common alternative phrasings a candidate might legitimately use), and "keywords" (discriminating terms only — omit generic words like "business" or "analysis").
- Where the scenario is modeled on a real, documented company situation, populate "realCase" ({"company","year","situation"}). Never invent a company-year pairing you are not confident about — omit the "realCase" field entirely instead. A good fictional composite scenario is fine and should omit "realCase".`;

const SCHEMA_TEMPLATE = `{
  "id": "groq_case_w_N",
  "title": "Short scenario title",
  "scenario": "A 3-4 sentence business situation describing the client, problem, and context — symptoms only, per the diagnostic rules above",
  "difficulty": "Easy" | "Medium" | "Hard",
  "frameworks": ["Framework A", "Framework B", "Framework C"],
  "correctFramework": "Framework A",
  "frameworkExplanation": "2 sentences explaining why this framework is correct for this situation",
  "whyNotOthers": [
    { "framework": "Framework B", "why": "one sentence on why this fails here" },
    { "framework": "Framework C", "why": "one sentence on why this fails here" }
  ],
  "expectedBranches": [
    { "canonical": "Branch name", "aliases": ["alt phrasing 1", "alt phrasing 2"], "keywords": ["term1", "term2"] }
  ],
  "realCase": { "company": "Netflix", "year": 2011, "situation": "one sentence" },
  "skills": ["structuring"]
}`;

// ── Hard-grounded path ───────────────────────────────────────────────────────
const GROUNDED_SYSTEM = `You are an MBB consulting interview coach generating case framework scenarios grounded in specific source material the user has already read and approved.
FACT-CHECKING RULES: Every scenario must be grounded in realistic business situations. All correct answers must be objectively defensible with clear consulting logic. Every question must be answerable from the cited card plus standard consulting assumptions. Never state a figure as fact unless it appears in the card's numbers. Figures the solver is expected to DERIVE (not given as fact) are not cited — only numbers you assert as true, sourced from the card, belong in citedNumbers.
${DIAGNOSTIC_RULES}`;

async function callGroqBatchCase(cards, diffText) {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: GROUNDED_SYSTEM },
      {
        role: 'user',
        content: `Generate exactly ${cards.length} unique ${diffText}-difficulty case interview framework scenarios — scenario i MUST be built from card i below (positional, in order). Do not swap cards between scenarios.

SOURCE MATERIAL — build each scenario from exactly one card below.
${buildCardBlock(cards)}

For each scenario return this exact JSON shape (plus source_id/citedNumbers/theme_tag):
${SCHEMA_TEMPLATE.replace('"skills": ["structuring"]', '"skills": ["structuring"],\n  "source_id": "card_xxx (the exact id of the card this scenario is built from)",\n  "citedNumbers": [<numeric values from the card taken as fact in the scenario>],\n  "theme_tag": "mbb|aipm|firms (the card\'s theme)"')}

${skillTagInstruction()}
Frameworks must be real consulting frameworks: Profitability Framework, Market Entry, M&A Due Diligence, Growth Strategy, Competitive Response, Pricing Strategy, Operations Improvement, Cost Reduction, Customer Segmentation, AI Product Strategy, etc.

Return a JSON array of ${cards.length} scenarios only, in card order. No markdown, no extra text.`,
      },
    ],
    temperature: 0.7,
  });
  return JSON.parse(stripFence(completion.choices[0]?.message?.content?.trim() || '[]'));
}

async function callGroqRetryCase(card, reason, diffText) {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: GROUNDED_SYSTEM },
      {
        role: 'user',
        content: `Your previous attempt was rejected: "${reason}". Regenerate ONE ${diffText}-difficulty case scenario using card ${card.id} below, citing only figures present in it.

${buildCardBlock([card])}

Return exactly one JSON object, same shape as before with source_id="${card.id}" and theme_tag="${card.theme_tag}". No markdown, no array wrapper.`,
      },
    ],
    temperature: 0.7,
  });
  return JSON.parse(stripFence(completion.choices[0]?.message?.content?.trim() || '{}'));
}

// ── Post-processing shared by both paths ────────────────────────────────────
// - benchmarkBranches kept populated from expectedBranches for back-compat with
//   cached weeks / the static seed data (which only know benchmarkBranches).
// - realCase.verified is never trusted from the model: forced deterministically.
//   True only when the item is hard-grounded AND it actually populated a
//   company+year (the closest code-checkable proxy for "the card corroborates
//   it" — an ungrounded item can never claim verified, regardless of what it says).
function finalizeCaseItem(item, isGrounded) {
  const out = { ...item };
  if (Array.isArray(out.expectedBranches) && out.expectedBranches.length) {
    out.benchmarkBranches = out.expectedBranches.map(b => b.canonical).filter(Boolean);
  }
  if (out.realCase && typeof out.realCase === 'object') {
    out.realCase = {
      ...out.realCase,
      verified: !!(isGrounded && out.realCase.company && out.realCase.year),
    };
  }
  return out;
}

export async function fetchWeeklyCaseScenarios(difficulty = 'Mixed') {
  const cacheKey = `case_${difficulty}`;
  const cached = getWeeklyCachedContent(cacheKey);
  if (cached) return cached;

  const diffText = difficulty === 'Mixed' ? 'a mix of Easy, Medium, and Hard' : difficulty;

  // Hard grounding first; falls through to the ungrounded path on any thinness/failure.
  try {
    const { grounded } = await generateGroundedPool({
      n: 10,
      weights: { mbb: 6, aipm: 3, firms: 1 },
      gameType: 'case',
      callGroqBatch: (cards) => callGroqBatchCase(cards, diffText),
      callGroqRetry: (card, reason) => callGroqRetryCase(card, reason, diffText),
    });
    if (grounded && grounded.length >= 3) {
      const finalized = grounded.map(item => finalizeCaseItem(item, true));
      setWeeklyCachedContent(cacheKey, finalized);
      return finalized;
    }
  } catch (e) {
    console.warn('groqCaseScenarios grounded generation failed, falling back to ungrounded:', e);
  }

  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [
        {
          role: 'system',
          content: `You are an MBB consulting interview coach generating case framework practice scenarios.
FACT-CHECKING RULES: Every scenario must be grounded in realistic business situations. All correct answers must be objectively defensible with clear consulting logic. Frameworks cited must be real and correctly applied. Before finalizing each scenario, verify: (1) the correct framework is unambiguous, (2) the expected issue-tree branches are MECE, (3) the explanation cites real principles. Only include scenarios where you are 100% confident.
${DIAGNOSTIC_RULES}`,
        },
        {
          role: 'user',
          content: `Generate 10 unique ${diffText}-difficulty case interview framework scenarios for this week.

${themeContext()}
6 of the 10 should be classic MBB business cases, 3 of the 10 should center on AI/GenAI product strategy (e.g. an AI feature's profitability, a GenAI product's market entry, AI go-to-market), and 1 of the 10 should reference a Big-4/Tier-2 firm context.

For each scenario return this exact JSON shape (plus theme_tag):
${SCHEMA_TEMPLATE.replace('"skills": ["structuring"]', '"skills": ["structuring"],\n  "theme_tag": "mbb|aipm|firms"')}

${skillTagInstruction()}
Frameworks must be real consulting frameworks: Profitability Framework, Market Entry, M&A Due Diligence, Growth Strategy, Competitive Response, Pricing Strategy, Operations Improvement, Cost Reduction, Customer Segmentation, AI Product Strategy, etc.

Return a JSON array of 10 scenarios only. No markdown, no extra text.`,
        },
      ],
      temperature: 0.8,
    });

    const raw = completion.choices[0]?.message?.content?.trim();
    const data = JSON.parse(stripFence(raw)).map(item => finalizeCaseItem(item, false));
    setWeeklyCachedContent(cacheKey, data);
    return data;
  } catch (e) {
    console.warn('groqCaseScenarios fetch failed:', e);
    return null;
  }
}
