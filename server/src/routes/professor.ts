import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { professorId } from '../auth';
import { getEmbedder } from '../llm';
import { extractFile, UploadError } from '../lake/extract';
import { ingestSource, loadSkills, removeSource, sourceAlignment } from '../lake/ingest';
import { labelInBackground } from '../lake/label';
import { textProblem } from '../lake/personal';
import { retitled } from '../lake/reembed';
import { expertiseOf, readExpertise, saveExpertise } from '../professorSignUp';
import { fileBody, uploadedFile } from './upload';

const TYPES = ['slides', 'article', 'pdf', 'video'] as const;
// A link is shown to students under an answer, so it has to be a web address.
const isLink = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim());

// The professor lake. A professor adds material here and sees only their own.
// Students who subscribe can read it and add it to their library (routes/professors.ts).
// It also reaches every student through answers and tests.
export function professorRoutes(db: DB) {
  const router = Router();

  const material = (userId: number) => (db.prepare(`
    SELECT s.id, s.title, s.description, s.type, s.url, s.captured_at AS addedAt, s.created_by AS createdBy, s.review_status AS reviewStatus,
           (SELECT COUNT(*) FROM chunks c WHERE c.source_id = s.id) AS passages,
           (SELECT COUNT(DISTINCT r.user_id) FROM source_reads r WHERE r.source_id = s.id) AS studentsReached
    FROM sources s WHERE s.user_id = ? AND s.lake = 'professor' ORDER BY s.captured_at DESC, s.id DESC`).all(userId) as any[])
    .map(s => ({ ...s, ...sourceAlignment(db, s.id) }));

  router.get('/material', (_req, res) => {
    const userId = professorId(res);
    res.json({
      material: material(userId),
      expertise: expertiseOf(db, userId),
      subscribers: db.prepare('SELECT COUNT(*) FROM professor_subscriptions WHERE professor_id = ?').pluck().get(userId),
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    });
  });

  // Shown to students in the list of professors. Replaces the whole list.
  router.put('/expertise', (req, res) => {
    const areas = readExpertise(req.body?.expertise);
    if ('error' in areas) return res.status(400).json({ error: areas.error });
    saveExpertise(db, professorId(res), areas);
    res.json({ expertise: areas });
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
      labelInBackground(db, sourceId);
      res.status(201).json({ id: sourceId, material: material(userId) });
    } catch (err) {
      next(err);
    }
  });

  // A material's details: its title, what it is about, and where students can find the
  // original (shown as a link under answers that cite it). Only the fields sent change.
  router.patch('/material/:id', (req, res) => {
    const userId = professorId(res);
    const id = Number(req.params.id);
    const body = req.body ?? {};
    if (!db.prepare(`SELECT 1 FROM sources WHERE id = ? AND user_id = ? AND lake = 'professor'`).get(id, userId)) {
      return res.status(404).json({ error: 'That material is not in your lake.' });
    }
    const changes: Record<string, string | null> = {};
    if ('url' in body) {
      if (body.url && !isLink(body.url)) return res.status(400).json({ error: 'The link must start with http:// or https://.' });
      changes.url = body.url ? body.url.trim() : null;
    }
    if ('title' in body) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return res.status(400).json({ error: 'The title cannot be empty.' });
      if (title.length > config.professor.titleMaxChars) return res.status(400).json({ error: `Keep the title under ${config.professor.titleMaxChars} characters.` });
      changes.title = title;
    }
    if ('description' in body) {
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (description.length > config.professor.descriptionMaxChars) {
        return res.status(400).json({ error: `Keep the description under ${config.professor.descriptionMaxChars} characters.` });
      }
      changes.description = description || null;
    }
    const set = Object.keys(changes);
    const before = db.prepare('SELECT title FROM sources WHERE id = ?').get(id) as { title: string };
    if (set.length) db.prepare(`UPDATE sources SET ${set.map(k => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...changes, id });
    if (changes.title && changes.title !== before.title) retitled(db, id);
    res.json({ material: material(userId) });
  });

  // Removes a material and its passages. A copy a student added to their library stays theirs. Test questions already written from it stay,
  // without the link to the passage, so students' past answers keep their history.
  router.delete('/material/:id', (req, res) => {
    const userId = professorId(res);
    const id = Number(req.params.id);
    if (!db.prepare(`SELECT 1 FROM sources WHERE id = ? AND user_id = ? AND lake = 'professor'`).get(id, userId)) {
      return res.status(404).json({ error: 'That material is not in your lake.' });
    }
    removeSource(db, id);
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
      labelInBackground(db, sourceId);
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
