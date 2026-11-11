// Manual + daily-staleness refresh for Brain Games problem pools.
// Clears the weekly Groq caches and regenerates them in one batch.

import { fetchWeeklyCaseScenarios } from './groqCaseScenarios';
import { fetchWeeklyEstimationQuestions } from './groqEstimation';
import { fetchWeeklyPuzzles } from './groqPuzzles';
import { fetchWeeklyPromptChallenges } from './groqPromptChallenges';

const REFRESH_KEY = 'se_braingames_last_refresh';

const WEEKLY_CACHE_KEYS = (difficulty) => [
  `groq_weekly_case_${difficulty}`,
  `groq_weekly_estimation_${difficulty}`,
  `groq_weekly_puzzles_${difficulty}`,
  `groq_weekly_prompt_${difficulty}`,
];

export function getLastRefresh() {
  return localStorage.getItem(REFRESH_KEY);
}

export function needsDailyRefresh() {
  const today = new Date().toISOString().slice(0, 10);
  return localStorage.getItem(REFRESH_KEY) !== today;
}

// Force-regenerate all four pools for a difficulty. One batched set of calls.
//
// Returns PER-GAME detail rather than a single boolean. The old version returned
// `results.every(...)` and the caller discarded it, so a run where every
// generator failed looked exactly like a successful one — you'd press Refresh,
// see no error, and then be told you'd "solved every available puzzle".
export async function refreshBrainGames(difficulty = 'Mixed') {
  WEEKLY_CACHE_KEYS(difficulty).forEach(k => { try { localStorage.removeItem(k); } catch {} });

  const jobs = [
    ['case', fetchWeeklyCaseScenarios],
    ['estimation', fetchWeeklyEstimationQuestions],
    ['puzzles', fetchWeeklyPuzzles],
    ['prompt', fetchWeeklyPromptChallenges],
  ];

  const settled = await Promise.allSettled(jobs.map(([, fn]) => fn(difficulty)));

  const games = settled.map((r, i) => {
    const game = jobs[i][0];
    if (r.status === 'rejected') {
      return { game, ok: false, count: 0, error: String(r.reason?.message ?? r.reason) };
    }
    const count = Array.isArray(r.value) ? r.value.length : 0;
    return {
      game, ok: count > 0, count,
      error: count === 0 ? 'generator returned nothing — check the console and VITE_GROQ_API_KEY' : undefined,
    };
  });

  localStorage.setItem(REFRESH_KEY, new Date().toISOString().slice(0, 10));
  try { localStorage.setItem('se_last_refresh_result', JSON.stringify({ at: Date.now(), games })); } catch {}

  return { ok: games.every(g => g.ok), games };
}

/** Last refresh outcome — read by Brain Games so a failed run is visible. */
export function getLastRefreshResult() {
  try { return JSON.parse(localStorage.getItem('se_last_refresh_result') || 'null'); } catch { return null; }
}
