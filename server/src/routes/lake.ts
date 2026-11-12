import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { llmConfigured } from '../llm';
import { retrieve } from '../lake/retrieve';

export function lakeRoutes(db: DB) {
  const router = Router();

  // Everything shared by all students: skills map, primers, passages and tags.
  router.get('/generic', (_req, res) => {
    const skills = (db.prepare('SELECT id, name, domain, description FROM skills ORDER BY name').all());
    const edges = db.prepare(`
      SELECT from_skill AS "from", to_skill AS "to", weight, origin
      FROM skill_edges WHERE user_id = ? AND origin = 'shared'`).all(config.users.lakeUserId);
    const sources = db.prepare(`
      SELECT id, slug, title, primary_skill AS skill, difficulty, review_status AS reviewStatus, created_by AS createdBy
      FROM sources WHERE user_id = ? AND lake = 'generic' ORDER BY primary_skill, difficulty, id`).all(config.users.lakeUserId) as any[];
    const chunks = db.prepare('SELECT id, ord, text, embed_model AS embedModel FROM chunks WHERE source_id = ? ORDER BY ord');
    const tags = db.prepare('SELECT skill_id AS skillId, relevance FROM chunk_skill_tags WHERE chunk_id = ? ORDER BY relevance DESC');
    const primers = sources.map(source => ({
      ...source,
      chunks: (chunks.all(source.id) as any[]).map(chunk => ({ ...chunk, tags: tags.all(chunk.id) })),
    }));
    const questions = db.prepare(`
      SELECT review_status AS status, COUNT(*) AS n FROM questions WHERE layer = 'generic' GROUP BY review_status`).all();
    res.json({ skills, edges, primers, questions, llmConfigured: llmConfigured(), alignmentThreshold: config.lake.alignmentThreshold });
  });

  // Plain search across the generic and professor lakes. Admin only, like the rest of this router.
  router.get('/search', async (req, res, next) => {
    try {
      const query = String(req.query.q ?? '').trim();
      if (!query) return res.status(400).json({ error: 'q is required' });
      const limit = Number(req.query.limit) || undefined;
      const domain = req.query.domain ? String(req.query.domain) : undefined;
      const skillId = req.query.skill ? String(req.query.skill) : undefined;
      const hits = await retrieve(db, { userId: res.locals.user.id, owners: ['system', 'professor', 'student'], query, domain, skillId, limit });
      res.json({ query, hits });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
