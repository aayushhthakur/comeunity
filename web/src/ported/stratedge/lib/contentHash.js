// Deterministic, non-crypto content hashing for the "done" stores.
// FNV-1a → base36. Stable across static seed data and Groq-generated items.

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function normalize(str) {
  return String(str || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Canonical text per game — the core problem statement, not its volatile id.
const CANON = {
  case: p => `${p.title || ''} ${p.scenario || ''}`,
  estimation: p => `${p.question || ''}`,
  puzzles: p => `${p.title || ''} ${p.scenario || ''}`,
  prompt: p => `${p.title || ''} ${p.task || p.challenge || ''}`,
  // Case Simulator: the case title plus the opening prompt identify a case
  // within a casebook. Truncated because the opening turn can run long and
  // only its head is stable across re-selections.
  casesim: p => `${p.title || ''} ${(p.scenario || '').slice(0, 400)}`,
};

const PREFIX = { case: 'case', estimation: 'est', puzzles: 'puz', prompt: 'prm', casesim: 'sim' };

export function canonicalProblemText(game, p) {
  const fn = CANON[game] || (x => JSON.stringify(x));
  return normalize(fn(p));
}

export function problemHash(game, p) {
  return `${PREFIX[game] || game}_${fnv1a(canonicalProblemText(game, p))}`;
}

export function resourceHash(url) {
  return `groq_${fnv1a(normalize(url))}`;
}
