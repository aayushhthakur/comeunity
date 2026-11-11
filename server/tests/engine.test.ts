import { describe, it, expect } from 'vitest';
import { config } from '@comeunity/shared';
import { xpForAnswer, weakSkills, levelForXp } from '../src/engine/xp';
import { evaluateMastery, requiredQuestions, type CardAttempt } from '../src/engine/mastery';
import { expectedScore, updateRatings, questionStartRating } from '../src/engine/elo';
import { nextRetestAt, applyRetestResult, isRetestDue } from '../src/engine/retest';
import { personalShare, splitDailySet } from '../src/engine/mix';
import { personalEdges } from '../src/engine/edges';

describe('xp', () => {
  it('follows the formula', () => {
    expect(xpForAnswer({ correct: true, storyPoints: 3, difficulty: 4, isWeakSkill: true })).toBe(3 * 10 * 2 * 1.5);
  });

  it('awards nothing for a wrong answer', () => {
    expect(xpForAnswer({ correct: false, storyPoints: 5, difficulty: 5, isWeakSkill: true })).toBe(0);
  });

  it('makes farming easy strong-area questions earn visibly less than weak-area work', () => {
    const farming = xpForAnswer({ correct: true, storyPoints: 1, difficulty: 1, isWeakSkill: false });
    const weakWork = xpForAnswer({ correct: true, storyPoints: 3, difficulty: 4, isWeakSkill: true });
    expect(weakWork).toBeGreaterThanOrEqual(farming * 5);
    // Same question, weak skill versus strong skill: the weak skill pays 1.5x.
    const strong = xpForAnswer({ correct: true, storyPoints: 2, difficulty: 3, isWeakSkill: false });
    const weak = xpForAnswer({ correct: true, storyPoints: 2, difficulty: 3, isWeakSkill: true });
    expect(weak).toBe(strong * 1.5);
  });

  it('marks the bottom third of skills as weak', () => {
    const ratings = { a: 900, b: 1000, c: 1100, d: 1200, e: 1300, f: 1400 };
    expect([...weakSkills(ratings)].sort()).toEqual(['a', 'b']);
  });

  it('maps xp to levels', () => {
    expect(levelForXp(0).level).toBe(1);
    expect(levelForXp(299).level).toBe(1);
    expect(levelForXp(300)).toMatchObject({ level: 2, nextLevelAt: 800 });
    expect(levelForXp(1_000_000).nextLevelAt).toBeNull();
  });
});

describe('mastery bar', () => {
  const attempt = (questionId: number, difficulty: number, score: number, day = 1): CardAttempt =>
    ({ questionId, difficulty, score, answeredAt: `2026-01-0${day}T00:00:00.000Z` });

  it('scales required questions with story points', () => {
    expect(requiredQuestions(1)).toBe(3);
    expect(requiredQuestions(3)).toBe(4);
    expect(requiredQuestions(8)).toBe(6);
    expect(requiredQuestions(4)).toBe(5);  // between sizes: next size up
    expect(requiredQuestions(13)).toBe(6); // above the largest: the largest
  });

  it('passes with enough questions, 80% average and one hard question', () => {
    const result = evaluateMastery([attempt(1, 2, 1), attempt(2, 3, 1), attempt(3, 3, 0.6), attempt(4, 4, 0.8)], 3);
    expect(result.met).toBe(true);
    expect(result.average).toBeCloseTo(0.85);
  });

  it('fails without a question of difficulty 4 or higher', () => {
    const result = evaluateMastery([attempt(1, 3, 1), attempt(2, 3, 1), attempt(3, 3, 1), attempt(4, 3, 1)], 3);
    expect(result).toMatchObject({ met: false, hasHardQuestion: false });
  });

  it('fails below the average bar', () => {
    expect(evaluateMastery([attempt(1, 4, 1), attempt(2, 3, 1), attempt(3, 3, 0.5), attempt(4, 3, 0.5)], 3).met).toBe(false);
  });

  it('fails with too few questions, however good', () => {
    expect(evaluateMastery([attempt(1, 4, 1), attempt(2, 4, 1), attempt(3, 4, 1)], 3).met).toBe(false);
  });

  it('counts only the latest attempt per question', () => {
    const attempts = [attempt(1, 4, 0, 1), attempt(1, 4, 1, 2), attempt(2, 3, 1), attempt(3, 3, 1), attempt(4, 3, 1)];
    const result = evaluateMastery(attempts, 3);
    expect(result).toMatchObject({ answered: 4, average: 1, met: true });
  });

  it('never passes with no attempts', () => {
    expect(evaluateMastery([], 1)).toMatchObject({ met: false, average: 0 });
  });
});

describe('adaptive rating model', () => {
  it('expects an even score between equal ratings', () => {
    expect(expectedScore(1200, 1200)).toBeCloseTo(0.5);
    expect(expectedScore(1600, 1200)).toBeCloseTo(0.909, 2);
  });

  it('moves student and question in opposite directions', () => {
    const win = updateRatings(1200, 1200, 1);
    expect(win.student).toBe(1200 + config.rating.studentK * 0.5);
    expect(win.question).toBe(1200 - config.rating.questionK * 0.5);
    const loss = updateRatings(1200, 1200, 0);
    expect(loss.student).toBeLessThan(1200);
    expect(loss.question).toBeGreaterThan(1200);
  });

  it('rewards beating a hard question more than an easy one', () => {
    const hard = updateRatings(1200, questionStartRating(5), 1).student - 1200;
    const easy = updateRatings(1200, questionStartRating(1), 1).student - 1200;
    expect(hard).toBeGreaterThan(easy * 2);
  });

  it('starts a difficulty 3 question level with a new student', () => {
    expect(questionStartRating(3)).toBe(config.rating.startRating);
  });
});

describe('spaced re-test', () => {
  const start = new Date('2026-01-01T00:00:00.000Z');
  const daysAfter = (d: Date) => (d.getTime() - start.getTime()) / 86_400_000;

  it('uses 3, 7, 14, 30 day intervals, then stays at 30', () => {
    expect([0, 1, 2, 3, 4].map(step => daysAfter(nextRetestAt(step, start)))).toEqual([3, 7, 14, 30, 30]);
  });

  it('moves to the next interval on a pass', () => {
    const result = applyRetestResult(0, 0.8, start);
    expect(result.status).toBe('done');
    expect(result.step).toBe(1);
    expect(daysAfter(result.nextRetestAt!)).toBe(7);
  });

  it('reopens the card on a failure', () => {
    expect(applyRetestResult(2, 0.79, start)).toEqual({ status: 'in_progress', step: 0, nextRetestAt: null });
  });

  it('knows when a re-test is due', () => {
    expect(isRetestDue('2026-01-01T00:00:00.000Z', start)).toBe(true);
    expect(isRetestDue('2026-01-02T00:00:00.000Z', start)).toBe(false);
    expect(isRetestDue(null, start)).toBe(false);
  });
});

describe('generic / personal mix', () => {
  it('starts at 20% personal and reaches 50% when the graph is full', () => {
    expect(personalShare(0)).toBeCloseTo(0.2);
    expect(personalShare(config.mix.fullGraphChunks / 2)).toBeCloseTo(0.35);
    expect(personalShare(config.mix.fullGraphChunks)).toBeCloseTo(0.5);
    expect(personalShare(100_000)).toBeCloseTo(0.5);
  });

  it('splits a daily set into whole questions', () => {
    expect(splitDailySet(10, 0)).toEqual({ generic: 8, personal: 2 });
    expect(splitDailySet(10, config.mix.fullGraphChunks)).toEqual({ generic: 5, personal: 5 });
  });
});

describe('v1 personal edges', () => {
  it('links skills both tagged at or above the threshold in one source', () => {
    const edges = personalEdges([{ pricing: 0.8, 'market-entry': 0.6, mna: 0.59 }]);
    expect(edges).toEqual([{ from: 'market-entry', to: 'pricing', count: 1, weight: 1 }]);
  });

  it('normalises weight by the largest co-occurrence count', () => {
    const edges = personalEdges([
      { pricing: 0.9, growth: 0.9 },
      { pricing: 0.9, growth: 0.9 },
      { pricing: 0.9, mna: 0.9 },
    ]);
    expect(edges.find(e => e.to === 'pricing' && e.from === 'growth')?.weight).toBe(1);
    expect(edges.find(e => e.from === 'mna')?.weight).toBe(0.5);
  });

  it('returns nothing when no source has two aligned skills', () => {
    expect(personalEdges([{ pricing: 0.9 }])).toEqual([]);
  });
});
