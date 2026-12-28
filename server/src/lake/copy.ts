import type { DB } from '../db';
import { matchSourceToCards } from '../sprint/match';
import { refreshPersonalEdges } from './edges';
import { labelInBackground } from './label';
import { summariseInBackground } from './summary';

// SQL that is true for a passage `c` of a library copy whose professor's original can still
// be read. A search over both lakes skips it, so the same text doesn't fill two places in an
// answer and the professor stays named as its source.
const copyOfReadable = (original = '') => `EXISTS (
  SELECT 1 FROM library_copies k JOIN sources o ON o.id = k.original_id
  WHERE k.source_id = c.source_id AND o.review_status != 'rejected'${original})`;
export const COPY_OF_READABLE = copyOfReadable();

// The same for a search that reads only the professors student @userId subscribes to: after
// unsubscribing, the original is out of reach and the student's copy counts again.
const subscribed = (professor: string) => `${professor} IN (SELECT professor_id FROM professor_subscriptions WHERE user_id = @userId)`;
export const COPY_OF_SUBSCRIBED = copyOfReadable(` AND ${subscribed('o.user_id')}`);
export const FROM_SUBSCRIBED = subscribed('c.user_id');

// Everything about a stored passage except its id, its owner and its lake.
const PASSAGE = 'ord, text, content_hash, embedding, embed_model, backup_embedding, backup_model, section, start_at, end_at, section_start, section_end, labelled_by';

// Puts a copy of a professor's material in a student's personal lake. The passages, their
// fingerprints, tags and labels are copied as stored, so nothing is sent to a model for it.
// The caller has checked that the student may read the original.
export function copyToLibrary(db: DB, userId: number, originalId: number): { sourceId: number; duplicate: boolean } {
  const copy = db.transaction(() => {
    const had = db.prepare('SELECT source_id AS id FROM library_copies WHERE user_id = ? AND original_id = ?').get(userId, originalId) as { id: number } | undefined;
    if (had) return { sourceId: had.id, duplicate: true };

    const sourceId = Number(db.prepare(`
      INSERT INTO sources (user_id, lake, url, title, type, primary_skill, difficulty, body, review_status, created_by, captured_at, description)
      SELECT @userId, 'personal', url, title, type, primary_skill, difficulty, body, review_status, created_by, @at, description
      FROM sources WHERE id = @originalId`).run({ userId, originalId, at: new Date().toISOString() }).lastInsertRowid);
    db.prepare(`
      INSERT INTO library_copies (source_id, user_id, professor_id, original_id)
      SELECT ?, ?, user_id, id FROM sources WHERE id = ?`).run(sourceId, userId, originalId);

    const passage = db.prepare(`INSERT INTO chunks (user_id, source_id, lake, ${PASSAGE}) SELECT ?, ?, 'personal', ${PASSAGE} FROM chunks WHERE id = ?`);
    const tags = db.prepare('INSERT INTO chunk_skill_tags (user_id, chunk_id, skill_id, relevance) SELECT ?, ?, skill_id, relevance FROM chunk_skill_tags WHERE chunk_id = ?');
    const labels = db.prepare('INSERT INTO chunk_labels (user_id, chunk_id, kind, label) SELECT ?, ?, kind, label FROM chunk_labels WHERE chunk_id = ?');
    for (const id of db.prepare('SELECT id FROM chunks WHERE source_id = ? ORDER BY ord').pluck().all(originalId) as number[]) {
      const { lastInsertRowid } = passage.run(userId, sourceId, id);
      tags.run(userId, lastInsertRowid, id);
      labels.run(userId, lastInsertRowid, id);
    }

    // The feed's article is the same for every student, so one already written is reused.
    db.prepare(`
      INSERT INTO source_summaries (source_id, user_id, summary, written_by, created_at)
      SELECT ?, ?, m.summary, m.written_by, m.created_at
      FROM source_summaries m JOIN library_copies k ON k.source_id = m.source_id WHERE k.original_id = ? LIMIT 1`).run(sourceId, userId, originalId);
    return { sourceId, duplicate: false };
  })();

  if (!copy.duplicate) {
    refreshPersonalEdges(db, userId);
    matchSourceToCards(db, userId, copy.sourceId);
    summariseInBackground(db, userId, [copy.sourceId]);
    // For an original copied before its own labels were in.
    labelInBackground(db, copy.sourceId);
  }
  return copy;
}
