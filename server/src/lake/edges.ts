import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { personalEdges } from '../engine/edges';

// Rebuild a student's v1 personal edges from their captured sources.
export function refreshPersonalEdges(db: DB, userId: number) {
  const rows = db.prepare(`
    SELECT c.source_id AS sourceId, t.skill_id AS skillId, MAX(t.relevance) AS relevance
    FROM chunk_skill_tags t JOIN chunks c ON c.id = t.chunk_id
    WHERE c.user_id = ? AND c.lake = 'personal'
    GROUP BY c.source_id, t.skill_id`).all(userId) as { sourceId: number; skillId: string; relevance: number }[];

  const bySource = new Map<number, Record<string, number>>();
  for (const r of rows) {
    if (r.relevance < config.lake.alignmentThreshold) continue;
    bySource.set(r.sourceId, { ...bySource.get(r.sourceId), [r.skillId]: r.relevance });
  }

  db.transaction(() => {
    db.prepare(`DELETE FROM skill_edges WHERE user_id = ? AND origin = 'personal'`).run(userId);
    const insert = db.prepare(`INSERT INTO skill_edges (user_id, from_skill, to_skill, weight, origin) VALUES (?, ?, ?, ?, 'personal')`);
    for (const e of personalEdges([...bySource.values()])) insert.run(userId, e.from, e.to, e.weight);
  })();
}
