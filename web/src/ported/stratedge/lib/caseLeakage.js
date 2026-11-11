// Serve-time leakage validator for Case Framework Blitz. Deterministic, runs at
// session start, no API call — modeled on the existing puzzle normalizer.
//
// A scenario "leaks" the answer if its correct framework's own distinctive
// vocabulary appears in the scenario/title text, turning framework
// identification into keyword-spotting instead of diagnosis.

// 'market' is filtered too — "Market Entry" must gate on its distinctive term
// ("entry"), not the generic-in-context "market" (present in nearly any case).
const GENERIC = new Set([
  'strategy', 'framework', 'analysis', 'business', 'company', 'client', 'model', 'product',
  'due', 'diligence', 'improvement', 'reduction', 'response', 'competitive', 'customer', 'market',
]);

function distinctiveTokens(frameworkName) {
  return String(frameworkName || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter(t => !GENERIC.has(t) && t.length >= 3);
}

/**
 * @returns true if the scenario leaks correctFramework's distinctive vocabulary.
 * Checks the SCENARIO TEXT ONLY — the title is never shown to the player (the
 * game deliberately hides it: "NOT the title — title reveals the answer"), so
 * a title that happens to name the framework is invisible and must not gate.
 * Frameworks that reduce to zero distinctive tokens after filtering generic
 * business words (e.g. "AI Product Strategy" → just "ai", too weak to gate on)
 * are non-checkable and always pass through.
 */
export function hasFrameworkLeak(scenario, _title, correctFramework) {
  const tokens = distinctiveTokens(correctFramework);
  if (tokens.length === 0) return false; // non-checkable — let it through

  const haystack = String(scenario || '').toLowerCase();
  return tokens.some(t => new RegExp(`\\b${t}\\b`, 'i').test(haystack));
}

/** Filter a pool down to non-leaking items, dropping (and logging) leaks. */
export function excludeLeaking(pool) {
  const kept = [];
  for (const item of pool || []) {
    if (hasFrameworkLeak(item.scenario, item.title, item.correctFramework)) {
      console.warn(`[caseLeakage] dropped leaking scenario "${item.title || item.id}" — framework "${item.correctFramework}" named in its own text`);
      continue;
    }
    kept.push(item);
  }
  return kept;
}
