import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder, localEmbed, localEmbedder, refusedBy, type Embedder } from '../llm';
import { backupEmbedder } from './backup';
import { contextOf, readable } from './chunk';
import { COPY_OF_READABLE, COPY_OF_SUBSCRIBED, FROM_SUBSCRIBED } from './copy';
import { IN_USE } from './record';
import { isProblem, mentions, within } from './topics';
import { cosine, fromBlob } from './vector';

export type OwnerType = 'student' | 'system' | 'professor';

export interface RetrievalRequest {
  userId: number;
  // Which owners to read from. Professor material is shared with every student, but
  // only when a caller asks for it: answers and tests do, nothing that lists content does.
  // With it, a student's library copy of a material gives way to the original.
  owners?: OwnerType[];
  // Read only the professors this student subscribes to. Ask does; without it, every professor.
  subscribedOnly?: boolean;
  // Accepted so callers can pass it now. Has no effect until Phase 8 adds tiers.
  tier?: 'free' | 'paid';
  domain?: string;
  // Interests alone filter. With a goal, the goal's skills are included too and
  // interests boost the ranking instead.
  interests?: string[];
  goal?: { skillIds: string[] } | null;
  query?: string;
  skillId?: string;
  // Only passages with these labels (ids from topics.ts), and nothing when there are none:
  // the caller decides whether to look wider. An industry takes in the ones inside it.
  // `mentions` is a word or phrase, such as a product, in the passage, its headings or title.
  about?: { industry?: string; problem?: string; mentions?: string };
  // Only passages with no problem label, which no `about` search for a problem can reach.
  unlabelled?: boolean;
  limit?: number;
  embedder?: Embedder;
  // The model on this machine, used when `embedder` can't be reached. Defaults to backupEmbedder().
  backup?: Embedder | null;
  // Told why the search did not use the main model, when it did not.
  onFallback?: (why: string) => void;
  // How much of the section around a passage to return with it. Defaults to ask.contextChars.
  contextChars?: number;
}

export interface RetrievalHit {
  chunkId: number;
  sourceId: number;
  sourceTitle: string;
  lake: 'generic' | 'personal' | 'professor';
  text: string;
  // The headings the passage sits under, and the part of the document the writer reads for
  // it: its section, or as much of a long one as fits. The passage itself when neither is stored.
  section: string | null;
  context?: string;
  // The type and industry of a case, when Ask looks them up.
  subject?: string;
  score: number;
  // The model the score came from. When some passages are not embedded by the current
  // model yet, every passage is compared offline, by shared words, and this says so.
  scoredBy: string;
  tags: { skillId: string; relevance: number }[];
}

type TagRow = RetrievalHit['tags'][number] & { domain: string };

// The one retrieval lookup for every reader. A student only ever gets system content
// and their own, never another student's. Brute-force cosine, fine at demo scale.
export async function retrieve(
  db: DB,
  {
    userId, owners = ['system', 'student'], subscribedOnly = false, domain, interests = [], goal = null, query, skillId, about, unlabelled = false,
    limit = config.lake.searchLimit, embedder = getEmbedder(), backup = backupEmbedder(), onFallback,
    contextChars = config.ask.contextChars,
  }: RetrievalRequest,
): Promise<RetrievalHit[]> {
  const allowed = [
    ...(owners.includes('system') ? [`u.owner_type = 'system'`] : []),
    ...(owners.includes('student') ? [`(u.owner_type = 'student' AND c.user_id = @userId${owners.includes('professor') ? ` AND NOT ${subscribedOnly ? COPY_OF_SUBSCRIBED : COPY_OF_READABLE}` : ''})`] : []),
    ...(owners.includes('professor') ? [`(c.lake = 'professor'${subscribedOnly ? ` AND ${FROM_SUBSCRIBED}` : ''})`] : []),
  ];
  if (!allowed.length) return [];
  const industries = about?.industry ? within(about.industry) : [];
  if (about?.industry && !industries.length) throw new Error(`No industry called ${about.industry}`);
  if (about?.problem && !isProblem(about.problem)) throw new Error(`No problem called ${about.problem}`);
  const labelled = (kind: string, rest = '') => `EXISTS (SELECT 1 FROM chunk_labels l WHERE l.chunk_id = c.id AND l.kind = '${kind}'${rest})`;
  const topical = [
    ...(industries.length ? [labelled('industry', ' AND l.label IN (SELECT value FROM json_each(@industries))')] : []),
    ...(about?.problem ? [labelled('problem', ' AND l.label = @problem')] : []),
    ...(unlabelled ? [`NOT ${labelled('problem')}`] : []),
  ].map(sql => ` AND ${sql}`).join('');

  const rows = db.prepare(`
    SELECT c.id AS chunkId, c.source_id AS sourceId, s.title AS sourceTitle, c.lake, c.text, c.embedding, c.embed_model AS embedModel,
           c.backup_embedding AS backupEmbedding, c.backup_model AS backupModel,
           c.section, c.start_at AS start, c.end_at AS end, c.section_start AS sectionStart, c.section_end AS sectionEnd
    FROM chunks c JOIN sources s ON s.id = c.source_id JOIN users u ON u.id = c.user_id
    WHERE ${IN_USE} AND (${allowed.join(' OR ')})${topical}`)
    .all({ userId, industries: JSON.stringify(industries), problem: about?.problem ?? null }) as any[];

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
    .filter(r => !about?.mentions || mentions(`${r.sourceTitle} ${r.section ?? ''} ${r.text}`, about.mentions))
    // A passage belongs to the domain of the skill it is most relevant to.
    .filter(r => !domain || r.tags[0]?.domain === domain)
    .filter(r => !skillId || covers(r.tags, new Set([skillId])))
    .filter(r => !wanted.size || covers(r.tags, wanted));
  if (!candidates.length) return [];

  // Vectors from different models are not comparable, so one model scores every passage:
  // the main embedding model; the backup model on this machine when the main one can't be
  // reached or has not embedded every passage yet (or there is no key); else shared words.
  // A passage the main model refused to embed doesn't count as not embedded yet: its
  // search goes ahead without it.
  type Row = (typeof candidates)[number];
  let scored = candidates;
  const main = { by: embedder, model: (r: Row) => r.embedModel, blob: (r: Row) => r.embedding };
  const local = backup ? [{ by: backup, model: (r: Row) => r.backupModel, blob: (r: Row) => r.backupEmbedding }] : [];
  let scoredBy = localEmbedder.model;
  let queryVector: ArrayLike<number> | null = null;
  let vectorOf = (r: Row): ArrayLike<number> => localEmbed(r.text);
  if (query) {
    for (const way of embedder.live ? [main, ...local] : [...local, main]) {
      if (!candidates.every(r => way.model(r) === way.by.model || way.model(r) === refusedBy(way.by.model))) {
        if (way.by.live) onFallback?.(`some passages are not embedded by ${way.by.model} yet`);
        continue;
      }
      try {
        queryVector = (await way.by.embed([query], 'query'))[0];
        vectorOf = r => fromBlob(way.blob(r));
        scoredBy = way.by.model;
        scored = candidates.filter(r => way.model(r) === way.by.model);
        break;
      } catch (err) {
        if (!way.by.live) throw err;
        onFallback?.(`${way.by.model} could not be reached: ${(err as Error).message}`);
      }
    }
    queryVector ??= localEmbed(query);
  }

  // With no query, rank by how strongly a passage teaches the skills asked for.
  const focus = skillId ? new Set([skillId]) : wanted;
  const baseScore = (r: (typeof candidates)[number]) => {
    if (queryVector) return cosine(queryVector, vectorOf(r));
    return r.tags.find((t: TagRow) => !focus.size || focus.has(t.skillId))?.relevance ?? 0;
  };

  const bodyOf = db.prepare('SELECT body FROM sources WHERE id = ?').pluck();
  const contextFor = (r: Row): string => {
    if (r.start === null || !contextChars) return r.text;
    const body = bodyOf.get(r.sourceId) as string;
    const { start, end } = contextOf(body, r, contextChars);
    return readable(body.slice(start, end));
  };

  return scored
    .map(r => ({
      ...r,
      score: baseScore(r) + (goal && covers(r.tags, interestSet) ? config.retrieval.interestBoost : 0),
    }))
    .sort((a, b) => b.score - a.score || a.chunkId - b.chunkId)
    .slice(0, limit)
    .map(({ score, tags, ...r }) => ({
      chunkId: r.chunkId, sourceId: r.sourceId, sourceTitle: r.sourceTitle, lake: r.lake, text: r.text,
      section: r.section, context: contextFor(r as Row), score, scoredBy,
      tags: tags.map(({ skillId, relevance }: TagRow) => ({ skillId, relevance })),
    }));
}
