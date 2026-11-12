import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { ask, askHistory } from '../ask';
import { studentId } from '../auth';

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
      res.status(201).json(await ask(db, studentId(res), question));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
