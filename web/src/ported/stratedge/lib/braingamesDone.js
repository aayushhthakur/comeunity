// Done-store for Brain Games: problems answered CORRECTLY are recorded here by a
// stable content hash, then excluded from generation and serving forever.
// Standalone localStorage key (not in stratedge_state).

import { problemHash, canonicalProblemText } from './contentHash';
import { GAME_DEFAULT_SKILLS, SKILL_KEYS } from '../data/theme';

const KEY = 'se_braingames_done';

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.items) return s;
  } catch {}
  return { version: 1, items: {} };
}

function save(store) {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {}
}

export function isProblemDone(game, problem) {
  return !!load().items[problemHash(game, problem)];
}

// Filter a list down to problems NOT yet correctly answered.
export function excludeDone(game, list) {
  const items = load().items;
  return (list || []).filter(p => !items[problemHash(game, p)]);
}

// Record a correctly-answered problem so it never reappears.
export function markProblemCorrect(game, problem, extra = {}) {
  const store = load();
  const hash = problemHash(game, problem);
  if (store.items[hash]) return; // already recorded
  // Skill tags: use Groq-provided tags if valid, else the game's default skills.
  const tagged = Array.isArray(problem.skills) ? problem.skills.filter(s => SKILL_KEYS.includes(s)) : [];
  const skills = tagged.length ? tagged : (GAME_DEFAULT_SKILLS[game] || []);
  store.items[hash] = {
    hash,
    game,
    title: problem.title || '',
    snippet: canonicalProblemText(game, problem).slice(0, 140),
    difficulty: problem.difficulty || '',
    source: String(problem.id || '').startsWith('groq') ? 'groq' : 'static',
    skills,
    doneAt: Date.now(),
    ...extra,
  };
  save(store);
}

export function getDoneItems(game) {
  const arr = Object.values(load().items);
  return (game ? arr.filter(i => i.game === game) : arr).sort((a, b) => b.doneAt - a.doneAt);
}

export function getDoneCount(game) {
  return getDoneItems(game).length;
}

// Count of correctly-mastered problems per skill key — drives the readiness radar.
export function getSkillReadiness() {
  const counts = {};
  Object.values(load().items).forEach(it => {
    (it.skills || []).forEach(s => { counts[s] = (counts[s] || 0) + 1; });
  });
  return counts;
}

// Items completed within the current calendar week (for the weekly dashboard).
export function getDoneThisWeek() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay()); // Sunday
  const t0 = start.getTime();
  return Object.values(load().items).filter(it => it.doneAt >= t0);
}
