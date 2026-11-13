import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder, localEmbed, localEmbedder, type Embedder } from '../llm';
import { cosine, fromBlob } from './vector';

export type OwnerType = 'student' | 'system' | 'professor';

export interface RetrievalRequest {
  userId: number;
  // Which owners to read from. Professor material is shared with every student, but
  // only when a caller asks for it: answers and tests do, nothing that lists content does.
  owners?: OwnerType[];
  // Accepted so callers can pass it now. Has no effect until Phase 8 adds tiers.
  tier?: 'free' | 'paid';
  domain?: string;
  // Interests alone filter. With a goal, the goal's skills are included too and
  // interests boost the ranking instead.
  interests?: string[];
  goal?: { skillIds: string[] } | null;
  query?: string;
  skillId?: string;
  limit?: number;
  embedder?: Embedder;
}

export interface RetrievalHit {
  chunkId: number;
  sourceId: number;
  sourceTitle: string;
  lake: 'generic' | 'personal' | 'professor';
  text: string;
  score: number;
  tags: { skillId: string; relevance: number }[];
}

type TagRow = RetrievalHit['tags'][number] & { domain: string };

// The one retrieval lookup for every reader. A student only ever gets system content
// and their own, never another student's. Brute-force cosine, fine at demo scale.
export async function retrieve(
  db: DB,
  {
    userId, owners = ['system', 'student'], domain, interests = [], goal = null, query, skillId,
    limit = config.lake.searchLimit, embedder = getEmbedder(),
  }: RetrievalRequest,
): Promise<RetrievalHit[]> {
  const allowed = [
    ...(owners.includes('system') ? [`u.owner_type = 'system'`] : []),
    ...(owners.includes('student') ? [`(u.owner_type = 'student' AND c.user_id = @userId)`] : []),
    ...(owners.includes('professor') ? [`c.lake = 'professor'`] : []),
  ];
  if (!allowed.length) return [];

  const rows = db.prepare(`
    SELECT c.id AS chunkId, c.source_id AS sourceId, s.title AS sourceTitle, c.lake, c.text, c.embedding, c.embed_model AS embedModel
    FROM chunks c JOIN sources s ON s.id = c.source_id JOIN users u ON u.id = c.user_id
    WHERE s.review_status != 'rejected' AND (${allowed.join(' OR ')})`).all({ userId }) as any[];

  const tagStmt = db.prepare(`
    SELECT t.skill_id AS skillId, t.relevance, k.domain
    FROM chunk_skill_tags t JOIN skills k ON k.id = t.skill_id
    WHERE t.chunk_id = ? ORDER BY t.relevance DESC, t.skill_id`);

  const wanted = new Set([...interests, ...(goal?.skillIds ?? [])]);
  const interestSet = new Set(interests);
  const covers = (tags: { skillId: string; relevance: number }[], skills: Set<string>) =>
    tags.some(t => skills.has(t.skillId) && t.relevance >= config.lake.alignmentThreshold);

  const candidates = rows
    .map(r => ({ ...r, tags: tagStmt.all(r.chunkId) as TagRow[] }))
    // A passage belongs to the domain of the skill it is most relevant to.
    .filter(r => !domain || r.tags[0]?.domain === domain)
    .filter(r => !skillId || covers(r.tags, new Set([skillId])))
    .filter(r => !wanted.size || covers(r.tags, wanted));
  if (!candidates.length) return [];

  // Vectors from different models are not comparable. If the stored vectors came
  // from a model we can't run now (for example no key), compare offline instead.
  const storedModel = candidates[0].embedModel as string;
  const comparable = candidates.every(r => r.embedModel === storedModel) && storedModel === embedder.model;
  const queryVector = !query ? null : comparable ? (await embedder.embed([query], 'query'))[0] : (await localEmbedder.embed([query]))[0];

  // With no query, rank by how strongly a passage teaches the skills asked for.
  const focus = skillId ? new Set([skillId]) : wanted;
  const baseScore = (r: (typeof candidates)[number]) => {
    if (queryVector) return cosine(queryVector, comparable ? fromBlob(r.embedding) : localEmbed(r.text));
    return r.tags.find((t: TagRow) => !focus.size || focus.has(t.skillId))?.relevance ?? 0;
  };

  return candidates
    .map(r => ({
      ...r,
      score: baseScore(r) + (goal && covers(r.tags, interestSet) ? config.retrieval.interestBoost : 0),
    }))
    .sort((a, b) => b.score - a.score || a.chunkId - b.chunkId)
    .slice(0, limit)
    .map(({ chunkId, sourceId, sourceTitle, lake, text, score, tags }) => ({
      chunkId, sourceId, sourceTitle, lake, text, score,
      tags: tags.map(({ skillId, relevance }: TagRow) => ({ skillId, relevance })),
    }));
}
