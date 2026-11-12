import type { DB } from '../db';

export interface QuestionRow {
  id: number; user_id: number; skill_id: string; difficulty: number; story_points: number;
  format: 'mcq' | 'numeric' | 'open'; prompt: string; options: string | null; answer_key: string; rubric: string | null;
  layer: 'generic' | 'personal' | 'professor'; source_chunk_id: number | null; review_status: string;
}

// A student can be asked an approved bank question or one written from their own
// captures. Unapproved bank questions and other students' questions are invisible.
export const VISIBLE = `((q.layer = 'generic' AND q.review_status = 'approved') OR (q.layer = 'personal' AND q.user_id = @userId))`;

export function loadQuestion(db: DB, userId: number, questionId: number) {
  return db.prepare(`SELECT q.* FROM questions q WHERE q.id = @questionId AND ${VISIBLE}`).get({ userId, questionId }) as QuestionRow | undefined;
}

// What the student sees before answering: never the key, rubric or model answer.
export function publicQuestion(db: DB, q: QuestionRow) {
  const skill = db.prepare('SELECT name FROM skills WHERE id = ?').get(q.skill_id) as { name: string };
  const source = q.source_chunk_id === null ? null : db.prepare(`
    SELECT c.id AS chunkId, s.id AS sourceId, s.title, c.lake FROM chunks c JOIN sources s ON s.id = c.source_id WHERE c.id = ?`).get(q.source_chunk_id) ?? null;
  return {
    id: q.id, skillId: q.skill_id, skillName: skill.name, format: q.format, prompt: q.prompt,
    options: q.options ? JSON.parse(q.options) as string[] : null,
    unit: q.format === 'numeric' ? (JSON.parse(q.answer_key).unit ?? null) as string | null : null,
    difficulty: q.difficulty, storyPoints: q.story_points, layer: q.layer, source,
  };
}

// The student's most recent answer to a question, optionally only on one clock day.
export function latestAttempt(db: DB, userId: number, questionId: number, day?: string) {
  return (db.prepare(`
    SELECT score, correct, xp_awarded AS xpAwarded, answered_at AS answeredAt FROM attempts
    WHERE user_id = ? AND question_id = ? AND (? IS NULL OR substr(answered_at, 1, 10) = ?)
    ORDER BY answered_at DESC, id DESC LIMIT 1`).get(userId, questionId, day ?? null, day ?? null) as
    { score: number; correct: number; xpAwarded: number; answeredAt: string } | undefined) ?? null;
}
