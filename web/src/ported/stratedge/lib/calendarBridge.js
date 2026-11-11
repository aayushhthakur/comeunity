// ComeUnity port stub — the StratEdge original held personal data or a
// personal-tooling bridge that is out of scope for ComeUnity. Export names are
// kept so the ported components compile and run unchanged in Phase 0.
export const SCHEDULE_KEY = 'se_calendar_schedule';
export function applyMutations() { return { applied: 0 }; }
export async function syncCalendar() { return { ok: false, reason: 'not-in-scope' }; }
export function getCalendarStatus() { return {}; }
export function getCalendarSchedule() { return { blocks: [], syncedAt: null }; }
export function blocksForDate() { return []; }
