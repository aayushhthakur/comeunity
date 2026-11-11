// Generic fuzzy matcher for grading free-text reasoning against expected
// elements — issue-tree branches (Case), later assumption steps (Estimation).
// No game-specific logic lives here.
//
// Expected element shape, as emitted by generation:
//   { canonical: "Price per unit", aliases: ["unit price","ASP"], keywords: ["price","unit","asp"] }

const STOPWORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'for', 'to', 'and', 'or', 'is', 'are', 'was', 'were',
  'be', 'by', 'with', 'this', 'that', 'these', 'those', 'it', 'its', 'as', 'at', 'from',
  'than', 'then', 'into', 'via', 'per', 'vs',
]);

// Crude singularizer — good enough for business-vocabulary tokens, deliberately
// conservative (never strips a bare "ss" ending like "business").
function singularize(word) {
  if (word.length <= 3) return word;
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (/(ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('ss')) return word;
  if (word.endsWith('s')) return word.slice(0, -1);
  return word;
}

// Common interchangeable business-vocabulary groups — collapsed to one
// representative token so e.g. "user needs", "consumer needs" and "customer
// needs" are recognized as the same branch, not three different ones. This is
// generic English/business synonymy, not per-scenario data, so it belongs here
// in the shared matcher rather than in any one game's generation prompt — it
// also covers the fallback path (cached weeks / static seed data) where
// expectedBranches has no `aliases` at all.
const SYNONYM_GROUPS = [
  ['user', 'consumer', 'customer', 'client'],
  ['revenue', 'sales', 'turnover', 'topline'],
  ['cost', 'expense', 'spend', 'spending'],
  ['price', 'pricing'],
  ['volume', 'quantity', 'unit'],
  ['profit', 'margin', 'profitability'],
  ['growth', 'expansion'],
  ['competitor', 'rival'],
  ['need', 'requirement', 'demand'],
  ['market', 'marketplace'],
  ['channel', 'distribution'],
  ['supplier', 'vendor'],
];
const SYNONYM_MAP = new Map();
for (const group of SYNONYM_GROUPS) {
  const rep = group[0];
  for (const w of group) SYNONYM_MAP.set(w, rep);
}
function canonicalize(token) {
  return SYNONYM_MAP.get(token) || token;
}

export function normalizeTokens(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter(t => !STOPWORDS.has(t))
    .map(singularize)
    .map(canonicalize)
    .filter(Boolean);
}

function joinedTokens(str) {
  return normalizeTokens(str).join(' ');
}

/**
 * Score one user text against one expected element, 0..1.
 *   1. Exact normalized match with canonical or any alias → 1.0.
 *   2. Otherwise token-overlap on keywords: |user ∩ keywords| / |keywords|,
 *      +0.15 bonus if any alias token appears in the user text.
 *   3. Clamped to [0,1].
 */
export function elementScore(userText, expected) {
  const userJoined = joinedTokens(userText);
  if (!userJoined) return 0;
  const userSet = new Set(userJoined.split(' '));

  if (userJoined === joinedTokens(expected.canonical || '')) return 1.0;
  for (const alias of expected.aliases || []) {
    if (userJoined === joinedTokens(alias)) return 1.0;
  }

  const kwTokens = new Set();
  for (const k of expected.keywords || []) for (const t of normalizeTokens(k)) kwTokens.add(t);
  if (kwTokens.size === 0) for (const t of normalizeTokens(expected.canonical || '')) kwTokens.add(t);

  let overlap = 0;
  for (const t of kwTokens) if (userSet.has(t)) overlap++;
  let score = kwTokens.size ? overlap / kwTokens.size : 0;

  const aliasTokens = new Set();
  for (const alias of expected.aliases || []) for (const t of normalizeTokens(alias)) aliasTokens.add(t);
  if ([...aliasTokens].some(t => userSet.has(t))) score += 0.15;

  return Math.max(0, Math.min(1, score));
}

const NEAR_DUP_THRESHOLD = 0.8;

/**
 * Match free-text user entries against expected reasoning elements.
 *
 * Anti-padding guard (applied per entry, before matching — rejected entries
 * contribute nothing and land in `unmatched`):
 *   - fewer than 2 meaningful tokens after stopword removal
 *   - near-duplicate of an earlier, still-live entry (elementScore ≥ 0.8)
 *   - no alphabetic run of length ≥ 3
 *
 * Assignment is greedy and one-to-one: every (candidate, expected) pair is
 * scored, sorted descending, and assigned highest-first — neither side reused.
 * Only pairs clearing `threshold` are assigned.
 *
 * `duplicates` is distinct from the anti-padding near-duplicate guard: it
 * flags a candidate that passed the padding guard (so it isn't a verbatim
 * restatement) but whose best-scoring expected element was already claimed by
 * a different, higher-scoring candidate — a genuine MECE overlap, not noise.
 */
// An exact hit against some expected element's canonical/alias is proof of
// genuine signal regardless of length — exempts the ≥2-token guard so a
// legitimately terse, exact answer (e.g. "ASP") is never punished for brevity.
function hasExactHit(text, expected) {
  const j = joinedTokens(text);
  if (!j) return false;
  return expected.some(el =>
    j === joinedTokens(el.canonical || '') || (el.aliases || []).some(a => j === joinedTokens(a)));
}

export function matchElements(userTexts, expectedElements, { threshold = 0.4 } = {}) {
  const texts = userTexts || [];
  const expected = expectedElements || [];
  const rejected = new Set();

  texts.forEach((text, i) => {
    if (rejected.has(i)) return;
    if (normalizeTokens(text).length < 2 && !hasExactHit(text, expected)) { rejected.add(i); return; }
    if (!/[a-zA-Z]{3,}/.test(String(text || ''))) { rejected.add(i); return; }
  });
  for (let i = 0; i < texts.length; i++) {
    if (rejected.has(i)) continue;
    for (let j = i + 1; j < texts.length; j++) {
      if (rejected.has(j)) continue;
      const sim = elementScore(texts[j], { canonical: texts[i], aliases: [], keywords: normalizeTokens(texts[i]) });
      if (sim >= NEAR_DUP_THRESHOLD) rejected.add(j);
    }
  }

  const candidates = texts.map((_, i) => i).filter(i => !rejected.has(i));

  // Full score matrix for live candidates, sorted descending.
  const triples = [];
  for (const ci of candidates) {
    for (let ei = 0; ei < expected.length; ei++) {
      triples.push({ ci, ei, score: elementScore(texts[ci], expected[ei]) });
    }
  }
  triples.sort((a, b) => b.score - a.score);

  const usedCandidates = new Set();
  const usedExpected = new Set();
  const matches = [];
  for (const t of triples) {
    if (t.score < threshold) break; // sorted desc — nothing further qualifies
    if (usedCandidates.has(t.ci) || usedExpected.has(t.ei)) continue;
    usedCandidates.add(t.ci);
    usedExpected.add(t.ei);
    matches.push({ userIdx: t.ci, expectedIdx: t.ei, score: t.score });
  }

  const missed = expected.map((_, ei) => ei).filter(ei => !usedExpected.has(ei));

  const duplicates = [];
  const unmatched = [...rejected];
  for (const ci of candidates) {
    if (usedCandidates.has(ci)) continue;
    const best = triples.filter(t => t.ci === ci).sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= threshold && usedExpected.has(best.ei)) {
      duplicates.push(ci);
    } else {
      unmatched.push(ci);
    }
  }

  return {
    matches,
    missed,
    unmatched,
    duplicates,
    coverage: expected.length ? matches.length / expected.length : 0,
  };
}
