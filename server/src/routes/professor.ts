import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { professorId } from '../auth';
import { getEmbedder } from '../llm';
import { ingestSource, loadSkills, sourceAlignment } from '../lake/ingest';

const TYPES = ['slides', 'article', 'pdf', 'video'] as const;

// The professor lake. A professor adds material here and sees only their own.
// Students never list it: it reaches them through answers and tests.
export function professorRoutes(db: DB) {
  const router = Router();

  const material = (userId: number) => (db.prepare(`
    SELECT s.id, s.title, s.type, s.url, s.captured_at AS addedAt, s.created_by AS createdBy, s.review_status AS reviewStatus,
           (SELECT COUNT(*) FROM chunks c WHERE c.source_id = s.id) AS passages,
           (SELECT COUNT(DISTINCT r.user_id) FROM source_reads r WHERE r.source_id = s.id) AS studentsReached
    FROM sources s WHERE s.user_id = ? AND s.lake = 'professor' ORDER BY s.captured_at DESC, s.id DESC`).all(userId) as any[])
    .map(s => ({ ...s, ...sourceAlignment(db, s.id) }));

  router.get('/material', (_req, res) => {
    res.json({
      material: material(professorId(res)),
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    });
  });

  router.post('/material', async (req, res, next) => {
    const userId = professorId(res);
    try {
      const { url, title } = req.body ?? {};
      const type = req.body?.type ?? 'slides';
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!TYPES.includes(type)) return res.status(400).json({ error: `type must be one of ${TYPES.join(', ')}` });
      if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'title is required' });
      if (url !== undefined && url !== null && typeof url !== 'string') return res.status(400).json({ error: 'url must be text' });
      if (text.length < config.capture.minChars) {
        return res.status(400).json({ error: `That is too short to be useful. Add at least ${config.capture.minChars} characters.` });
      }
      if (text.length > config.capture.maxChars) {
        return res.status(413).json({ error: `That is too long. The limit is ${config.capture.maxChars.toLocaleString('en-US')} characters.` });
      }
      const sourceId = await ingestSource(db, {
        userId, lake: 'professor', type, url: url || null, title: title.trim(), text,
        reviewStatus: 'approved', createdBy: 'professor', capturedAt: new Date().toISOString(),
      }, { embedder: getEmbedder(), skills: loadSkills(db) });
      res.status(201).json({ id: sourceId, material: material(userId) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
