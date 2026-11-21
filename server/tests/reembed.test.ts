import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db';
import { localEmbedder, type Embedder } from '../src/llm';
import { reembed } from '../src/lake/reembed';
import { ingestSource, loadSkills } from '../src/lake/ingest';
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

  it('keeps material added while the embedding model is down, and embeds it once the model is back', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null });
    await reembed(db, { model: 'live-model', live: true, embed: async texts => texts.map(() => [1, 0]) });
    const down: Embedder = { model: 'live-model', live: true, embed: async () => { throw new Error('Service is overloaded'); } };
    const errors = console.error;
    console.error = () => {};
    const sourceId = await ingestSource(db, {
      userId: 1, lake: 'personal', type: 'youtube', title: 'Saved during an outage', text: 'Price elasticity measures how volume responds to price. '.repeat(30),
      reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
    }, { embedder: down, skills: loadSkills(db) }).finally(() => { console.error = errors; });
    const models = () => (db.prepare('SELECT DISTINCT embed_model AS m FROM chunks WHERE source_id = ?').all(sourceId) as { m: string }[]).map(r => r.m);
    expect(models()).toEqual([localEmbedder.model]);

    const back: Embedder = { model: 'live-model', live: true, embed: async texts => texts.map(() => [0, 1]) };
    const { updated } = await reembed(db, back);
    expect(updated).toBe((db.prepare('SELECT COUNT(*) AS n FROM chunks WHERE source_id = ?').get(sourceId) as { n: number }).n);
    expect(models()).toEqual(['live-model']);
  });
});
