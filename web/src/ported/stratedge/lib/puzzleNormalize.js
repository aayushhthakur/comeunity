// Puzzle normalization/validation — pulled out of StrategicLogicPuzzles.jsx so
// the logic can be unit-tested/bundled standalone (same pattern as
// caseLeakage.js and estimationScoring.js).

export const TYPE_COLORS = {
  A: '#1FC1A1',
  B: '#997BE0',
  C: '#E5A22E',
  D: '#5C8FE0',
};

export const TYPE_LABELS = {
  A: 'Competitive Strategy',
  B: 'Logic Grid',
  C: 'Game Theory',
  D: 'Pattern Recognition',
};

const OPTION_IDS = ['A', 'B', 'C', 'D', 'E', 'F'];

// Every puzzle, regardless of origin (Groq or static), ends up with a
// workedSolution — either the model's own steps or a single-step fallback
// synthesized from the flat explanation, so the reveal screen never has to
// special-case an older/simpler item. Never rejects a puzzle for lacking one.
export function ensureWorkedSolution(p) {
  let workedSolution = Array.isArray(p.workedSolution)
    ? p.workedSolution
        .filter(s => s && typeof s === 'object' && (s.step || s.detail))
        .map(s => ({ step: String(s.step || ''), detail: String(s.detail || ''), math: s.math ? String(s.math) : '' }))
    : [];
  if (!workedSolution.length && p.explanation) {
    workedSolution = [{ step: 'Reasoning', detail: p.explanation, math: '' }];
  }
  const whyWrong = Array.isArray(p.whyWrong)
    ? p.whyWrong.filter(w => w && typeof w === 'object' && w.option && w.why)
    : [];
  return { ...p, workedSolution, whyWrong, keyPrinciple: p.keyPrinciple || null };
}

// Normalize a Groq puzzle to the static shape — or return null if it's unusable.
// LLM output drifts: options may arrive as strings/objects, correct as "B) text".
// A single malformed puzzle used to crash the whole page (options.map on undefined).
export function normalizeGroqPuzzle(p) {
  if (!p || typeof p !== 'object' || !p.scenario) return null;

  // Coerce options into [{id, text}]
  let options = p.options;
  if (options && !Array.isArray(options) && typeof options === 'object') {
    options = Object.entries(options).map(([id, text]) => ({ id, text }));
  }
  if (!Array.isArray(options)) return null;
  options = options
    .map((o, i) => {
      if (typeof o === 'string') {
        const m = /^([A-F])[).:\-]\s*(.+)$/.exec(o.trim());
        return m ? { id: m[1], text: m[2] } : { id: OPTION_IDS[i], text: o.trim() };
      }
      if (o && typeof o === 'object' && o.text) return { id: String(o.id || OPTION_IDS[i]).toUpperCase(), text: String(o.text) };
      return null;
    })
    .filter(Boolean);
  if (options.length < 2) return null;

  // Normalize the correct answer to a bare option id ("B) text" → "B")
  const rawCorrect = String(p.correctAnswer || p.correct || '').trim();
  const correctAnswer = (/^[A-F]/i.exec(rawCorrect)?.[0] || '').toUpperCase();
  if (!options.some(o => o.id === correctAnswer)) return null;

  return ensureWorkedSolution({
    ...p,
    options,
    correctAnswer,
    explanation: typeof p.explanation === 'string' ? p.explanation : '',
    typeLabel: p.typeLabel || p.framework || 'Strategy',
    type: TYPE_COLORS[p.type] ? p.type : 'A',
  });
}
