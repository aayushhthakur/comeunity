import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { ask, askHistory, LIBRARIES, REASONS, type Library } from '../ask';
import { now } from '../clock';
import { studentId } from '../auth';
import { caseView } from '../lake/cases';

export function askRoutes(db: DB) {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({ asks: askHistory(db, studentId(res)) });
  });

  router.post('/', async (req, res, next) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question) return res.status(400).json({ error: 'Ask a question first.' });
      if (question.length > config.ask.maxQuestionChars) {
        return res.status(400).json({ error: `Keep the question under ${config.ask.maxQuestionChars} characters.` });
      }
      // Which libraries it may use. All of them, unless the student chose.
      const { libraries } = req.body;
      if (libraries !== undefined && (!Array.isArray(libraries) || !libraries.length || !libraries.every((l: Library) => LIBRARIES.includes(l)))) {
        return res.status(400).json({ error: 'Choose at least one library to look in.' });
      }
      // A new topic is asked without the student's earlier questions. General ideas come only when asked for.
      res.status(201).json(await ask(db, studentId(res), question, { newTopic: req.body?.newTopic === true, ideas: req.body?.ideas === true, libraries }));
    } catch (err) {
      next(err);
    }
  });

  // The case an answer of the student's offered to open, without the interviewer's notes.
  router.get('/:id/case', (req, res) => {
    const row = db.prepare('SELECT case_id AS caseId FROM asks WHERE id = ? AND user_id = ?').get(Number(req.params.id), studentId(res)) as { caseId: number | null } | undefined;
    const view = row?.caseId ? caseView(db, row.caseId) : null;
    if (!view) return res.status(404).json({ error: 'That case is not available.' });
    res.json(view);
  });

  // What the student thought of one of their own answers. `liked: null` takes it back.
  router.put('/:id/rating', (req, res) => {
    const userId = studentId(res);
    const id = Number(req.params.id);
    const { liked, reason = null } = req.body ?? {};
    if (!db.prepare('SELECT 1 FROM asks WHERE id = ? AND user_id = ?').get(id, userId)) return res.status(404).json({ error: 'That answer is not in your history.' });
    if (liked === null) {
      db.prepare('DELETE FROM ask_ratings WHERE ask_id = ?').run(id);
      return res.json({ rating: null });
    }
    if (typeof liked !== 'boolean' || (reason !== null && (liked || !REASONS.includes(reason)))) return res.status(400).json({ error: 'That is not a rating.' });
    db.prepare('INSERT OR REPLACE INTO ask_ratings (ask_id, user_id, liked, reason, rated_at) VALUES (?, ?, ?, ?, ?)').run(id, userId, liked ? 1 : 0, reason, now(db, userId).toISOString());
    res.json({ rating: { liked, reason } });
  });

  // Removes one of the student's own past answers from their history, with its log. What
  // the answer did stays: the sources it cited still count as read, and a card it moved
  // stays where it is.
  router.delete('/:id', (req, res) => {
    const userId = studentId(res);
    const { changes } = db.prepare('DELETE FROM asks WHERE id = ? AND user_id = ?').run(Number(req.params.id), userId);
    if (!changes) return res.status(404).json({ error: 'That answer is not in your history.' });
    res.json({ asks: askHistory(db, userId) });
  });

  return router;
}
