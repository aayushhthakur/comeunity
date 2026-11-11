// Groundedness audit — verifies a Groq-generated item genuinely traces back to
// the source card it claims to. Hard-grounded generators (estimation, case) run
// every item through this before it's admitted to the pool.
//
// Checked in order; first failure wins:
//   1. source_id resolves to a card in the sampled set
//   2. theme_tag equals the card's theme_tag
//   3. every citedNumbers value matches a card number within 1% relative tolerance
//   4. citedNumbers is non-empty when the card has numbers
//   5. (estimation items only, detected structurally by the benchmarkAnswer field)
//      benchmarkAnswer is a finite number > 0

function withinTolerance(value, target) {
  if (target === 0) return value === 0;
  return Math.abs(value - target) / Math.abs(target) <= 0.01;
}

export function auditGrounded(item, card) {
  // 1. source_id resolves to a card in the sampled set
  if (!card || !item || item.source_id !== card.id) {
    return { ok: false, reason: 'unknown source_id' };
  }

  // 2. theme_tag equals the card's theme_tag
  if (item.theme_tag !== card.theme_tag) {
    return { ok: false, reason: 'theme mismatch' };
  }

  const cited = Array.isArray(item.citedNumbers) ? item.citedNumbers : [];
  const cardNumbers = Array.isArray(card.numbers) ? card.numbers : [];

  // 3. every cited value matches some card number within 1% relative tolerance
  for (const v of cited) {
    const matches = cardNumbers.some(n => withinTolerance(v, n.value));
    if (!matches) return { ok: false, reason: `cited figure ${v} not in source` };
  }

  // 4. citedNumbers non-empty when the card has numbers
  if (cardNumbers.length > 0 && cited.length === 0) {
    return { ok: false, reason: 'claims no source figures' };
  }

  // 5. estimation-only: item structurally carries benchmarkAnswer
  if (Object.prototype.hasOwnProperty.call(item, 'benchmarkAnswer')) {
    const b = item.benchmarkAnswer;
    if (typeof b !== 'number' || !Number.isFinite(b) || b <= 0) {
      return { ok: false, reason: 'invalid benchmark' };
    }
  }

  return { ok: true };
}
