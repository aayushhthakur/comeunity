import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { refreshPersonalEdges } from '../lake/edges';
import { removeSource, sourceAlignment } from '../lake/ingest';
import { extractFile, UploadError } from '../lake/extract';
import { addToPersonalLake, textProblem } from '../lake/personal';
import { fileBody, uploadedFile } from './upload';

export function libraryRoutes(db: DB) {
  const router = Router();

  // What this student captured or added from a professor, newest first.
  const library = (userId: number) => {
    const captured = db.prepare(`
      SELECT s.id, s.title, s.type, s.url, s.captured_at AS capturedAt, COUNT(c.id) AS passages, p.name AS professor
      FROM sources s LEFT JOIN chunks c ON c.source_id = s.id
      LEFT JOIN library_copies k ON k.source_id = s.id LEFT JOIN users p ON p.id = k.professor_id
      WHERE s.user_id = ? AND s.lake = 'personal'
      GROUP BY s.id ORDER BY s.captured_at DESC, s.id DESC`).all(userId) as { id: number }[];
    return {
      captured: captured.map(source => ({ ...source, ...sourceAlignment(db, source.id) })),
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    };
  };

  router.get('/', (_req, res) => {
    res.json(library(studentId(res)));
  });

  // Removes something the student saved, and its passages, from their personal lake. Their
  // skill links are worked out again without it. Progress stays: a card it helped move
  // stays where it is, and tests already answered keep their history.
  router.delete('/:id', (req, res) => {
    const userId = studentId(res);
    const id = Number(req.params.id);
    if (!db.prepare(`SELECT 1 FROM sources WHERE id = ? AND user_id = ? AND lake = 'personal'`).get(id, userId)) {
      return res.status(404).json({ error: 'That is not in your library.' });
    }
    removeSource(db, id);
    refreshPersonalEdges(db, userId);
    res.json(library(userId));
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
