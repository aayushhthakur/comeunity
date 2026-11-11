import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { getEmbedder } from '../llm';
import { refreshPersonalEdges } from '../lake/edges';
import { ingestSource, loadSkills, sourceAlignment } from '../lake/ingest';
import { matchSourceToCards } from '../sprint/match';

const TYPES = ['youtube', 'article', 'pdf'] as const;
type CaptureType = (typeof TYPES)[number];

// Only ever called when a student clicks Send in the extension. Captured content
// goes through the same pipeline as primers and lands in that student's own lake.
export function captureRoutes(db: DB) {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const userId = studentId(res);
    try {
      const { url, title, type } = req.body ?? {};
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!TYPES.includes(type)) return res.status(400).json({ error: `type must be one of ${TYPES.join(', ')}` });
      if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'title is required' });
      if (url !== undefined && typeof url !== 'string') return res.status(400).json({ error: 'url must be text' });
      if (text.length < config.capture.minChars) {
        return res.status(400).json({ error: `That is too short to be useful. Send at least ${config.capture.minChars} characters.` });
      }
      if (text.length > config.capture.maxChars) {
        return res.status(413).json({ error: `That is too long. The limit is ${config.capture.maxChars.toLocaleString('en-US')} characters.` });
      }

      const skills = loadSkills(db);
      const cardTitle = db.prepare('SELECT title FROM sprint_cards WHERE id = ?');
      const respond = (sourceId: number, duplicate: boolean, matched: { cardId: number; moved: boolean }[] = []) => res.status(duplicate ? 200 : 201).json({
        duplicate,
        // Cards this capture was linked to. Moved means it went to Ready to verify.
        cards: matched.map(m => ({ id: m.cardId, moved: m.moved, title: (cardTitle.get(m.cardId) as { title: string }).title })),
        source: { id: sourceId, title: title.trim(), type: type as CaptureType, url: url ?? null, ...sourceAlignment(db, sourceId) },
        skills: skills.map(({ id, name }) => ({ id, name })),
      });

      const existing = url && db.prepare(`SELECT id FROM sources WHERE user_id = ? AND lake = 'personal' AND url = ?`).get(userId, url) as { id: number } | undefined;
      if (existing) return respond(existing.id, true);

      const sourceId = await ingestSource(db, {
        userId, lake: 'personal', type, url: url ?? null, title: title.trim(), text,
        reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
      }, { embedder: getEmbedder(), skills });
      refreshPersonalEdges(db, userId);
      respond(sourceId, false, matchSourceToCards(db, userId, sourceId));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
