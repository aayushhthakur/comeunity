import { Router } from 'express';
import type { DB } from '../db';
import { isCase, isInterviewerGuide } from '../lake/cases';
import { loadSkills, releaseSource } from '../lake/ingest';
import { labelInBackground } from '../lake/label';
import { missingFrom, readRecord, saveRecord, type SourceRecord } from '../lake/record';
import { getEmbedder } from '../llm';

type ReviewStatus = 'approved' | 'needs_review' | 'rejected';
interface Row extends SourceRecord { id: number; title: string; words: number; held: number; reviewStatus: ReviewStatus; addedAt: string; reviewedAt: string | null }

// Every document in the core curriculum but the primers, which have their own list.
const SCOPE = `s.lake = 'generic' AND s.type != 'primer'`;
const FIELDS = `s.id, s.title, s.url, s.author, s.permission, s.permission_note AS permissionNote, s.review_by AS reviewBy,
  s.held, s.review_status AS reviewStatus, s.captured_at AS addedAt, s.reviewed_at AS reviewedAt`;

const present = ({ held, ...r }: Row) => ({
  ...r,
  kind: isCase(r.title) ? 'case' : isInterviewerGuide(r.title) ? 'guide' : 'note',
  // waiting: Ask can't see it. unreviewed: stored before there was a waiting area, so in use.
  state: r.reviewStatus !== 'needs_review' ? r.reviewStatus : held ? 'waiting' : 'unreviewed',
  missing: missingFrom(r),
});

// The admin's review of the core curriculum: the waiting area and the source records.
export function documentRoutes(db: DB) {
  const router = Router();
  const one = (id: unknown) => db.prepare(`SELECT ${FIELDS}, s.body FROM sources s WHERE s.id = ? AND ${SCOPE}`).get(id) as (Row & { body: string }) | undefined;
  // Documents being tagged and embedded after an approval, which can take a minute.
  const releasing = new Set<number>();

  // Without the texts: a full library is several megabytes.
  router.get('/', (_req, res) => {
    const rows = db.prepare(`
      SELECT ${FIELDS}, LENGTH(TRIM(s.body)) - LENGTH(REPLACE(TRIM(s.body), ' ', '')) + 1 AS words
      FROM sources s WHERE ${SCOPE} ORDER BY s.captured_at DESC, s.title`).all() as Row[];
    res.json({ documents: rows.map(r => ({ ...present(r), releasing: releasing.has(r.id) })) });
  });

  router.get('/:id', (req, res) => {
    const row = one(req.params.id);
    if (!row) return res.status(404).json({ error: 'not found' });
    res.json({ document: present(row) });
  });

  // Saves the given fields on one document or many, so a whole casebook takes one go.
  router.post('/record', (req, res) => {
    const { ids, record } = req.body ?? {};
    if (!Array.isArray(ids) || !ids.length || !ids.every(Number.isInteger)) return res.status(400).json({ error: 'ids must be a list of documents' });
    const read = readRecord(record ?? {});
    if ('error' in read) return res.status(400).json({ error: read.error });
    const known = db.prepare(`SELECT 1 FROM sources s WHERE s.id = ? AND ${SCOPE}`);
    if (!ids.every(id => known.get(id))) return res.status(404).json({ error: 'not found' });
    saveRecord(db, ids, read.record);
    res.json({ changed: ids.length });
  });

  router.post('/:id/review', async (req, res, next) => {
    const { status } = req.body ?? {};
    const row = one(req.params.id);
    if (!['approved', 'needs_review', 'rejected'].includes(status)) return res.status(400).json({ error: 'status must be approved, needs_review or rejected' });
    if (!row) return res.status(404).json({ error: 'not found' });
    if (releasing.has(row.id)) return res.status(409).json({ error: 'This document is being added to Ask. Try again when that is done.' });
    try {
      if (status === 'approved') {
        const missing = missingFrom(row);
        if (missing.length) return res.status(409).json({ error: `Record ${missing.join(' and ')} first.` });
        releasing.add(row.id);
        try {
          await releaseSource(db, row.id, { embedder: getEmbedder(), skills: loadSkills(db) });
          labelInBackground(db, row.id);
        } finally {
          releasing.delete(row.id);
        }
      } else {
        // Rejected or sent back, it leaves Ask at once. Its passages stay, so approving it
        // again is instant.
        db.prepare('UPDATE sources SET review_status = ?, held = 1, reviewed_at = ? WHERE id = ?')
          .run(status, status === 'rejected' ? new Date().toISOString() : null, row.id);
      }
      res.json({ document: present(one(row.id)!) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
