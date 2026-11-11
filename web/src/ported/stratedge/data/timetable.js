// ComeUnity port stub — the StratEdge original held personal data or a
// personal-tooling bridge that is out of scope for ComeUnity. Export names are
// kept so the ported components compile and run unchanged in Phase 0.
import tokens from "../design/tokens";
export const SLOT_TIMES = {};
export const TERM_LABEL = "Term";
export const TERM_START = "2026-01-01";
export const TERM_END = "2026-12-31";
export const LECTURE_HALL = "";
export const SUBJECT_META = {};
export const SESSION_TOTALS = {};
export const TERM_SCHEDULE = {};
export function plannedClassesFor(date = new Date()) {
  return TERM_SCHEDULE[toDateKey(date)] || [];
}
export const EXAM_DAYS = {};
export const HOLIDAYS = {};
export const CAMPUS_EVENTS = {};
export const TAPER_WINDOWS = [];
void tokens;

// localStorage key for per-date user overrides
export const SCHEDULE_OVERRIDES_KEY = 'comeunity_schedule_overrides';

// --- Helpers ---

export function toDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

export function getDayName(date = new Date()) {
  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][date.getDay()];
}

// Returns saved per-date overrides from localStorage
export function loadScheduleOverrides() {
  try {
    const raw = localStorage.getItem(SCHEDULE_OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveScheduleOverrides(overrides) {
  try {
    localStorage.setItem(SCHEDULE_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {}
}

// Returns the class slots for a given date.
// Priority: user override > official term schedule
export function getClassesForDate(date = new Date()) {
  const dateKey = toDateKey(date);
  const overrides = loadScheduleOverrides();
  if (overrides[dateKey]) return overrides[dateKey];
  return plannedClassesFor(date);
}

export function isExamDay(date = new Date()) {
  return !!EXAM_DAYS[toDateKey(date)];
}

export function isHoliday(date = new Date()) {
  return !!HOLIDAYS[toDateKey(date)];
}

export function getCampusEvent(date = new Date()) {
  return CAMPUS_EVENTS[toDateKey(date)] || null;
}

// A day the programme has blocked out — immersion, Samvaad, Sanrakshan.
// Registration day still carries a class, so it is not counted here.
export function isBlockedOutDay(date = new Date()) {
  const ev = CAMPUS_EVENTS[toDateKey(date)];
  return !!ev && ev !== 'Registration';
}

export function isTaperWeek(date = new Date()) {
  const key = toDateKey(date);
  return TAPER_WINDOWS.some(w => key >= w.start && key <= w.end);
}

export function getExamMeta(date = new Date()) {
  return EXAM_DAYS[toDateKey(date)] || null;
}

export function getTaperMeta(date = new Date()) {
  return TAPER_WINDOWS.find(w => {
    const key = toDateKey(date);
    return key >= w.start && key <= w.end;
  }) || null;
}

const daysBetween = (aKey, bKey) =>
  Math.round((new Date(bKey + 'T00:00:00') - new Date(aKey + 'T00:00:00')) / 86400000);

// Auto-derive taper: the 7 days leading up to (and including) any exam day.
// Returns { examKey, daysUntil, label, type } for the nearest qualifying exam, else null.
export function getAutoTaper(date = new Date(), windowDays = 7) {
  const key = toDateKey(date);
  const examKeys = Object.keys(EXAM_DAYS).sort();
  let best = null;
  for (const ek of examKeys) {
    const diff = daysBetween(key, ek);
    if (diff >= 0 && diff <= windowDays) {
      if (!best || diff < best.daysUntil) {
        best = { examKey: ek, daysUntil: diff, label: EXAM_DAYS[ek].label.replace(/ Day \d+$/, ''), type: EXAM_DAYS[ek].type };
      }
    }
  }
  return best;
}

// Combined taper signal — auto window takes priority (it carries a countdown),
// falls back to any manually-defined TAPER_WINDOWS.
export function getEffectiveTaper(date = new Date()) {
  const auto = getAutoTaper(date);
  if (auto) return { ...auto, source: 'auto' };
  const manual = getTaperMeta(date);
  if (manual) return { label: manual.label, type: manual.type, daysUntil: null, source: 'manual' };
  return null;
}
