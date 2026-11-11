// Spaced repetition for high-value completed problems (case frameworks first).
// Done items don't vanish forever — they resurface on an expanding schedule so
// frameworks stay sharp before placements.

import { getDoneItems } from './braingamesDone';

const KEY = 'se_review_schedule';
const DAY = 86400000;
const INTERVALS = [3, 7, 16, 35, 90]; // days between reviews, expanding

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }

// Case frameworks are the highest-value items to keep warm; puzzles second.
function reviewableItems() {
  return [...getDoneItems('case'), ...getDoneItems('puzzles')];
}

function dueAtFor(item, sched) {
  const s = sched[item.hash];
  const reps = s?.reps || 0;
  const base = s?.lastAt || item.doneAt;
  const interval = INTERVALS[Math.min(reps, INTERVALS.length - 1)];
  return { dueAt: base + interval * DAY, reps };
}

export function getDueReviews(now = Date.now()) {
  const sched = load();
  return reviewableItems()
    .map(it => ({ ...it, ...dueAtFor(it, sched) }))
    .filter(r => r.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function getUpcomingCount(now = Date.now()) {
  const sched = load();
  return reviewableItems().filter(it => dueAtFor(it, sched).dueAt > now).length;
}

export function markReviewed(hash) {
  const sched = load();
  const cur = sched[hash] || { reps: 0 };
  sched[hash] = { reps: (cur.reps || 0) + 1, lastAt: Date.now() };
  save(sched);
}
