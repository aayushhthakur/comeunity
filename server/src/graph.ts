import { config } from '@comeunity/shared';
import type { DB } from './db';
import { skillRatings } from './arena/score';
import { expectedScore, questionStartRating } from './engine/elo';

export type SkillState = 'demonstrated' | 'untested' | 'untouched';

// The skills graph for one student. A skill is demonstrated once it has been
// tested, untested when content was consumed but no question answered, and
// untouched otherwise. Mastery is only reported for demonstrated skills.
export function skillGraph(db: DB, userId: number) {
  const threshold = config.lake.alignmentThreshold;
  const counts = (sql: string, ...params: unknown[]) =>
    new Map((db.prepare(sql).all(...params) as { skillId: string; n: number }[]).map(r => [r.skillId, r.n]));

  const attempts = counts(`
    SELECT q.skill_id AS skillId, COUNT(*) AS n FROM attempts a JOIN questions q ON q.id = a.question_id
    WHERE a.user_id = ? GROUP BY q.skill_id`, userId);
  const captures = counts(`
    SELECT t.skill_id AS skillId, COUNT(DISTINCT c.source_id) AS n FROM chunk_skill_tags t JOIN chunks c ON c.id = t.chunk_id
    WHERE c.user_id = ? AND c.lake = 'personal' AND t.relevance >= ? GROUP BY t.skill_id`, userId, threshold);
  const primersRead = counts(`
    SELECT t.skill_id AS skillId, COUNT(DISTINCT c.source_id) AS n
    FROM source_reads r JOIN chunks c ON c.source_id = r.source_id JOIN chunk_skill_tags t ON t.chunk_id = c.id
    WHERE r.user_id = ? AND c.lake IN ('generic', 'professor') AND t.relevance >= ? GROUP BY t.skill_id`, userId, threshold);

  const ratings = skillRatings(db, userId);
  // Mastery is the score the rating model expects on a reference question.
  const reference = questionStartRating(config.graph.referenceDifficulty);
  const skills = db.prepare('SELECT id, name, domain FROM skills ORDER BY name').all() as { id: string; name: string; domain: string }[];

  const nodes = skills.map(s => {
    const tested = attempts.get(s.id) ?? 0;
    const sources = (captures.get(s.id) ?? 0) + (primersRead.get(s.id) ?? 0);
    const state: SkillState = tested > 0 ? 'demonstrated' : sources > 0 ? 'untested' : 'untouched';
    return {
      skillId: s.id, name: s.name, domain: s.domain, state,
      rating: state === 'demonstrated' ? Math.round(ratings[s.id]) : null,
      mastery: state === 'demonstrated' ? expectedScore(ratings[s.id], reference) : null,
      attempts: tested, captures: captures.get(s.id) ?? 0, primersRead: primersRead.get(s.id) ?? 0,
    };
  });

  const edges = db.prepare(`
    SELECT from_skill AS "from", to_skill AS "to", weight, origin FROM skill_edges
    WHERE (user_id = ? AND origin = 'shared') OR (user_id = ? AND origin = 'personal')
    ORDER BY origin DESC, weight DESC, from_skill, to_skill`).all(config.users.lakeUserId, userId) as { from: string; to: string; weight: number; origin: 'shared' | 'personal' }[];

  const brief = (state: SkillState) => nodes.filter(n => n.state === state).map(n => ({ skillId: n.skillId, name: n.name, captures: n.captures, primersRead: n.primersRead }));
  return { nodes, edges, blindSpots: { untouched: brief('untouched'), untested: brief('untested') } };
}
