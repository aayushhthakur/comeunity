import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db';
import { localEmbedder, passageInput, refusedBy, type Embedder } from '../src/llm';
import { reembed } from '../src/lake/reembed';
import { retrieve } from '../src/lake/retrieve';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { fromBlob } from '../src/lake/vector';
import { seedAll } from '../src/seed/seed';

describe('reembed', () => {
  it('moves every stored passage to the current model and keeps the rest', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null });
    const before = db.prepare('SELECT id, text, source_id FROM chunks ORDER BY id').all();
    const other: Embedder = { model: 'other-model', live: true, embed: async texts => texts.map(t => [t.length, 1]) };

    expect(await reembed(db, other)).toEqual({ model: 'other-model', updated: before.length, total: before.length, refused: 0 });
    expect(db.prepare('SELECT id, text, source_id FROM chunks ORDER BY id').all()).toEqual(before);
    const rows = db.prepare('SELECT text, embedding, embed_model FROM chunks').all() as { text: string; embedding: Buffer; embed_model: string }[];
    expect(rows.every(r => r.embed_model === 'other-model' && fromBlob(r.embedding)[0] === r.text.length)).toBe(true);

    // Nothing is stale the second time.
    expect((await reembed(db, other)).updated).toBe(0);
  });

  it('keeps what it finished when a later batch fails, and carries on from there', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null });
    const { id, body } = db.prepare('SELECT id, body FROM sources LIMIT 1').get() as { id: number; body: string };
    const copy = db.prepare(`INSERT INTO chunks (user_id, source_id, lake, ord, text, content_hash, embedding, embed_model) VALUES (0, ?, 'generic', ?, ?, ?, x'', 'none')`);
    for (let i = 0; i < 200; i++) copy.run(id, 1000 + i, body.slice(0, 200), `h${i}`);
    let calls = 0;
    const flaky: Embedder = { model: 'live-model', live: true, embed: async texts => { if (++calls === 2) throw new Error('Too Many Requests'); return texts.map(() => [1, 0]); } };
    await expect(reembed(db, flaky)).rejects.toThrow('Too Many Requests');
    const left = db.prepare(`SELECT COUNT(*) FROM chunks WHERE embed_model != 'live-model'`).pluck().get() as number;
    const total = db.prepare('SELECT COUNT(*) FROM chunks').pluck().get() as number;
    expect(left).toBeLessThan(total);
    expect((await reembed(db, flaky)).updated).toBe(left);
  });

  it('embeds a passage together with its document title, for a titled model', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
    const seen: string[] = [];
    const titled: Embedder = { model: 'titled-model', live: true, titled: true, embed: async texts => { seen.push(...texts); return texts.map(() => [1, 0]); } };
    await ingestSource(db, {
      userId: 1, lake: 'personal', type: 'youtube', title: 'Outthink: Strategic Intent', text: 'A core and an edge business, so the legacy culture does not slow the new one. '.repeat(12),
      reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
    }, { embedder: titled, skills: loadSkills(db), backup: titled });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(t => t.startsWith('Outthink: Strategic Intent\n'))).toBe(true);
    // The word-matching stand-in is not titled, so its stored vectors stay comparable with the seed's.
    expect(passageInput(localEmbedder, 'Title', 'text')).toBe('text');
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

  it('marks a passage the provider refuses, and keeps searching with the main model without it', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
    const refusedText = (db.prepare("SELECT c.text FROM chunks c JOIN sources s ON s.id = c.source_id WHERE s.slug = 'pricing-elasticity' ORDER BY c.id LIMIT 1").get() as { text: string }).text;
    // Like NVIDIA's content screening: a request holding that one passage is rejected.
    const screening: Embedder = {
      model: 'screened-model', live: true,
      embed: async texts => {
        if (texts.some(t => t === refusedText)) throw new Error('NVIDIA /embeddings failed: 422 {"error": {"message": "input rejected by content safety screening"}}');
        return texts.map(t => [t.length % 7, 1]);
      },
    };
    const result = await reembed(db, screening);
    expect(result.refused).toBe(1);
    expect(result.updated).toBe(result.total - 1);
    const marked = db.prepare('SELECT text FROM chunks WHERE embed_model = ?').all(refusedBy('screened-model')) as { text: string }[];
    expect(marked.map(r => r.text)).toEqual([refusedText]);
    // A refused passage is not retried.
    expect(await reembed(db, screening)).toMatchObject({ updated: 0, refused: 0 });

    const hits = await retrieve(db, { userId: 1, owners: ['system'], query: 'price elasticity', embedder: screening, backup: null, limit: 500 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every(h => h.scoredBy === 'screened-model')).toBe(true);
    expect(hits.some(h => h.text === refusedText)).toBe(false);
  });

  it('does not mark passages when the provider is only busy', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
    const busy: Embedder = { model: 'busy-model', live: true, embed: async () => { throw new Error('NVIDIA /embeddings failed: 503 Service is overloaded'); } };
    await expect(reembed(db, busy)).rejects.toThrow('503');
    expect((db.prepare('SELECT COUNT(*) AS n FROM chunks WHERE embed_model LIKE ?').get('refused:%') as { n: number }).n).toBe(0);
  });
});
