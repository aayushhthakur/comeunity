// Class attendance — derived entirely from the timetable + schedule overrides.
// Rule (per user's spec): a class still present in the day's effective schedule
// counts as ATTENDED; a class deleted via "Edit Classes" counts as MISSED.
// End-of-day counting: only days strictly before today are finalized.
// Exam days and holidays are excluded — they are not class days.

import {
  EXAM_DAYS, HOLIDAYS, SESSION_TOTALS, TERM_START as SCHEDULE_START, TERM_END as SCHEDULE_END,
  plannedClassesFor, loadScheduleOverrides,
} from '../data/timetable';

export const TERM_START = SCHEDULE_START;
export const TERM_END = SCHEDULE_END;
export const ATTENDANCE_THRESHOLD = 80; // mandatory attendance (%)
export const TOTAL_SESSIONS = 20;       // default sessions per subject (LCM runs 10 — see SESSION_TOTALS)

// Scheduled sessions per subject, straight from the Term-V timetable.
export { SESSION_TOTALS };

/** Sessions scheduled for a subject across the term. */
export const sessionsFor = (subject) => SESSION_TOTALS[subject] ?? TOTAL_SESSIONS;

/** Misses a subject can afford and still clear the threshold. */
export const missBudgetFor = (subject) => {
  const total = sessionsFor(subject);
  return total - Math.ceil((ATTENDANCE_THRESHOLD / 100) * total);
};

// Ground-truth snapshot. Term-V starts fresh on 2026-08-27, so the baseline is
// the day before term start with every subject at zero; derived counting takes
// over from day one.
export const ATTENDANCE_BASELINE = {
  asOf: '2026-08-26',
  perSubject: Object.fromEntries(
    Object.keys(SESSION_TOTALS).map(s => [s, { attended: 0, planned: 0 }]),
  ),
};

const dateKeyOf = (d) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

// Counts SESSIONS, not slots: a session that runs across two slots is listed
// once per slot in the timetable but must only count once towards attendance.
// User-added slots carry no session number, so each one counts on its own.
function countBySubject(classes) {
  const m = {};
  const seen = new Set();
  const list = classes || [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const key = c.session != null ? `${c.subject}#${c.session}` : `${c.subject}@${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    m[c.subject] = (m[c.subject] || 0) + 1;
  }
  return m;
}

const sessionCount = (classes) =>
  Object.values(countBySubject(classes)).reduce((a, b) => a + b, 0);

/**
 * Per-subject attendance from term start through YESTERDAY (end-of-day rule).
 * planned = max(template, effective) per subject per day — an added (rescheduled)
 * class raises planned too; a deleted class stays planned but not attended.
 */
export function computeAttendance(now = new Date()) {
  const overrides = loadScheduleOverrides();

  // Resume derived counting the day AFTER the verified baseline snapshot.
  const dayAfterBaseline = new Date(`${ATTENDANCE_BASELINE.asOf}T12:00:00`);
  dayAfterBaseline.setDate(dayAfterBaseline.getDate() + 1);
  const start = dayAfterBaseline;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(12, 0, 0, 0);
  const termEnd = new Date(`${TERM_END}T12:00:00`);
  const end = yesterday < termEnd ? yesterday : termEnd;

  // Seed with the verified snapshot (all subjects at zero at term start)
  const perSubject = {};
  let attendedTotal = 0, plannedTotal = 0, classDays = 0;
  for (const [s, v] of Object.entries(ATTENDANCE_BASELINE.perSubject)) {
    perSubject[s] = { attended: v.attended, planned: v.planned };
    attendedTotal += v.attended;
    plannedTotal += v.planned;
  }

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = dateKeyOf(d);
    if (EXAM_DAYS[key] || HOLIDAYS[key]) continue; // not class days

    const template = plannedClassesFor(d);
    const override = overrides[key]; // undefined = untouched day
    const effective = override !== undefined ? override : template;
    if (!template.length && !effective.length) continue;

    const t = countBySubject(template);
    const e = countBySubject(effective);
    const subjects = new Set([...Object.keys(t), ...Object.keys(e)]);
    let dayHadClasses = false;

    for (const s of subjects) {
      const planned = Math.max(t[s] || 0, e[s] || 0);
      const attended = e[s] || 0;
      if (!planned) continue;
      dayHadClasses = true;
      perSubject[s] = perSubject[s] || { attended: 0, planned: 0 };
      perSubject[s].attended += attended;
      perSubject[s].planned += planned;
      attendedTotal += attended;
      plannedTotal += planned;
    }
    if (dayHadClasses) classDays += 1;
  }

  // Today's provisional count (finalizes at midnight — deletions still possible)
  const todayKey = dateKeyOf(now);
  let todayClasses = 0;
  if (!EXAM_DAYS[todayKey] && !HOLIDAYS[todayKey]) {
    const ov = overrides[todayKey];
    todayClasses = sessionCount(ov !== undefined ? ov : plannedClassesFor(now));
  }

  return {
    perSubject,
    attendedTotal,
    plannedTotal,
    overallPct: plannedTotal ? Math.round((attendedTotal / plannedTotal) * 100) : 100,
    classDays,
    computedThrough: dateKeyOf(end),
    todayClasses,
  };
}
