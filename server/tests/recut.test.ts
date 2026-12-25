import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db';
import { localEmbedder, type Embedder } from '../src/llm';
import { recutAll, recutSource } from '../src/lake/recut';
import { retrieve } from '../src/lake/retrieve';
import { seedAll } from '../src/seed/seed';

const BODY = `# Growth\n\n${'Retention costs less than acquisition. '.repeat(20)}\n\n# Pricing\n\n${'A price floor covers cost. '.repeat(50)}`;

// A document stored the way the old splitter stored it: no headings, no positions.
async function withOldDocument() {
  const db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  const { lastInsertRowid: source } = db.prepare(`INSERT INTO sources (user_id, lake, title, type, body, review_status, created_by, captured_at)
    VALUES (1, 'personal', 'Old notes', 'doc', ?, 'approved', 'student', '2026-01-01')`).run(BODY);
  const flat = BODY.replace(/\s+/g, ' ').trim();
  const at = flat.indexOf('# Pricing');
  const cuts = [flat.slice(0, at).trim(), flat.slice(at - 60).trim()];
  const [skillA, skillB] = db.prepare('SELECT id FROM skills ORDER BY id LIMIT 2').pluck().all() as string[];
  const ids = [];
  for (const [ord, text] of cuts.entries()) {
    const [vector] = await localEmbedder.embed([text]);
    const id = Number(db.prepare(`INSERT INTO chunks (user_id, source_id, lake, ord, text, content_hash, embedding, embed_model) VALUES (1, ?, 'personal', ?, ?, ?, ?, ?)`)
      .run(source, ord, text, `old${ord}`, Buffer.from(Float32Array.from(vector).buffer), localEmbedder.model).lastInsertRowid);
    db.prepare('INSERT INTO chunk_skill_tags VALUES (1, ?, ?, ?)').run(id, ord ? skillB : skillA, 0.9);
    ids.push(id);
  }
  return { db, source: Number(source), ids, skillA, skillB };
}

describe('recut', () => {
  it('cuts a stored document at its headings, carrying tags and test questions over', async () => {
    const { db, source, ids, skillA, skillB } = await withOldDocument();
    const question = db.prepare('SELECT id FROM questions LIMIT 1').pluck().get();
    db.prepare('UPDATE questions SET source_chunk_id = ? WHERE id = ?').run(ids[1], question);
    await recutSource(db, source, null);

    const rows = db.prepare('SELECT id, section, text FROM chunks WHERE source_id = ? ORDER BY ord').all(source) as { id: number; section: string; text: string }[];
    expect(new Set(rows.map(r => r.section))).toEqual(new Set(['Growth', 'Pricing']));
    const tags = (id: number) => db.prepare('SELECT skill_id FROM chunk_skill_tags WHERE chunk_id = ?').pluck().all(id);
    expect(tags(rows[0].id)).toContain(skillA);
    expect(tags(rows.at(-1)!.id)).toEqual([skillB]);
    const moved = db.prepare('SELECT source_chunk_id FROM questions WHERE id = ?').pluck().get(question);
    expect(rows.find(r => r.id === moved)?.section).toBe('Pricing');
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('leaves a document that has no headings exactly as it was', async () => {
    const { db, source } = await withOldDocument();
    const rows = () => db.prepare('SELECT * FROM chunks WHERE source_id != ? ORDER BY id').all(source);
    const before = rows();
    await recutAll(db, null);
    expect(rows()).toEqual(before);
  });

  it('changes nothing the second time', async () => {
    const { db } = await withOldDocument();
    await recutAll(db, null);
    const all = () => db.prepare('SELECT id, text FROM chunks ORDER BY id').all();
    const once = all();
    await recutAll(db, null);
    expect(all()).toEqual(once);
  });

  it('gives changed passages the backup model\'s vector, embedded with their headings', async () => {
    const { db, source } = await withOldDocument();
    const seen: string[] = [];
    const backup: Embedder = { model: 'small', live: true, titled: true, embed: async t => { seen.push(...t); return t.map(() => [1, 0]); } };
    await recutSource(db, source, backup);
    expect(seen[0].startsWith('Old notes\nGrowth\n')).toBe(true);
    expect(db.prepare('SELECT DISTINCT backup_model FROM chunks WHERE source_id = ?').pluck().all(source)).toEqual(['small']);
  });

  it('hands back the section around a passage, and only the passage when asked', async () => {
    const { db, source } = await withOldDocument();
    await recutSource(db, source, null);
    const find = async (contextChars?: number) => (await retrieve(db, { userId: 1, query: 'price floor cost', embedder: localEmbedder, backup: null, contextChars, limit: 50 })).find(h => h.sourceId === source)!;
    const wide = await find();
    expect(wide.context!.length).toBeGreaterThan(wide.text.length);
    expect(wide.context).not.toContain('Retention');
    const narrow = await find(0);
    expect(narrow.context).toBe(narrow.text);
  });
});
