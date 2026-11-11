import { generateJSON } from './groqClient';

// Every judged result must have integer 1-5 scores for exactly the rubric's
// own keys, and non-empty feedback arrays — a judge that returns a well-formed
// but empty/lazy response is exactly as useless as one that fails outright,
// so both are rejected the same way (caller falls back to the heuristic).
function isValidJudgeResult(result, rubricKeys) {
  if (!result || typeof result !== 'object') return false;
  if (!result.scores || typeof result.scores !== 'object') return false;
  const scoreKeys = Object.keys(result.scores);
  if (scoreKeys.length !== rubricKeys.length) return false;
  if (!rubricKeys.every(k => scoreKeys.includes(k))) return false;
  if (!rubricKeys.every(k => Number.isInteger(result.scores[k]) && result.scores[k] >= 1 && result.scores[k] <= 5)) return false;
  if (!Array.isArray(result.didRight) || !result.didRight.length) return false;
  if (!Array.isArray(result.missed) || !result.missed.length) return false;
  if (!Array.isArray(result.addNext) || !result.addNext.length) return false;
  if (typeof result.improved !== 'string' || !result.improved.trim()) return false;
  return true;
}

// Judges a user's prompt against a challenge's rubric via the shared Groq
// helper. Returns null on ANY failure (timeout, malformed JSON, schema
// mismatch, lazy/empty feedback) — the caller is expected to fall back to the
// local heuristic autoScore and badge the result as such. Never throws.
export async function judgePrompt({ challenge, rubric, modelAnswer, userPrompt }) {
  const rubricKeys = Object.keys(rubric || {});
  if (!rubricKeys.length || !userPrompt || !userPrompt.trim()) return null;

  const rubricDesc = rubricKeys
    .map(k => `- ${k} (max ${rubric[k]?.max ?? 5}): ${rubric[k]?.description || ''}`)
    .join('\n');

  const system = `You are an expert prompt engineering coach for MBB consulting professionals, grading a user's prompt attempt against a rubric.
Score strictly and specifically — never give full marks reflexively. Point at exact phrases or omissions in the user's actual prompt; never give generic advice that could apply to any prompt.`;

  const user = `TASK THE PROMPT MUST SOLVE:
${challenge?.task || challenge?.challenge || ''}

RUBRIC:
${rubricDesc}

EXPERT MODEL PROMPT (reference only — reason about the user's actual prompt, do not just describe the model prompt):
${modelAnswer || ''}

USER'S PROMPT:
${userPrompt}

Return this exact JSON shape:
{
  "scores": { ${rubricKeys.map(k => `"${k}": <integer 1-5>`).join(', ')} },
  "didRight": ["1-2 specific things the user's prompt did well"],
  "missed": ["1-3 specific things the user's prompt is missing, tied to the rubric"],
  "addNext": ["1-3 concrete, actionable additions the user should make next time"],
  "improved": "A rewrite of the USER'S OWN prompt (not the model answer) that fixes the gaps above while preserving their original intent and structure"
}
No markdown, no extra text.`;

  const result = await generateJSON({ system, user, temperature: 0.3, timeoutMs: 20000 });
  if (!isValidJudgeResult(result, rubricKeys)) return null;
  return result;
}
