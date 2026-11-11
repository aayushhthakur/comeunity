// Pure scoring helpers for Estimation Arena — kept separate from the component
// so they can be unit-tested/bundled standalone, same pattern as caseLeakage.js.
import { normalizeTokens } from './reasoningMatch';

// Split a combined assumptions+calculation textarea dump into discrete lines a
// candidate intended as separate reasoning steps: newlines, semicolons, and
// leading bullet/number markers all count as separators.
export function splitAssumptionLines(text) {
  if (!text) return [];
  return text
    .split(/[\n;]+/)
    .map(s => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}

// expectedAssumptions with a fallback for legacy items that only have a
// `methodology` string array (same shape-derivation pattern as Case's
// getExpectedBranches falling back to benchmarkBranches).
export function getExpectedAssumptions(item) {
  if (Array.isArray(item.expectedAssumptions) && item.expectedAssumptions.length) {
    return item.expectedAssumptions;
  }
  return (item.methodology || [])
    .filter(Boolean)
    .map(m => ({ canonical: m, aliases: [], keywords: normalizeTokens(m) }));
}

// Nearest-edge distance scoring against a [low, high] benchmark range — in
// range scores full marks; distance is measured from whichever edge is
// closer, not the midpoint, so a guess just outside a wide range isn't
// punished as if it missed the center. Falls back to the legacy point-value
// 2x/3x tiers when the item predates benchmarkRange (no synthetic range is
// fabricated).
export function numberScore(userVal, item) {
  if (!Number.isFinite(userVal) || userVal <= 0) return 0;

  const range = Array.isArray(item.benchmarkRange) && item.benchmarkRange.length === 2
    ? item.benchmarkRange
    : null;

  if (range) {
    const [lo, hi] = range;
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 0;
    if (userVal >= lo && userVal <= hi) return 1;
    const nearest = userVal < lo ? lo : hi;
    if (nearest <= 0) return 0;
    const ratio = Math.max(userVal, nearest) / Math.min(userVal, nearest);
    if (ratio <= 2) return 0.6;
    if (ratio <= 3) return 0.3;
    return 0;
  }

  const benchmark = item.benchmarkValue;
  if (!benchmark) return 0;
  const ratio = userVal / benchmark;
  if (ratio >= 0.5 && ratio <= 2) return 1;
  if (ratio >= 0.33 && ratio <= 3) return 0.6;
  return 0;
}

export function numberTierLabel(score) {
  if (score >= 1) return 'excellent';
  if (score >= 0.6) return 'pass';
  if (score >= 0.3) return 'weak';
  return 'miss';
}

export function formatCompact(n) {
  if (typeof n !== 'number' || !isFinite(n)) return String(n);
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

// Display string for the benchmark — a range when one exists, else whatever
// display string the legacy shape already carries.
export function formatBenchmarkDisplay(item) {
  if (Array.isArray(item.benchmarkRange) && item.benchmarkRange.length === 2) {
    const [lo, hi] = item.benchmarkRange;
    return `${formatCompact(lo)} – ${formatCompact(hi)}${item.benchmarkUnit ? ` ${item.benchmarkUnit}` : ''}`;
  }
  return item.benchmarkAnswer;
}
