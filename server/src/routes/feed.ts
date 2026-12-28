import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { now } from '../clock';
import { sourceAlignment } from '../lake/ingest';
import { storedImage, type LeadImage } from '../lake/image';
import { needsSummary, storedSummary, summarise, summariseInBackground } from '../lake/summary';
import { loadStudent } from '../student';

type Tag = { skillId: string; relevance: number };
interface Base { key: string; title: string; date: string; excerpt: string; skillIds: string[] }
export type FeedItem =
  | Base & { kind: 'capture'; sourceId: number; type: string; url: string | null; professor: string | null; tags: Tag[]; read: boolean; image: LeadImage | null; cards: { id: number; title: string; status: string }[] }
  | Base & { kind: 'card'; cardId: number; storyPoints: number; answers: number; score: number }
  | Base & { kind: 'arena'; answers: number; correct: number; score: number; xp: number };

const clip = (text: string) => (text.length > config.feed.excerptChars ? `${text.slice(0, config.feed.excerptChars).trimEnd()}…` : text);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The personal feed is a record of what the student has done: what they captured or added
// from a professor, the sprint cards they passed and their days in the Arena. Nothing from
// the generic lake is listed here, nor a professor's material the student hasn't added.
export function buildFeed(db: DB, userId: number): FeedItem[] {
  const skillName = new Map((db.prepare('SELECT id, name FROM skills').all() as { id: string; name: string }[]).map(s => [s.id, s.name]));
  const names = (ids: string[]) => ids.map(id => skillName.get(id) ?? id).join(', ');

  const opening = db.prepare('SELECT text FROM chunks WHERE source_id = ? ORDER BY ord LIMIT 1');
  const read = db.prepare('SELECT 1 FROM source_reads WHERE user_id = ? AND source_id = ?');
  const linked = db.prepare(`
    SELECT DISTINCT c.id, c.title, c.status FROM card_content_links l JOIN sprint_cards c ON c.id = l.card_id
    WHERE l.source_id = ? AND l.user_id = ? ORDER BY c.id`);
  const captures: FeedItem[] = (db.prepare(`
    SELECT s.id, s.title, s.type, s.url, s.captured_at AS capturedAt, p.name AS professor
    FROM sources s LEFT JOIN library_copies k ON k.source_id = s.id LEFT JOIN users p ON p.id = k.professor_id
    WHERE s.user_id = ? AND s.lake = 'personal' AND s.review_status != 'rejected'
    ORDER BY s.captured_at DESC, s.id DESC LIMIT ?`).all(userId, config.feed.limit) as any[]).map(s => {
    const { tags } = sourceAlignment(db, s.id);
    return {
      key: `capture-${s.id}`, kind: 'capture', sourceId: s.id, title: s.title, type: s.type, url: s.url, professor: s.professor, date: s.capturedAt,
      // The opening of its article once one is written, of its own text until then.
      excerpt: clip(storedSummary(db, s.id) ?? (opening.get(s.id) as { text: string } | undefined)?.text ?? ''),
      tags, skillIds: tags.filter(t => t.relevance >= config.lake.alignmentThreshold).map(t => t.skillId),
      read: Boolean(read.get(userId, s.id)),
      image: storedImage(db, s.id),
      cards: linked.all(s.id, userId) as { id: number; title: string; status: string }[],
    };
  });

  // A card is Done only because a test was passed, so its date is its last answer.
  const cards: FeedItem[] = (db.prepare(`
    SELECT c.id, c.title, c.skill_ids AS skillIds, c.story_points AS storyPoints,
           COUNT(a.id) AS answers, AVG(a.score) AS score, MAX(a.answered_at) AS lastAnswer
    FROM sprint_cards c LEFT JOIN attempts a ON a.card_id = c.id AND a.user_id = c.user_id
    WHERE c.user_id = ? AND c.status = 'done' GROUP BY c.id`).all(userId) as any[])
    .filter(c => c.lastAnswer)
    .map(c => {
      const skillIds: string[] = JSON.parse(c.skillIds);
      return {
        key: `card-${c.id}`, kind: 'card', cardId: c.id, title: c.title, date: c.lastAnswer, skillIds,
        storyPoints: c.storyPoints, answers: c.answers, score: c.score,
        excerpt: `Passed on the test, not on reading: ${Math.round(c.score * 100)}% across ${plural(c.answers, 'answer')} on ${names(skillIds)}. Worth ${plural(c.storyPoints, 'story point')}.`,
      };
    });

  const arena: FeedItem[] = (db.prepare(`
    SELECT substr(a.answered_at, 1, 10) AS day, COUNT(*) AS answers, SUM(a.correct) AS correct, AVG(a.score) AS score,
           SUM(a.xp_awarded) AS xp, MAX(a.answered_at) AS lastAnswer, group_concat(DISTINCT q.skill_id) AS skills
    FROM attempts a JOIN questions q ON q.id = a.question_id
    WHERE a.user_id = ? GROUP BY day ORDER BY day DESC LIMIT ?`).all(userId, config.feed.arenaDays) as any[])
    .map(d => {
      const skillIds: string[] = d.skills.split(',').sort();
      return {
        key: `arena-${d.day}`, kind: 'arena', date: d.lastAnswer, skillIds,
        title: `${plural(d.answers, 'answer')} in the Arena, ${d.correct} correct`,
        answers: d.answers, correct: d.correct, score: d.score, xp: d.xp,
        excerpt: `Average score ${Math.round(d.score * 100)}% and ${d.xp} XP earned, on ${names(skillIds)}.`,
      };
    });

  return [...captures, ...cards, ...arena].sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}

export function feedRoutes(db: DB) {
  const router = Router();

  router.get('/', (_req, res) => {
    const userId = studentId(res);
    const student = loadStudent(db, userId);
    const items = buildFeed(db, userId);
    // Captures still without an article or a lead photo get them while the feed is read.
    summariseInBackground(db, userId, items.flatMap(i => (i.kind === 'capture' ? [i.sourceId] : [])));
    res.json({
      items,
      goal: student?.goal ?? null,
      skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
      alignmentThreshold: config.lake.alignmentThreshold,
    });
  });

  // Opening a capture returns the article written from it and records the read.
  // The article is written here if it does not exist yet; without one the capture's
  // own text is read. Only the student's own captures open here: the generic and
  // professor lakes are never handed out whole.
  router.post('/:sourceId/open', async (req, res, next) => {
    const userId = studentId(res);
    try {
      const item = db.prepare(`
        SELECT id, title, type, url, lake, body FROM sources
        WHERE id = @id AND review_status != 'rejected' AND lake = 'personal' AND user_id = @userId`)
        .get({ id: Number(req.params.sourceId), userId }) as { id: number; body: string } | undefined;
      if (!item) return res.status(404).json({ error: 'That item is not in your feed.' });
      db.prepare('INSERT OR REPLACE INTO source_reads (user_id, source_id, read_at) VALUES (?, ?, ?)')
        .run(userId, item.id, now(db, userId).toISOString());
      const summary = await summarise(db, userId, item.id);
      // summaryMissing: the capture is long enough to need an article and has none.
      res.json({ ...item, summary, summaryMissing: !summary && needsSummary(item.body) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
