import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db';
import { localEmbedder, type Embedder } from '../src/llm';
import { reembed } from '../src/lake/reembed';
import { fromBlob } from '../src/lake/vector';
import { seedAll } from '../src/seed/seed';

describe('reembed', () => {
  it('moves every stored passage to the current model and keeps the rest', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder });
    const before = db.prepare('SELECT id, text, source_id FROM chunks ORDER BY id').all();
    const other: Embedder = { model: 'other-model', live: true, embed: async texts => texts.map(t => [t.length, 1]) };

    expect(await reembed(db, other)).toEqual({ model: 'other-model', updated: before.length, total: before.length });
    expect(db.prepare('SELECT id, text, source_id FROM chunks ORDER BY id').all()).toEqual(before);
    const rows = db.prepare('SELECT text, embedding, embed_model FROM chunks').all() as { text: string; embedding: Buffer; embed_model: string }[];
    expect(rows.every(r => r.embed_model === 'other-model' && fromBlob(r.embedding)[0] === r.text.length)).toBe(true);

    // Nothing is stale the second time.
    expect((await reembed(db, other)).updated).toBe(0);
  });
});
