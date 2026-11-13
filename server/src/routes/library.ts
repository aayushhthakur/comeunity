import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { sourceAlignment } from '../lake/ingest';
import { extractFile, UploadError } from '../lake/extract';
import { addToPersonalLake, textProblem } from '../lake/personal';
import { fileBody, uploadedFile } from './upload';

export function libraryRoutes(db: DB) {
  const router = Router();

  // What this student captured, newest first. Their personal lake is the only lake a student can browse.
  router.get('/', (_req, res) => {
    const userId = studentId(res);
    const captured = db.prepare(`
      SELECT s.id, s.title, s.type, s.url, s.captured_at AS capturedAt, COUNT(c.id) AS passages
      FROM sources s LEFT JOIN chunks c ON c.source_id = s.id
      WHERE s.user_id = ? AND s.lake = 'personal'
      GROUP BY s.id ORDER BY s.captured_at DESC, s.id DESC`).all(userId) as { id: number }[];
    res.json({
      captured: captured.map(source => ({ ...source, ...sourceAlignment(db, source.id) })),
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    });
  });

  // A file the student uploads straight into their personal lake. The bytes are the
  // request body and the name is in a header; only the text read from it is kept.
  router.post('/upload', ...fileBody, async (req, res, next) => {
    const userId = studentId(res);
    try {
      const { name, data } = uploadedFile(req);
      const file = await extractFile(name, data);
      const problem = textProblem(file.text);
      if (problem) return res.status(problem.status).json({ error: problem.error });
      const saved = await addToPersonalLake(db, userId, { ...file, excerpt: true });
      res.status(saved.status).json(saved.body);
    } catch (err) {
      if (err instanceof UploadError) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  return router;
}
