import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { now } from '../clock';
import { skillGraph } from '../graph';
import { sourceAlignment } from '../lake/ingest';
import { retrieve, type RetrievalHit } from '../lake/retrieve';
import { loadStudent } from '../student';

// The personal feed. Everything in it comes from the one retrieval lookup: generic
// primers chosen by the student's interests and goal, plus the student's own captures.
export async function buildFeed(db: DB, userId: number) {
  const student = loadStudent(db, userId);
  if (!student) return [];
  const limit = config.feed.candidatePassages;
  const [primers, captures] = await Promise.all([
    retrieve(db, { userId, owners: ['system'], interests: student.interests, goal: student.goal, limit }),
    retrieve(db, { userId, owners: ['student'], limit }),
  ]);

  // Hits arrive best first, so the first passage seen for a source is its best.
  const bestPerSource = (hits: RetrievalHit[]) => {
    const best = new Map<number, RetrievalHit>();
    for (const hit of hits) if (!best.has(hit.sourceId)) best.set(hit.sourceId, hit);
    return [...best.values()];
  };
  // Primers outrank captures on score alone, so some of the feed is held for captures.
  const held = Math.round(config.feed.limit * config.feed.captureShare);
  const own = bestPerSource(captures).sort((a, b) => b.sourceId - a.sourceId).slice(0, held);
  const ranked = bestPerSource(primers);
  const chosen = [...ranked.slice(0, config.feed.limit - own.length), ...own];

  // With a goal set, part of the feed is held for gap skills: ones the student has
  // not been tested on. The lowest-ranked other primers give way to them.
  if (student.goal) {
    const gapSkills = new Set(skillGraph(db, userId).nodes.filter(n => n.state !== 'demonstrated').map(n => n.skillId));
    const onGap = (hit: RetrievalHit) => hit.tags.some(t => gapSkills.has(t.skillId) && t.relevance >= config.lake.alignmentThreshold);
    const wanted = Math.round(config.feed.limit * config.feed.minGapShare) - chosen.filter(onGap).length;
    const extra = ranked.filter(hit => onGap(hit) && !chosen.includes(hit)).slice(0, Math.max(0, wanted));
    for (const hit of extra) {
      const give = chosen.filter(c => c.lake === 'generic' && !onGap(c)).pop();
      if (!give) break;
      chosen[chosen.indexOf(give)] = hit;
    }
  }

  const source = db.prepare('SELECT type, url, captured_at AS capturedAt FROM sources WHERE id = ?');
  const read = db.prepare('SELECT 1 FROM source_reads WHERE user_id = ? AND source_id = ?');
  const cards = db.prepare(`
    SELECT DISTINCT c.id, c.title, c.status FROM card_content_links l JOIN sprint_cards c ON c.id = l.card_id
    WHERE l.source_id = ? AND l.user_id = ? ORDER BY c.id`);
  const interests = new Set(student.interests);

  return chosen
    .sort((a, b) => b.score - a.score || a.sourceId - b.sourceId)
    .map(hit => {
      const { tags } = sourceAlignment(db, hit.sourceId);
      const excerpt = hit.text.length > config.feed.excerptChars ? `${hit.text.slice(0, config.feed.excerptChars).trimEnd()}…` : hit.text;
      return {
        sourceId: hit.sourceId,
        title: hit.sourceTitle,
        kind: hit.lake === 'generic' ? 'primer' as const : 'capture' as const,
        ...(source.get(hit.sourceId) as { type: string; url: string | null; capturedAt: string }),
        tags,
        excerpt,
        score: hit.score,
        onInterest: tags.some(t => interests.has(t.skillId) && t.relevance >= config.lake.alignmentThreshold),
        read: Boolean(read.get(userId, hit.sourceId)),
        // Only captures ever link to cards.
        cards: cards.all(hit.sourceId, userId),
      };
    });
}

export function feedRoutes(db: DB) {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    const userId = studentId(res);
    try {
      const student = loadStudent(db, userId);
      res.json({
        items: await buildFeed(db, userId),
        interests: student?.interests ?? [],
        goal: student?.goal ?? null,
        skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
        alignmentThreshold: config.lake.alignmentThreshold,
      });
    } catch (err) {
      next(err);
    }
  });

  // Opening an item returns its text and records the read. It never moves a card:
  // reading is not proof.
  router.post('/:sourceId/open', (req, res) => {
    const userId = studentId(res);
    const item = db.prepare(`
      SELECT id, title, type, url, lake, body FROM sources
      WHERE id = @id AND review_status != 'rejected' AND (lake = 'generic' OR (lake = 'personal' AND user_id = @userId))`)
      .get({ id: Number(req.params.sourceId), userId });
    if (!item) return res.status(404).json({ error: 'That item is not in your feed.' });
    db.prepare('INSERT OR REPLACE INTO source_reads (user_id, source_id, read_at) VALUES (?, ?, ?)')
      .run(userId, Number(req.params.sourceId), now(db, userId).toISOString());
    res.json(item);
  });

  return router;
}
