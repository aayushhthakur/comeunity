import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { localEmbedder, passageInput, type Embedder } from '../llm';
import { backupEmbedder } from './backup';
import { placeOf, splitDocument, type Passage } from './chunk';
import { passageHash, type LakeCache } from './cache';
import { ownLabels, saveLabels } from './label';
import { tagChunks, activeTagger, LOCAL_TAGGER, type SkillRef, type Tags } from './tag';
import type { SourceRecord } from './record';
import { fromBlob, toBlob } from './vector';

export interface IngestInput extends Partial<Omit<SourceRecord, 'url'>> {
  userId: number;
  lake: 'generic' | 'personal' | 'professor';
  title: string;
  type: 'primer' | 'youtube' | 'article' | 'pdf' | 'slides' | 'video' | 'doc';
  text: string;
  url?: string | null;
  slug?: string | null;
  primarySkill?: string | null;
  difficulty?: number | null;
  reviewStatus: 'approved' | 'needs_review' | 'rejected';
  createdBy: 'human' | 'ai' | 'student' | 'professor';
  capturedAt: string;
  // Goes to the waiting area: only the text is stored, and nothing is sent to a model
  // until `releaseSource`.
  held?: boolean;
}

// How far adding one source has got, for a progress bar: passages tagged so far, then
// the embedding, then the write.
export interface IngestProgress { stage: 'tagging' | 'embedding' | 'saving'; done: number; total: number }

export function loadSkills(db: DB): SkillRef[] {
  return (db.prepare('SELECT id, name, description, keywords FROM skills ORDER BY id').all() as any[])
    .map(s => ({ ...s, keywords: JSON.parse(s.keywords) }));
}

interface IngestDeps { embedder: Embedder; skills: SkillRef[]; cache?: LakeCache; onProgress?: (progress: IngestProgress) => void; backup?: Embedder | null }

// The one store-and-tag pipeline: chunk, embed, tag, write. Generic primers and
// captured content both go through it, so the lake is built by the real code.
export async function ingestSource(db: DB, input: IngestInput, deps: IngestDeps) {
  const insert = () => Number(db.prepare(`
    INSERT INTO sources (user_id, lake, url, slug, title, type, primary_skill, difficulty, body, review_status, created_by, captured_at,
                         held, author, permission, permission_note, review_by)
    VALUES (@userId, @lake, @url, @slug, @title, @type, @primarySkill, @difficulty, @text, @reviewStatus, @createdBy, @capturedAt,
            @held, @author, @permission, @permissionNote, @reviewBy)
  `).run({
    url: null, slug: null, primarySkill: null, difficulty: null, author: null, permission: null, permissionNote: null, reviewBy: null,
    ...input, held: input.held ? 1 : 0,
  }).lastInsertRowid);
  if (input.held) return insert();

  const write = await preparePassages(db, input, deps);
  return db.transaction(() => {
    const sourceId = insert();
    write(sourceId);
    return sourceId;
  })();
}

// Approves a document and takes it out of the waiting area. One that was never cut into
// passages goes through the pipeline first, and only then does Ask see it, all at once.
export async function releaseSource(db: DB, sourceId: number, deps: IngestDeps) {
  const source = db.prepare('SELECT user_id AS userId, lake, title, body AS text, primary_skill AS primarySkill FROM sources WHERE id = ?')
    .get(sourceId) as Pick<IngestInput, 'userId' | 'lake' | 'title' | 'text' | 'primarySkill'>;
  const cut = db.prepare('SELECT 1 FROM chunks WHERE source_id = ? LIMIT 1').get(sourceId);
  const write = cut ? null : await preparePassages(db, source, deps);
  db.transaction(() => {
    write?.(sourceId);
    db.prepare(`UPDATE sources SET review_status = 'approved', held = 0, reviewed_at = ? WHERE id = ?`).run(new Date().toISOString(), sourceId);
  })();
}

// Cuts, tags and embeds a document's text, and returns the write that stores the passages.
async function preparePassages(db: DB, input: Pick<IngestInput, 'userId' | 'lake' | 'title' | 'text' | 'primarySkill'>, deps: IngestDeps) {
  const { embedder, skills, cache, onProgress } = deps;
  const backup = deps.backup === undefined ? backupEmbedder() : deps.backup;
  const passages = splitDocument(input.text);

  const resolved: { passage: Passage; text: string; hash: string; vector: Buffer; model: string; tags: Tags }[] = [];
  const toEmbed: number[] = [];
  const toTag: number[] = [];
  for (const [i, passage] of passages.entries()) {
    const { text } = passage;
    const hash = passageHash(passage);
    const hit = cache?.[hash];
    // An offline run reuses whatever is cached. A live run replaces offline vectors.
    const usableEmbedding = hit && (hit.embedModel === embedder.model || !embedder.live);
    const usableTags = hit && (hit.tagger !== LOCAL_TAGGER || activeTagger() === LOCAL_TAGGER);
    if (!usableTags) toTag.push(i);
    resolved.push({
      passage, text, hash, tags: usableTags ? hit.tags : {},
      vector: usableEmbedding ? Buffer.from(hit.embedding, 'base64') : Buffer.alloc(0),
      model: usableEmbedding ? hit.embedModel : embedder.model,
    });
    if (!usableEmbedding) toEmbed.push(i);
  }

  if (toTag.length) {
    const total = toTag.length;
    onProgress?.({ stage: 'tagging', done: 0, total });
    const tagged = await tagChunks(toTag.map(i => resolved[i].text), skills, input.primarySkill ?? undefined,
      done => onProgress?.({ stage: 'tagging', done, total }));
    toTag.forEach((i, n) => { resolved[i].tags = tagged[n]; });
  }

  if (toEmbed.length) {
    onProgress?.({ stage: 'embedding', done: 0, total: toEmbed.length });
    let by = embedder;
    let vectors: number[][];
    try {
      vectors = await embedder.embed(toEmbed.map(i => passageInput(embedder, input.title, resolved[i].text, resolved[i].passage.section)));
    } catch (err) {
      // Material is never lost to an embedding outage. It is stored with offline vectors,
      // which catchUpEmbeddings replaces once the model answers again.
      if (!embedder.live) throw err;
      console.error(`Embedding failed, storing with offline vectors for now: ${(err as Error).message}`);
      by = localEmbedder;
      vectors = await localEmbedder.embed(toEmbed.map(i => resolved[i].text));
    }
    toEmbed.forEach((i, n) => { resolved[i].vector = toBlob(vectors[n]); resolved[i].model = by.model; });
  }

  // Every passage also gets the backup model's fingerprint, so search still works by
  // meaning when the main model can't be reached. If the backup fails too, the catch-up
  // in reembed.ts fills it in later.
  let backupVectors: number[][] | null = null;
  if (backup && resolved.length) {
    try {
      backupVectors = await backup.embed(resolved.map(r => passageInput(backup, input.title, r.text, r.passage.section)));
    } catch (err) {
      console.error(`Backup embedding failed, it is filled in later: ${(err as Error).message}`);
    }
  }

  onProgress?.({ stage: 'saving', done: 0, total: 1 });
  // The model's labels come later, from labelInBackground, so they never hold up an upload.
  const labels = ownLabels({ title: input.title, body: input.text, primarySkill: input.primarySkill ?? null });
  return (sourceId: number) => {
    const insertChunk = db.prepare(`
      INSERT INTO chunks (user_id, source_id, lake, ord, text, content_hash, embedding, embed_model, backup_embedding, backup_model,
                          section, start_at, end_at, section_start, section_end)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertTag = db.prepare('INSERT INTO chunk_skill_tags (user_id, chunk_id, skill_id, relevance) VALUES (?, ?, ?, ?)');
    resolved.forEach((chunk, ord) => {
      const { lastInsertRowid: chunkId } = insertChunk.run(
        input.userId, sourceId, input.lake, ord, chunk.text, chunk.hash, chunk.vector, chunk.model,
        backupVectors ? toBlob(backupVectors[ord]) : null, backupVectors ? backup!.model : null,
        chunk.passage.section, ...placeOf(chunk.passage));
      for (const [skillId, relevance] of Object.entries(chunk.tags)) {
        insertTag.run(input.userId, chunkId, skillId, relevance);
      }
      saveLabels(db, Number(chunkId), labels, labels.by);
      if (cache) {
        cache[chunk.hash] = {
          embedding: chunk.vector.toString('base64'),
          embedModel: chunk.model,
          tags: chunk.tags,
          tagger: cache[chunk.hash]?.tags === chunk.tags ? cache[chunk.hash].tagger : activeTagger(),
        };
      }
    });
  };
}

// Best relevance per skill across a source's passages; the source is aligned if
// any skill reaches the threshold.
export function sourceAlignment(db: DB, sourceId: number) {
  const rows = db.prepare(`
    SELECT t.skill_id AS skillId, MAX(t.relevance) AS relevance
    FROM chunk_skill_tags t JOIN chunks c ON c.id = t.chunk_id
    WHERE c.source_id = ? GROUP BY t.skill_id ORDER BY relevance DESC`).all(sourceId) as { skillId: string; relevance: number }[];
  return { tags: rows, aligned: rows.some(r => r.relevance >= config.lake.alignmentThreshold) };
}


// Removes a source with its passages, their tags and fingerprints, its card links, reads,
// summary and photo. Test questions already written from its passages stay, without the
// link to the passage, so past attempts keep their history.
export function removeSource(db: DB, sourceId: number) {
  db.transaction(() => {
    db.prepare('UPDATE questions SET source_chunk_id = NULL WHERE source_chunk_id IN (SELECT id FROM chunks WHERE source_id = ?)').run(sourceId);
    db.prepare('DELETE FROM sources WHERE id = ?').run(sourceId);
  })();
}
