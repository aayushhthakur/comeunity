import { isInterviewerGuide } from './cases';
import type { DB } from '../db';
import { localEmbedder, passageInput, type Embedder } from '../llm';
import { backupEmbedder } from './backup';
import { passageHash } from './cache';
import { placeOf, splitDocument } from './chunk';
import { loadSkills } from './ingest';
import { saveLabels } from './label';
import { localTag, type Tags } from './tag';
import { toBlob } from './vector';

interface OldChunk {
  id: number; user_id: number; lake: string; text: string; content_hash: string;
  embedding: Buffer; embed_model: string; backup_embedding: Buffer | null; backup_model: string | null;
  start_at: number | null; end_at: number | null; labelled_by: string | null;
}

// Where each stored passage sits in the document. Passages stored before positions were
// kept were cut from the text with every run of white space made one space.
function positions(body: string, chunks: { text: string; place: { start: number; end: number } | null }[]): ({ start: number; end: number } | null)[] {
  const at: number[] = [];
  let flat = '';
  for (let i = 0; i < body.length; i++) {
    const space = /\s/.test(body[i]);
    if (space && (!flat || flat.endsWith(' '))) continue;
    flat += space ? ' ' : body[i];
    at.push(i);
  }
  let from = 0;
  return chunks.map(c => {
    if (c.place) return { start: c.place.start, end: c.place.end };
    const found = flat.indexOf(c.text, from);
    if (found < 0) return null;
    from = found + 1;
    return { start: at[found], end: at[found + c.text.length - 1] + 1 };
  });
}

// Cuts one stored document again with the current splitter, in place. The document, its
// reads, card links and summary are untouched. No model is asked for tags: a new passage
// takes the strongest tag of each skill, and every label, from the old passages it overlaps, and a test
// question moves to the new passage that shares most with its old one. An unchanged
// passage keeps its vectors, and a document that would be cut the same way is left alone. A changed one gets the backup model's fingerprint now and
// waits for `reembed` (or the server's catch-up) to get the main model's.
export async function recutSource(db: DB, sourceId: number, backup: Embedder | null = backupEmbedder()): Promise<{ before: number; after: number }> {
  const source = db.prepare('SELECT title, body, primary_skill AS skill FROM sources WHERE id = ?').get(sourceId) as { title: string; body: string; skill: string | null };
  const old = db.prepare('SELECT * FROM chunks WHERE source_id = ? ORDER BY ord').all(sourceId) as OldChunk[];
  const passages = splitDocument(source.body);
  const hashes = passages.map(passageHash);
  const same = old.length === passages.length && old.every((c, i) => c.content_hash === hashes[i] && c.start_at === (passages[i].place?.start ?? null) && c.end_at === (passages[i].place?.end ?? null));
  if (!old.length || !passages.length || same) return { before: old.length, after: old.length };

  const where = positions(source.body, old.map(c => ({ text: c.text, place: c.start_at === null || c.end_at === null ? null : { start: c.start_at, end: c.end_at } })));
  const now = positions(source.body, passages);
  const shared = (i: number, n: number) => {
    const o = where[i];
    const p = now[n];
    return o && p ? Math.max(0, Math.min(o.end, p.end) - Math.max(o.start, p.start)) : 0;
  };
  const tagsOf = db.prepare('SELECT skill_id AS skill, relevance FROM chunk_skill_tags WHERE chunk_id = ?');
  const oldTags = old.map(c => tagsOf.all(c.id) as { skill: string; relevance: number }[]);
  const labelsOf = db.prepare('SELECT kind, label FROM chunk_labels WHERE chunk_id = ?');
  const oldLabels = old.map(c => labelsOf.all(c.id) as { kind: string; label: string }[]);
  const skills = loadSkills(db);

  const kept = new Map(old.map(c => [c.content_hash, c]));
  const fresh = passages.map((p, i) => ({ p, i })).filter(({ i }) => !kept.has(hashes[i]) || (backup && kept.get(hashes[i])!.backup_model !== backup.model));
  const inputs = fresh.map(({ p }) => (backup ? passageInput(backup, source.title, p.text, p.section) : ''));
  const vectors = backup && inputs.length ? await backup.embed(inputs) : [];
  const backupOf = new Map(fresh.map(({ i }, n) => [i, vectors[n]]));
  const standIn = await localEmbedder.embed(passages.map(p => p.text));

  db.transaction(() => {
    const insert = db.prepare(`
      INSERT INTO chunks (user_id, source_id, lake, ord, text, content_hash, embedding, embed_model, backup_embedding, backup_model,
                          section, start_at, end_at, section_start, section_end)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertTag = db.prepare('INSERT INTO chunk_skill_tags (user_id, chunk_id, skill_id, relevance) VALUES (?, ?, ?, ?)');
    const { user_id: userId, lake } = old[0];
    const ids = passages.map((p, i) => {
      const twin = kept.get(hashes[i]);
      const vector = backupOf.get(i);
      const { lastInsertRowid } = insert.run(
        userId, sourceId, lake, i, p.text, hashes[i],
        twin?.embedding ?? toBlob(standIn[i]), twin?.embed_model ?? localEmbedder.model,
        vector ? toBlob(vector) : twin?.backup_embedding ?? null, vector ? backup!.model : twin?.backup_model ?? null,
        p.section, ...placeOf(p));
      const tags: Tags = {};
      const over = old.map((_, n) => n).filter(n => shared(n, i) > 0);
      for (const n of over) for (const t of oldTags[n]) tags[t.skill] = Math.max(tags[t.skill] ?? 0, t.relevance);
      const chosen = over.length ? tags : localTag(p.text, skills, source.skill ?? undefined);
      for (const [skill, relevance] of Object.entries(chosen)) insertTag.run(userId, lastInsertRowid, skill, relevance);
      const labels = over.flatMap(n => oldLabels[n]);
      saveLabels(db, Number(lastInsertRowid), {
        industries: labels.filter(l => l.kind === 'industry').map(l => l.label),
        problems: labels.filter(l => l.kind === 'problem').map(l => l.label),
      }, over.length && over.every(n => old[n].labelled_by) ? old[over[0]].labelled_by : null);
      return Number(lastInsertRowid);
    });
    const move = db.prepare('UPDATE questions SET source_chunk_id = ? WHERE source_chunk_id = ?');
    old.forEach((c, n) => {
      const best = passages.reduce((top, _, i) => (shared(n, i) > shared(n, top) ? i : top), 0);
      move.run(where[n] ? ids[best] : ids[Math.min(n, ids.length - 1)], c.id);
    });
    const remove = db.prepare('DELETE FROM chunks WHERE id = ?');
    for (const c of old) remove.run(c.id);
  })();
  return { before: old.length, after: passages.length };
}

export async function recutAll(db: DB, backup: Embedder | null = backupEmbedder(), onSource?: (done: number, total: number) => void) {
  // The interviewer guides stay as they are: cutting them again would drop their vectors and
  // send their text out once more, and a business question leaves them out anyway.
  const ids = (db.prepare('SELECT id, title FROM sources ORDER BY id').all() as { id: number; title: string }[])
    .filter(s => !isInterviewerGuide(s.title)).map(s => s.id);
  let before = 0, after = 0;
  for (const [i, id] of ids.entries()) {
    const cut = await recutSource(db, id, backup);
    before += cut.before;
    after += cut.after;
    onSource?.(i + 1, ids.length);
  }
  return { sources: ids.length, before, after };
}
