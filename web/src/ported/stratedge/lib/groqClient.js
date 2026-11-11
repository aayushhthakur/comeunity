// ComeUnity port stub — the StratEdge original held personal data or a
// personal-tooling bridge that is out of scope for ComeUnity. Export names are
// kept so the ported components compile and run unchanged in Phase 0.
// LLM calls move server-side (server/src/llm.ts) so no key ever reaches the
// browser. Until the arena is wired to the API, every call returns its fallback.
export const GROQ_MODEL = 'server-side';
export async function generateJSON({ fallback = null } = {}) {
  return typeof fallback === 'function' ? fallback() : fallback;
}
const offline = () => Promise.reject(new Error('LLM is server-side in ComeUnity'));
export default { chat: { completions: { create: offline } } };
