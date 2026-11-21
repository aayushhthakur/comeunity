import { Router } from 'express';
import type { DB } from '../db';
import { studentId } from '../auth';
import { addToPersonalLake, CAPTURE_TYPES, textProblem } from '../lake/personal';

// Only ever called when a student clicks Send in the extension. Captured content
// goes through the same pipeline as primers and lands in that student's own lake.
const STREAM = 'application/x-ndjson';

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

      // A long video takes minutes to tag. A client that accepts a stream (the extension)
      // gets one JSON line per step, so it can show a progress bar, then the result.
      const streaming = (req.get('Accept') ?? '').includes(STREAM);
      if (streaming) {
        res.status(200).type(STREAM);
        res.flushHeaders();
      }
      const line = (message: unknown) => res.write(`${JSON.stringify(message)}\n`);
      try {
        // An excerpt is the part of a page the student selected.
        const saved = await addToPersonalLake(db, userId, { title: title.trim(), type, url, text, excerpt: req.body.excerpt === true },
          streaming ? progress => line({ progress }) : undefined);
        if (!streaming) return res.status(saved.status).json(saved.body);
        line({ status: saved.status, result: saved.body });
        res.end();
      } catch (err) {
        if (!streaming) throw err;
        console.error(err);
        line({ error: 'The capture was not saved.' });
        res.end();
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}
