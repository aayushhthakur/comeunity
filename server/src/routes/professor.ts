import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { professorId } from '../auth';
import { getEmbedder } from '../llm';
import { extractFile, UploadError } from '../lake/extract';
import { ingestSource, loadSkills, sourceAlignment } from '../lake/ingest';
import { textProblem } from '../lake/personal';
import { fileBody, uploadedFile } from './upload';

const TYPES = ['slides', 'article', 'pdf', 'video'] as const;
// A link is shown to students under an answer, so it has to be a web address.
const isLink = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim());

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
      if (url && !isLink(url)) return res.status(400).json({ error: 'The link must start with http:// or https://.' });
      if (text.length < config.capture.minChars) {
        return res.status(400).json({ error: `That is too short to be useful. Add at least ${config.capture.minChars} characters.` });
      }
      if (text.length > config.capture.maxChars) {
        return res.status(413).json({ error: `That is too long. The limit is ${config.capture.maxChars.toLocaleString('en-US')} characters.` });
      }
      const sourceId = await ingestSource(db, {
        userId, lake: 'professor', type, url: url ? url.trim() : null, title: title.trim(), text,
        reviewStatus: 'approved', createdBy: 'professor', capturedAt: new Date().toISOString(),
      }, { embedder: getEmbedder(), skills: loadSkills(db) });
      res.status(201).json({ id: sourceId, material: material(userId) });
    } catch (err) {
      next(err);
    }
  });

  // Where students can find the original: shown as a link under answers that cite this material.
  router.patch('/material/:id', (req, res) => {
    const userId = professorId(res);
    const url = req.body?.url;
    if (url && !isLink(url)) return res.status(400).json({ error: 'The link must start with http:// or https://.' });
    const { changes } = db.prepare(`UPDATE sources SET url = ? WHERE id = ? AND user_id = ? AND lake = 'professor'`)
      .run(url ? url.trim() : null, Number(req.params.id), userId);
    if (!changes) return res.status(404).json({ error: 'That material is not in your lake.' });
    res.json({ material: material(userId) });
  });

  // A file the professor attaches: slides, a PDF or a document. Its text is read on the
  // server, pages that are pictures are read by the image-reading model, and the file is not kept.
  router.post('/upload', ...fileBody, async (req, res, next) => {
    const userId = professorId(res);
    try {
      const { name, data } = uploadedFile(req);
      const file = await extractFile(name, data);
      const problem = textProblem(file.text);
      if (problem) return res.status(problem.status).json({ error: problem.error });
      const same = db.prepare(`SELECT id FROM sources WHERE user_id = ? AND lake = 'professor' AND body = ?`).get(userId, file.text) as { id: number } | undefined;
      if (same) return res.status(200).json({ id: same.id, duplicate: true, material: material(userId) });
      const sourceId = await ingestSource(db, {
        userId, lake: 'professor', type: file.type, url: null, title: file.title, text: file.text,
        reviewStatus: 'approved', createdBy: 'professor', capturedAt: new Date().toISOString(),
      }, { embedder: getEmbedder(), skills: loadSkills(db) });
      res.status(201).json({
        id: sourceId, duplicate: false, imagesRead: file.imagesRead, imagesSkipped: file.imagesSkipped,
        characters: file.text.length, material: material(userId),
      });
    } catch (err) {
      if (err instanceof UploadError) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  return router;
}
