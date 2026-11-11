// ComeUnity port stub — the StratEdge original held personal data or a
// personal-tooling bridge that is out of scope for ComeUnity. Export names are
// kept so the ported components compile and run unchanged in Phase 0.
// ComeUnity never ingests third-party casebooks: cases come from the ComeUnity
// question bank (generic lake) instead. The library is always empty.
export function newId() { return Math.random().toString(36).slice(2); }
export async function listCasebooks() { return []; }
export async function addCasebook() { throw new Error('Casebook upload is disabled in ComeUnity'); }
export const getCasebookRecord = async () => null;
export async function deleteCasebook() {}
export async function renameCasebook() {}
export const getActiveCasebookId = async () => null;
export const setActiveCasebookId = async () => {};
export async function getActiveCasebook() { return null; }
export async function saveCasebookHandle() {}
export async function clearCasebookHandle() {}
