import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { copyToLibrary } from '../lake/copy';
import { sourceAlignment } from '../lake/ingest';
import { expertiseOf } from '../professorSignUp';

// How a student finds professors, subscribes to them and reads what they shared. What a
// professor has is counted for everyone and listed only to a subscriber.
export function professorsRoutes(db: DB) {
  const router = Router();

  // Admins are stored with the same owner type, so an account has to say professor. The
  // seeded professor has no account until a sign-in is set for it.
  const PROFESSORS = `
    SELECT u.id, u.name,
           (SELECT COUNT(*) FROM sources s WHERE s.user_id = u.id AND s.lake = 'professor' AND s.review_status != 'rejected') AS materials,
           EXISTS (SELECT 1 FROM professor_subscriptions p WHERE p.professor_id = u.id AND p.user_id = @userId) AS subscribed
    FROM users u LEFT JOIN accounts a ON a.user_id = u.id
    WHERE u.owner_type = 'professor' AND (a.role = 'professor' OR a.user_id IS NULL)`;
  const topics = db.prepare(`
    SELECT k.name FROM chunk_skill_tags t JOIN chunks c ON c.id = t.chunk_id JOIN sources s ON s.id = c.source_id JOIN skills k ON k.id = t.skill_id
    WHERE s.user_id = ? AND s.lake = 'professor' AND s.review_status != 'rejected' AND t.relevance >= ?
    GROUP BY k.id ORDER BY COUNT(*) DESC, k.name LIMIT ?`).pluck();
  const withTopics = (p: any) => ({
    ...p, subscribed: Boolean(p.subscribed), expertise: expertiseOf(db, p.id), topics: topics.all(p.id, config.lake.alignmentThreshold, config.professor.topicsShown) as string[],
  });

  const professors = (userId: number) => (db.prepare(`${PROFESSORS} ORDER BY u.name, u.id`).all({ userId }) as any[]).map(withTopics);
  const professor = (userId: number, id: number) => {
    const found = db.prepare(`${PROFESSORS} AND u.id = @id`).get({ userId, id });
    return found ? withTopics(found) : null;
  };

  router.get('/', (_req, res) => {
    res.json({ professors: professors(studentId(res)) });
  });

  // Subscribes to every professor there is now. One who joins later is not included.
  router.put('/subscriptions', (_req, res) => {
    const userId = studentId(res);
    const insert = db.prepare('INSERT OR IGNORE INTO professor_subscriptions (user_id, professor_id, subscribed_at) VALUES (?, ?, ?)');
    db.transaction(() => { for (const p of professors(userId)) insert.run(userId, p.id, new Date().toISOString()); })();
    res.json({ professors: professors(userId) });
  });

  router.put('/:id/subscription', (req, res) => {
    const userId = studentId(res);
    const id = Number(req.params.id);
    if (!professor(userId, id)) return res.status(404).json({ error: 'There is no such professor.' });
    db.prepare('INSERT OR IGNORE INTO professor_subscriptions (user_id, professor_id, subscribed_at) VALUES (?, ?, ?)').run(userId, id, new Date().toISOString());
    res.json({ professor: professor(userId, id) });
  });

  // Closes the professor's materials to the student again. What they added to their library stays.
  router.delete('/:id/subscription', (req, res) => {
    const userId = studentId(res);
    const id = Number(req.params.id);
    if (!professor(userId, id)) return res.status(404).json({ error: 'There is no such professor.' });
    db.prepare('DELETE FROM professor_subscriptions WHERE user_id = ? AND professor_id = ?').run(userId, id);
    res.json({ professor: professor(userId, id) });
  });

  // Everything below is for subscribers.
  router.use('/:id/materials', (req, res, next) => {
    const found = professor(studentId(res), Number(req.params.id));
    if (!found) return res.status(404).json({ error: 'There is no such professor.' });
    if (!found.subscribed) return res.status(403).json({ error: `Subscribe to ${found.name} to see their materials.` });
    next();
  });

  const MATERIAL = `
    SELECT s.id, s.title, s.description, s.type, s.url, s.captured_at AS addedAt, s.created_by AS createdBy, s.review_status AS reviewStatus,
           EXISTS (SELECT 1 FROM library_copies k WHERE k.original_id = s.id AND k.user_id = @userId) AS inLibrary
    FROM sources s WHERE s.user_id = @professorId AND s.lake = 'professor' AND s.review_status != 'rejected'`;
  const material = (row: any) => ({ ...row, inLibrary: Boolean(row.inLibrary) });

  router.get('/:id/materials', (req, res) => {
    const userId = studentId(res);
    const professorId = Number(req.params.id);
    const rows = db.prepare(`${MATERIAL} ORDER BY s.captured_at DESC, s.id DESC`).all({ userId, professorId }) as any[];
    res.json({
      professor: professor(userId, professorId),
      materials: rows.map(m => ({ ...material(m), ...sourceAlignment(db, m.id) })),
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    });
  });

  const one = (userId: number, professorId: number, id: number) =>
    db.prepare(`${MATERIAL} AND s.id = @id`).get({ userId, professorId, id });

  // The text of one material. Reading it here is not counted as an answer having cited it.
  router.get('/:id/materials/:materialId', (req, res) => {
    const found = one(studentId(res), Number(req.params.id), Number(req.params.materialId)) as { id: number } | undefined;
    if (!found) return res.status(404).json({ error: 'That material is no longer there.' });
    res.json({ ...material(found), body: db.prepare('SELECT body FROM sources WHERE id = ?').pluck().get(found.id) });
  });

  // Adds a copy to the student's library, which also puts it in their feed.
  router.post('/:id/materials/:materialId/library', (req, res) => {
    const userId = studentId(res);
    const found = one(userId, Number(req.params.id), Number(req.params.materialId)) as { id: number } | undefined;
    if (!found) return res.status(404).json({ error: 'That material is no longer there.' });
    const { sourceId, duplicate } = copyToLibrary(db, userId, found.id);
    res.status(duplicate ? 200 : 201).json({ sourceId, duplicate });
  });

  return router;
}
