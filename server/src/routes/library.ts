import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { sourceAlignment } from '../lake/ingest';

export function libraryRoutes(db: DB) {
  const router = Router();

  // What this student captured, newest first, plus the shared core curriculum.
  router.get('/', (_req, res) => {
    const userId = studentId(res);
    const captured = db.prepare(`
      SELECT s.id, s.title, s.type, s.url, s.captured_at AS capturedAt, COUNT(c.id) AS passages
      FROM sources s LEFT JOIN chunks c ON c.source_id = s.id
      WHERE s.user_id = ? AND s.lake = 'personal'
      GROUP BY s.id ORDER BY s.captured_at DESC, s.id DESC`).all(userId) as { id: number }[];
    const core = db.prepare(`
      SELECT id, title, primary_skill AS skill, difficulty, review_status AS reviewStatus
      FROM sources WHERE lake = 'generic' AND type = 'primer' AND review_status != 'rejected'
      ORDER BY primary_skill, difficulty, id`).all();
    res.json({
      captured: captured.map(source => ({ ...source, ...sourceAlignment(db, source.id) })),
      core,
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    });
  });

  return router;
}
