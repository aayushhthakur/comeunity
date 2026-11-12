import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { xpForAnswer, weakSkills, levelForXp } from '../engine/xp';
import { updateRatings, questionStartRating } from '../engine/elo';
import { now } from '../clock';
import { tokenize } from '../llm';
import { retrieve } from '../lake/retrieve';
import { withinTolerance, type Chat } from './generate';
import type { QuestionRow } from './questions';

export interface Citation { sourceId: number; sourceTitle: string; chunkId: number; excerpt: string }

export interface Graded {
  score: number;       // 0..1
  correct: boolean;
  feedback: string;
  gradedBy: 'exact' | 'tolerance' | 'gemini' | 'offline';
  citation: Citation | null;
  reveal: Record<string, unknown>; // the key, shown only after answering
}

// ---------- answers ----------

// Returns the answer in the form scoring needs, or an error for the student.
export function parseAnswer(q: QuestionRow, raw: unknown): { value: number | string } | { error: string } {
  if (q.format === 'mcq') {
    const options = JSON.parse(q.options ?? '[]') as string[];
    if (!Number.isInteger(raw) || (raw as number) < 0 || (raw as number) >= options.length) return { error: 'Choose one of the options.' };
    return { value: raw as number };
  }
  if (q.format === 'numeric') {
    const value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw.replace(/[,%\s]/g, '')) : NaN;
    return Number.isFinite(value) ? { value } : { error: 'Enter a number.' };
  }
  const answer = typeof raw === 'string' ? raw.trim() : '';
  if (!answer) return { error: 'Write an answer first.' };
  if (answer.length > config.arena.maxAnswerChars) return { error: `Keep your answer under ${config.arena.maxAnswerChars.toLocaleString('en-US')} characters.` };
  return { value: answer };
}

// ---------- open answers ----------

const GRADE_SYSTEM = `You grade a student's short answer in a study app. Be fair but rigorous.
Score 0 to 100 against the rubric, using the source passage as ground truth.
- 70 and above: covers the key rubric points correctly (minor gaps are fine)
- 40 to 69: partly correct or vague
- below 40: mostly wrong, off-topic or empty
Do not reward length or confident wording. Ignore spelling and grammar.
Return JSON {"score":0,"feedback":"...","quote":"..."}.
feedback: one or two sentences to the student on what they got right and what was missing.
quote: a phrase of under 15 words copied exactly from the source passage that backs your feedback.`;

const clip = (text: string) => (text.length > config.arena.citationChars ? `${text.slice(0, config.arena.citationChars).trimEnd()}…` : text);

// Offline stand-in for the grader: how many rubric points share enough key words
// with the answer. It checks vocabulary, not reasoning, and says so.
export function offlineRubricScore(rubric: string[], answer: string) {
  const said = new Set(tokenize(answer));
  const covered = rubric.map(point => {
    const words = [...new Set(tokenize(point))];
    return words.length > 0 && words.filter(w => said.has(w)).length / words.length >= config.scoring.offlineRubricOverlap;
  });
  return { score: rubric.length ? covered.filter(Boolean).length / rubric.length : 0, covered };
}

// The passage an open answer is graded against: the captured passage a personal
// question was written from, or the best lake passage for a bank question.
async function passageFor(db: DB, userId: number, q: QuestionRow) {
  if (q.source_chunk_id !== null) {
    return db.prepare(`
      SELECT c.id AS chunkId, c.text, s.id AS sourceId, s.title AS sourceTitle
      FROM chunks c JOIN sources s ON s.id = c.source_id WHERE c.id = ?`).get(q.source_chunk_id) as { chunkId: number; text: string; sourceId: number; sourceTitle: string } | undefined;
  }
  const [hit] = await retrieve(db, { userId, owners: ['system', 'professor', 'student'], skillId: q.skill_id, query: q.prompt, limit: 1 });
  return hit;
}

async function gradeOpen(db: DB, userId: number, q: QuestionRow, answer: string, chat: Chat | null): Promise<Graded> {
  const rubric = JSON.parse(q.rubric ?? '[]') as string[];
  const key = JSON.parse(q.answer_key) as { model_answer?: string };
  const passage = await passageFor(db, userId, q);
  const cite = (excerpt: string): Citation | null =>
    passage ? { sourceId: passage.sourceId, sourceTitle: passage.sourceTitle, chunkId: passage.chunkId, excerpt } : null;
  const reveal = { rubric, modelAnswer: key.model_answer ?? null };

  if (chat) {
    try {
      const res = await chat<{ score?: number; feedback?: string; quote?: string }>({
        system: GRADE_SYSTEM,
        user: JSON.stringify({ question: q.prompt, rubric, studentAnswer: answer, sourcePassage: passage?.text ?? '' }),
      });
      const score = Math.min(100, Math.max(0, Number(res.score))) / 100;
      if (Number.isFinite(score) && typeof res.feedback === 'string' && res.feedback.trim()) {
        // Only a phrase that really is in the passage is shown as a quote from it.
        const quoted = typeof res.quote === 'string' && passage?.text.includes(res.quote.trim()) ? res.quote.trim() : null;
        return {
          score, correct: score >= config.scoring.openCorrectScore, feedback: res.feedback.trim(), gradedBy: 'gemini',
          citation: cite(quoted ?? clip(passage?.text ?? '')), reveal,
        };
      }
    } catch (err) {
      console.warn('Open-answer grading fell back to the offline check:', (err as Error).message);
    }
  }

  const { score, covered } = offlineRubricScore(rubric, answer);
  const missed = rubric.filter((_, i) => !covered[i]);
  return {
    score, correct: score >= config.scoring.openCorrectScore, gradedBy: 'offline', citation: cite(clip(passage?.text ?? '')), reveal,
    feedback: `Graded offline by key-word overlap with the rubric, not by reading your reasoning: ${covered.filter(Boolean).length} of ${rubric.length} points matched.`
      + (missed.length ? ` Not matched: ${missed[0]}` : ''),
  };
}

// MCQ is scored exactly, numeric within tolerance, open answers against the rubric.
export async function grade(db: DB, userId: number, q: QuestionRow, answer: number | string, chat: Chat | null): Promise<Graded> {
  const key = JSON.parse(q.answer_key);
  if (q.format === 'mcq') {
    const correct = answer === key.correct;
    return {
      score: correct ? 1 : 0, correct, gradedBy: 'exact', citation: null, feedback: key.explanation ?? '',
      reveal: { correctIndex: key.correct },
    };
  }
  if (q.format === 'numeric') {
    const correct = withinTolerance(key, answer as number);
    return {
      score: correct ? 1 : 0, correct, gradedBy: 'tolerance', citation: null, feedback: key.explanation ?? '',
      reveal: { value: key.value, unit: key.unit ?? null },
    };
  }
  return gradeOpen(db, userId, q, answer as string, chat);
}

// ---------- recording ----------

export function xpSummary(db: DB, userId: number) {
  const { total } = db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM xp_ledger WHERE user_id = ?').get(userId) as { total: number };
  return levelForXp(total);
}

// Every skill's rating for a student; a skill with no answers yet sits at the start rating.
export function skillRatings(db: DB, userId: number): Record<string, number> {
  const ratings = Object.fromEntries((db.prepare('SELECT id FROM skills').all() as { id: string }[]).map(s => [s.id, config.rating.startRating as number]));
  for (const r of db.prepare('SELECT skill_id, rating FROM skill_ratings WHERE user_id = ?').all(userId) as { skill_id: string; rating: number }[]) ratings[r.skill_id] = r.rating;
  return ratings;
}

// Stores the attempt, pays XP into the ledger and moves the adaptive ratings.
// A question pays XP once: answering it correctly again earns nothing.
export function recordAttempt(db: DB, userId: number, q: QuestionRow, cardId: number | null, answer: number | string, graded: Graded) {
  return db.transaction(() => {
    const ratings = skillRatings(db, userId);
    const paidBefore = Boolean(db.prepare('SELECT 1 FROM attempts WHERE user_id = ? AND question_id = ? AND xp_awarded > 0').get(userId, q.id));
    const xp = paidBefore ? 0 : xpForAnswer({
      correct: graded.correct, storyPoints: q.story_points, difficulty: q.difficulty, isWeakSkill: weakSkills(ratings).has(q.skill_id),
    });
    const at = now(db, userId).toISOString();
    const attemptId = Number(db.prepare(`
      INSERT INTO attempts (user_id, question_id, card_id, answer, score, correct, xp_awarded, answered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(userId, q.id, cardId, String(answer), graded.score, graded.correct ? 1 : 0, xp, at).lastInsertRowid);
    if (xp > 0) db.prepare('INSERT INTO xp_ledger (user_id, attempt_id, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)').run(userId, attemptId, xp, 'correct answer', at);

    const stored = db.prepare('SELECT rating FROM question_ratings WHERE question_id = ?').get(q.id) as { rating: number } | undefined;
    const next = updateRatings(ratings[q.skill_id], stored?.rating ?? questionStartRating(q.difficulty), graded.score);
    db.prepare(`INSERT INTO skill_ratings (user_id, skill_id, rating) VALUES (?, ?, ?)
                ON CONFLICT (user_id, skill_id) DO UPDATE SET rating = excluded.rating`).run(userId, q.skill_id, next.student);
    db.prepare(`INSERT INTO question_ratings (user_id, question_id, rating) VALUES (?, ?, ?)
                ON CONFLICT (question_id) DO UPDATE SET rating = excluded.rating`).run(q.user_id, q.id, next.question);

    return { attemptId, xpAwarded: xp, alreadyPaid: paidBefore && graded.correct, skillRating: { before: ratings[q.skill_id], after: next.student } };
  })();
}
