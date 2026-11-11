// ─────────────────────────────────────────────────────────────────────────────
// Sprint backlog engine — derives "what I missed" from existing completion
// state (no manual logging), scores it with simplified WSJF, and commits a
// capacity-aware 2-week sprint from the timetable. Board persists in
// localStorage under `se_sprint_board` (namespaced like the other se_* stores).
// ─────────────────────────────────────────────────────────────────────────────

import { roadmapData } from '../data/roadmap';
import { resources } from '../data/resources';
import { PRIORITIES, SKILLS } from '../data/theme';
import { plannedClassesFor, isExamDay, isHoliday, isBlockedOutDay, getAutoTaper, toDateKey } from '../data/timetable';
import { getSkillReadiness } from './braingamesDone';
import { getDoneResources } from './resourcesDone';

export const BOARD_KEY = 'se_sprint_board';
const BACKLOG_CAP = 40;

export const EFFORT_POINTS = { S: 1, M: 2, L: 3 };
export const EFFORT_HOURS = { S: 1, M: 2.5, L: 5 };
const SKILL_TARGET = 8; // mirrors the readiness radar target

// Routine items worth carrying into a sprint when repeatedly missed
// (habit items like showers/sleep are not sprint work).
const ROUTINE_STUDY_ITEMS = {
  af_games: { title: 'Brain Games Daily Challenge', effort: 'S', theme: 'mbb' },
  af_mbp: { title: 'MBB Prep — case practice / networking', effort: 'M', theme: 'mbb' },
  af_size: { title: 'Market Sizing Drill', effort: 'S', theme: 'mbb' },
  ev_read: { title: 'Reading Block (MQ / HBR / strategy)', effort: 'S', theme: 'mbb' },
  am_journal: { title: 'Strategy Journal (200+ words)', effort: 'S', theme: 'mbb' },
};

const themeWeight = (tag) => {
  const p = PRIORITIES.find(x => x.id === tag);
  return p ? p.weight * 10 : 2; // mbb 6 · aipm 3 · firms 1 · unknown 2
};

function loadAppState() {
  try { return JSON.parse(localStorage.getItem('stratedge_state') || 'null') || {}; } catch { return {}; }
}

// ── WSJF scoring ─────────────────────────────────────────────────────────────
// score = (theme_weight + time_criticality + staleness) / effort_points
//   theme_weight     0–6  from data/theme.js priorities (MBB > AI PM > firms)
//   time_criticality 0–5  exam proximity (auto-taper window), roadmap phase-end, due dates
//   staleness        0–5  missed_count (1 pt each, cap 3) + age in weeks (cap 2)
//   effort_points    S=1 M=2 L=3
export function scoreItem(item, now = new Date()) {
  const tw = themeWeight(item.theme_tag);

  let tc = 0;
  const taper = getAutoTaper(now);
  if (taper && (item.source === 'roadmap' || item.source === 'routine')) tc += Math.max(0, 3 - taper.daysUntil * 0.3);
  if (item.due_date) {
    const days = Math.ceil((new Date(item.due_date) - now) / 86400000);
    if (days <= 3) tc += 3; else if (days <= 7) tc += 2; else if (days <= 14) tc += 1;
  }
  if (item.phaseEndsInDays != null && item.phaseEndsInDays <= 14) tc += 2;
  tc = Math.min(5, tc);

  let st = Math.min(3, item.missed_count || 0);
  if (item.first_missed_date) {
    const weeks = Math.floor((now - new Date(item.first_missed_date)) / (7 * 86400000));
    st += Math.min(2, weeks * 0.5);
  }
  st = Math.min(5, st);

  const ep = EFFORT_POINTS[item.effort] || 2;
  const score = Math.round(((tw + tc + st) / ep) * 10) / 10;
  const why = `theme ${tw.toFixed(0)} + urgency ${tc.toFixed(1)} + staleness ${st.toFixed(1)} ÷ effort ${ep}`;
  return { ...item, score, why };
}

// ── Derivation: routine misses (past 7 engaged days) ─────────────────────────
function deriveRoutineItems(state, now) {
  const checked = state.routineChecked || {};
  const routineOff = state.routineOff || {};
  const missByItem = {};
  for (let i = 1; i <= 7; i++) {
    const d = new Date(now); d.setDate(d.getDate() - i);
    const dateStr = d.toDateString();
    const dateKey = toDateKey(d);
    if (routineOff[dateKey]) continue;
    const engaged = Object.keys(checked).some(k => k.startsWith(dateStr) && checked[k]);
    if (!engaged) continue; // day away from the app ≠ a skipped task
    for (const id of Object.keys(ROUTINE_STUDY_ITEMS)) {
      if (!checked[`${dateStr}_${id}`]) {
        missByItem[id] = missByItem[id] || { count: 0, first: dateStr };
        missByItem[id].count += 1;
        missByItem[id].first = dateStr; // iterating backwards → oldest engaged day wins
      }
    }
  }
  return Object.entries(missByItem)
    .filter(([, v]) => v.count >= 2) // one-off skips are noise
    .map(([id, v]) => ({
      id: `routine_${id}`,
      title: `Catch up: ${ROUTINE_STUDY_ITEMS[id].title} (missed ${v.count}× this week)`,
      source: 'routine',
      theme_tag: ROUTINE_STUDY_ITEMS[id].theme,
      effort: ROUTINE_STUDY_ITEMS[id].effort,
      missed_count: v.count,
      first_missed_date: new Date(v.first).toISOString().slice(0, 10),
      due_date: null,
    }));
}

// ── Derivation: roadmap tasks whose week has passed ──────────────────────────
function deriveRoadmapItems(state, now) {
  if (!state.startDate) return [];
  const start = new Date(state.startDate);
  const dayNumber = Math.floor((now - start) / 86400000) + 1;
  const checked = state.roadmapChecked || {};
  const items = [];
  for (const phase of roadmapData.phases) {
    const phaseEndDay = phase.id * 30;
    for (const week of phase.weeks) {
      const n = parseInt(week.id.replace('w', ''), 10);
      const endDay = n * 14; // w1 = days 1–14, w2 = 15–28, …
      if (dayNumber <= endDay) continue; // week not yet passed
      for (const task of week.tasks) {
        if (checked[task.id]) continue;
        const weeksLate = Math.floor((dayNumber - endDay) / 7) + 1;
        const t = task.text;
        const theme = /AI|PRD|GenAI|python|SQL|prompt|product|metric/i.test(t) ? 'aipm' : 'mbb';
        const effort = t.length > 90 ? 'L' : t.length > 45 ? 'M' : 'S';
        const firstMissed = new Date(start); firstMissed.setDate(firstMissed.getDate() + endDay);
        items.push({
          id: `roadmap_${task.id}`,
          title: t.length > 90 ? t.slice(0, 87) + '…' : t,
          source: 'roadmap',
          theme_tag: theme,
          effort,
          missed_count: Math.min(5, weeksLate),
          first_missed_date: firstMissed.toISOString().slice(0, 10),
          due_date: null,
          phaseEndsInDays: phaseEndDay - dayNumber,
        });
      }
    }
  }
  return items;
}

// ── Derivation: unread high-value resources ──────────────────────────────────
function deriveResourceItems(state) {
  const completed = new Set(state.completedResources || []);
  const done = new Set(getDoneResources().filter(d => d.source === 'static').map(d => d.ref));
  const themeFor = (cat) => cat === 'AI Product & Data' ? 'aipm' : (cat === 'Case Prep' || cat === 'Strategy & Business') ? 'mbb' : 'firms';
  const effortFor = (te) => /ongoing|hours\s*\/|\d+\s*h/i.test(te || '') ? 'M' : /week|course/i.test(te || '') ? 'L' : 'S';
  return resources
    .filter(r => (r.featured || r.rating === 5) && !completed.has(r.id) && !done.has(r.id))
    .map(r => ({
      id: `res_${r.id}`,
      title: `Read/complete: ${r.title}`,
      source: 'resource',
      theme_tag: themeFor(r.category),
      effort: effortFor(r.timeEstimate),
      missed_count: 0,
      first_missed_date: null,
      due_date: null,
    }));
}

// ── Derivation: weak brain-games skills ──────────────────────────────────────
function deriveBrainGamesItems() {
  const readiness = getSkillReadiness();
  return Object.entries(SKILLS)
    .map(([key, meta]) => ({ key, meta, count: readiness[key] || 0 }))
    .filter(s => s.count < SKILL_TARGET)
    .sort((a, b) => a.count - b.count)
    .slice(0, 2) // the two weakest only
    .map(s => ({
      id: `bg_${s.key}`,
      title: `Close the ${s.meta.label} gap — ${SKILL_TARGET - s.count} more correct solves to target`,
      source: 'braingames',
      theme_tag: ['productSense', 'creativity'].includes(s.key) ? 'aipm' : 'mbb',
      effort: 'S',
      missed_count: 0,
      first_missed_date: null,
      due_date: null,
    }));
}

export function deriveBacklog(now = new Date()) {
  const state = loadAppState();
  const all = [
    ...deriveRoutineItems(state, now),
    ...deriveRoadmapItems(state, now),
    ...deriveResourceItems(state),
    ...deriveBrainGamesItems(),
  ].map(i => scoreItem(i, now));
  all.sort((a, b) => b.score - a.score);
  return all.slice(0, BACKLOG_CAP);
}

// ── Capacity from the timetable ──────────────────────────────────────────────
// Per-day SPRINT-allocatable hours (i.e. the slice of study time available for
// backlog items on top of the fixed daily routine):
//   exam day            0 h
//   blocked-out day     0 h  (international immersion, Samvaad, Sanrakshan)
//   free day            3 h
//   class day           3 − 0.75 × classes  (min 0.5)
//   auto-taper window   ×0.5 (exam prep squeezes side-work)
export function sprintCapacityHours(startDate, days = 14) {
  const breakdown = [];
  let total = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(startDate); d.setDate(d.getDate() + i); d.setHours(12, 0, 0, 0);
    let h;
    if (isExamDay(d) || isBlockedOutDay(d)) h = 0;
    else {
      const classes = isHoliday(d) ? 0 : plannedClassesFor(d).length;
      h = Math.max(0.5, 3 - 0.75 * classes);
      if (getAutoTaper(d)) h *= 0.5;
    }
    total += h;
    breakdown.push({ date: toDateKey(d), classes: isExamDay(d) ? 'EXAM' : plannedClassesFor(d).length, hours: h });
  }
  return { total: Math.round(total * 10) / 10, breakdown };
}

// ── Sprint windows: Mon-start, 14 days, anchored to 2026-07-20 ───────────────
const SPRINT_EPOCH = new Date('2026-07-20T00:00:00');

export function currentSprintWindow(now = new Date()) {
  const idx = Math.max(0, Math.floor((now - SPRINT_EPOCH) / (14 * 86400000)));
  const start = new Date(SPRINT_EPOCH); start.setDate(start.getDate() + idx * 14); start.setHours(12, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 13); end.setHours(12, 0, 0, 0);
  const f = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return { idx, start, end, label: `${f(start)} – ${f(end)}`, startKey: toDateKey(start), endKey: toDateKey(end) };
}

// ── Board store ──────────────────────────────────────────────────────────────
const EMPTY_BOARD = { version: 1, items: {}, columns: { backlog: [], sprint: [], progress: [], done: [] }, sprint: null, history: [], dropped: [] };

export function loadBoard() {
  try {
    const b = JSON.parse(localStorage.getItem(BOARD_KEY) || 'null');
    if (b && b.columns) return b;
  } catch {}
  return JSON.parse(JSON.stringify(EMPTY_BOARD));
}

export function saveBoard(board) {
  try { localStorage.setItem(BOARD_KEY, JSON.stringify(board)); } catch {}
}

/** Re-derive the backlog and merge into the board, preserving user placements. */
export function syncBacklog(now = new Date()) {
  const board = loadBoard();
  const derived = deriveBacklog(now);
  const placed = new Set([...board.columns.sprint, ...board.columns.progress, ...board.columns.done]);
  const dropped = new Set(board.dropped || []);

  // Refresh item data (scores drift daily); keep manual items as-is
  for (const item of derived) {
    if (dropped.has(item.id)) continue;
    const prev = board.items[item.id];
    board.items[item.id] = prev ? { ...item, missed_count: Math.max(item.missed_count, prev.missed_count || 0) } : item;
  }
  // Backlog column = derived items not placed elsewhere + manual backlog items
  const manualBacklog = board.columns.backlog.filter(id => board.items[id]?.source === 'manual');
  board.columns.backlog = [
    ...derived.filter(i => !placed.has(i.id) && !dropped.has(i.id)).map(i => i.id),
    ...manualBacklog,
  ];
  // Purge derived items that vanished (completed at the source) unless placed
  for (const id of Object.keys(board.items)) {
    const stillDerived = derived.some(i => i.id === id);
    if (!stillDerived && board.items[id].source !== 'manual' && !placed.has(id)) delete board.items[id];
  }
  board.columns.backlog.sort((a, b) => (board.items[b]?.score || 0) - (board.items[a]?.score || 0));
  saveBoard(board);
  return board;
}

/** Capacity for the sprint: timetable-derived until ≥2 closed sprints, then rolling velocity. */
export function getSprintCapacity(window) {
  const board = loadBoard();
  const closed = (board.history || []).filter(h => h.velocityPts != null);
  if (closed.length >= 2) {
    const recent = closed.slice(-3);
    const avgPts = recent.reduce((s, h) => s + h.velocityPts, 0) / recent.length;
    return { hours: Math.round(avgPts * 2 * 10) / 10, source: 'velocity', note: `rolling avg of last ${recent.length} sprints (${avgPts.toFixed(1)} pts × 2h)` };
  }
  const cap = sprintCapacityHours(window.start);
  return { hours: cap.total, source: 'timetable', breakdown: cap.breakdown, note: 'derived from class schedule' };
}

/** Auto-commit ranked backlog items into the sprint until ~80% of capacity. */
export function generateSprint(now = new Date()) {
  const board = syncBacklog(now);
  const window = currentSprintWindow(now);
  const capacity = getSprintCapacity(window);
  const budget = capacity.hours * 0.8;

  // Return current sprint leftovers to backlog first (regeneration is idempotent)
  board.columns.backlog = [...board.columns.backlog, ...board.columns.sprint];
  board.columns.sprint = [];

  let committed = 0;
  const ranked = board.columns.backlog
    .map(id => board.items[id]).filter(Boolean)
    .sort((a, b) => (b.score || 0) - (a.score || 0));
  for (const item of ranked) {
    const hrs = EFFORT_HOURS[item.effort] || 2.5;
    if (committed + hrs > budget) continue; // skip, try smaller next
    board.columns.sprint.push(item.id);
    board.columns.backlog = board.columns.backlog.filter(id => id !== item.id);
    committed += hrs;
  }
  board.sprint = { ...window, committedAt: now.toISOString(), capacityHours: capacity.hours, committedHours: Math.round(committed * 10) / 10, capacitySource: capacity.source };
  saveBoard(board);
  return { board, capacity, committed: Math.round(committed * 10) / 10 };
}

export function committedHours(board) {
  return Math.round([...board.columns.sprint, ...board.columns.progress]
    .reduce((s, id) => s + (EFFORT_HOURS[board.items[id]?.effort] || 0), 0) * 10) / 10;
}

/** Close the sprint: archive Done, return leftovers with missed_count+1, record velocity. */
export function closeSprint(now = new Date()) {
  const board = loadBoard();
  if (!board.sprint) return board;
  const doneItems = board.columns.done.map(id => board.items[id]).filter(Boolean);
  const velocityPts = doneItems.reduce((s, i) => s + (EFFORT_POINTS[i.effort] || 0), 0);
  const leftovers = [...board.columns.sprint, ...board.columns.progress];
  const committedCount = leftovers.length + doneItems.length;

  board.history = [...(board.history || []), {
    ...board.sprint,
    closedAt: now.toISOString(),
    velocityPts,
    doneCount: doneItems.length,
    carryCount: leftovers.length,
    carryRate: committedCount ? Math.round((leftovers.length / committedCount) * 100) : 0,
    doneTitles: doneItems.map(i => i.title),
  }];

  for (const id of leftovers) {
    if (board.items[id]) {
      board.items[id].missed_count = (board.items[id].missed_count || 0) + 1;
      board.items[id].first_missed_date = board.items[id].first_missed_date || toDateKey(now);
    }
  }
  board.columns.backlog = [...board.columns.backlog, ...leftovers];
  for (const id of board.columns.done) delete board.items[id];
  board.columns.sprint = [];
  board.columns.progress = [];
  board.columns.done = [];
  board.sprint = null;
  saveBoard(board);
  return board;
}

export function needsKillOrCommit(item) {
  return (item?.missed_count || 0) >= 3;
}
