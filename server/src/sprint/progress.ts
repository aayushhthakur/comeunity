import type { DB } from '../db';
import { now } from '../clock';
import { evaluateMastery, type CardAttempt } from '../engine/mastery';
import { applyRetestResult, isRetestDue, nextRetestAt } from '../engine/retest';

interface CardRow { id: number; skill_ids: string; story_points: number; status: string; retest_step: number; next_retest_at: string | null; reopened_at: string | null }

export type CardChange =
  | { kind: 'done'; nextRetestAt: string }
  | { kind: 'retest_passed'; nextRetestAt: string }
  | { kind: 'retest_failed' };

// A card's mastery bar. After a failed re-test only answers given since count.
export function cardMastery(db: DB, cardId: number, storyPoints: number, reopenedAt: string | null) {
  const attempts = db.prepare(`
    SELECT a.question_id AS questionId, q.difficulty, a.score, a.answered_at AS answeredAt
    FROM attempts a JOIN questions q ON q.id = a.question_id
    WHERE a.card_id = ? AND (? IS NULL OR a.answered_at > ?)`).all(cardId, reopenedAt, reopenedAt) as CardAttempt[];
  return evaluateMastery(attempts, storyPoints);
}

// Finished cards whose re-test has fallen due by `at`.
export function dueRetests(db: DB, userId: number, at: Date = now(db, userId)) {
  const rows = db.prepare(`
    SELECT id, title, skill_ids, next_retest_at AS nextRetestAt FROM sprint_cards
    WHERE user_id = ? AND status = 'done' ORDER BY next_retest_at, id`).all(userId) as { id: number; title: string; skill_ids: string; nextRetestAt: string | null }[];
  return rows.filter(r => isRetestDue(r.nextRetestAt, at))
    .map(({ skill_ids, ...r }) => ({ ...r, skillIds: JSON.parse(skill_ids) as string[] }));
}

// The update stage, run after an answer is stored against a card. An open card
// that now meets its mastery bar moves to Done and gets its first re-test date.
// An answer to a due re-test either pushes the next one out or reopens the card.
export function applyAnswerToCard(db: DB, userId: number, cardId: number, score: number): CardChange | null {
  const card = db.prepare('SELECT * FROM sprint_cards WHERE id = ? AND user_id = ?').get(cardId, userId) as CardRow | undefined;
  if (!card) return null;
  const at = now(db, userId);
  const set = db.prepare('UPDATE sprint_cards SET status = ?, retest_step = ?, next_retest_at = ?, reopened_at = ? WHERE id = ?');

  if (card.status === 'done') {
    if (!isRetestDue(card.next_retest_at, at)) return null;
    const result = applyRetestResult(card.retest_step, score, at);
    if (result.status === 'done') {
      set.run('done', result.step, result.nextRetestAt.toISOString(), card.reopened_at, card.id);
      return { kind: 'retest_passed', nextRetestAt: result.nextRetestAt.toISOString() };
    }
    set.run(result.status, result.step, null, at.toISOString(), card.id);
    return { kind: 'retest_failed' };
  }

  if (!cardMastery(db, card.id, card.story_points, card.reopened_at).met) return null;
  const next = nextRetestAt(0, at).toISOString();
  set.run('done', 0, next, card.reopened_at, card.id);
  return { kind: 'done', nextRetestAt: next };
}
