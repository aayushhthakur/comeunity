import { Router } from 'express';
import type { DB } from '../db';
import { studentId } from '../auth';
import { addToPersonalLake, CAPTURE_TYPES, textProblem } from '../lake/personal';

// Only ever called when a student clicks Send in the extension. Captured content
// goes through the same pipeline as primers and lands in that student's own lake.
export function captureRoutes(db: DB) {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const userId = studentId(res);
    try {
      const { url, title, type } = req.body ?? {};
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!CAPTURE_TYPES.includes(type)) return res.status(400).json({ error: `type must be one of ${CAPTURE_TYPES.join(', ')}` });
      if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'title is required' });
      if (url !== undefined && typeof url !== 'string') return res.status(400).json({ error: 'url must be text' });
      const problem = textProblem(text);
      if (problem) return res.status(problem.status).json({ error: problem.error });

      // An excerpt is the part of a page the student selected.
      const saved = await addToPersonalLake(db, userId, { title: title.trim(), type, url, text, excerpt: req.body.excerpt === true });
      res.status(saved.status).json(saved.body);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
