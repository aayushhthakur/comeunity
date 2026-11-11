// Reconciles Groq's prompt-challenge shape with the static data shape before
// the two pools are merged — same defensive pattern as the estimation/puzzle
// normalizers. Groq is asked to emit the static shape directly (rubric as
// {description,max}, modelPrompt, commonMistakes) but this never trusts that
// compliance; a model that drifts to the old flat-number rubric or
// modelAnswer/expertTips naming is still coerced, never dropped.
export function normalizeGroqPromptChallenge(p) {
  if (!p || typeof p !== 'object') return null;
  const task = p.task || p.challenge;
  if (!task) return null;

  const rawRubric = p.rubric;
  if (!rawRubric || typeof rawRubric !== 'object') return null;
  const rubric = {};
  Object.entries(rawRubric).forEach(([key, val]) => {
    if (val && typeof val === 'object' && Number.isFinite(val.max)) {
      rubric[key] = { description: typeof val.description === 'string' ? val.description : `${key} quality`, max: val.max };
    } else if (Number.isFinite(val)) {
      rubric[key] = { description: `${key} quality`, max: val };
    }
  });
  if (!Object.keys(rubric).length) return null;

  return {
    ...p,
    task,
    rubric,
    modelPrompt: typeof p.modelPrompt === 'string' && p.modelPrompt
      ? p.modelPrompt
      : (typeof p.modelAnswer === 'string' ? p.modelAnswer : ''),
    commonMistakes: Array.isArray(p.commonMistakes)
      ? p.commonMistakes
      : (Array.isArray(p.expertTips) ? p.expertTips : []),
  };
}
