import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db';
import { localEmbedder } from '../src/llm';
import { illustrate, storedImage, type LeadImage } from '../src/lake/image';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { buildFeed } from '../src/routes/feed';
import { seedAll } from '../src/seed/seed';

const DEMO = 1;
const photo: LeadImage = { url: 'https://images.example/p.jpg', alt: 'A bank', photographer: 'A. Photographer', photographerUrl: 'https://example/a', photoUrl: 'https://example/p' };

async function setup() {
  const db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  const sourceId = await ingestSource(db, {
    userId: DEMO, lake: 'personal', type: 'article', url: null, title: 'How central banks set rates: a primer!', text: 'Rates and pricing. '.repeat(50),
    reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
  }, { embedder: localEmbedder, skills: loadSkills(db) });
  return { db, sourceId };
}

const setup2 = (db: ReturnType<typeof openDb>) => ingestSource(db, {
  userId: DEMO, lake: 'personal', type: 'article', url: null, title: 'Another piece on rates', text: 'Rates again. '.repeat(50),
  reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
}, { embedder: localEmbedder, skills: loadSkills(db) });

describe('feed lead photos', () => {
  it('searches once with the phrase the LLM writes, keeps the photo and shows it in the feed', async () => {
    const { db, sourceId } = await setup();
    const searched: string[] = [];
    const search = async (q: string) => { searched.push(q); return photo; };
    const chat = (async () => '"Central bank building."\n') as any;

    expect(await illustrate(db, DEMO, sourceId, search, chat, true, true)).toEqual(photo);
    expect(await illustrate(db, DEMO, sourceId, search, chat, true, true)).toEqual(photo);
    expect(searched).toEqual(['Central bank building']);

    // A second capture is told which photos are taken.
    const other = await setup2(db);
    let taken: string[] = [];
    await illustrate(db, DEMO, other, async (_q, t) => { taken = t; return null; }, chat, true, true);
    expect(taken).toEqual([photo.url]);
    expect(db.prepare('SELECT user_id AS userId, query FROM source_images WHERE source_id = ?').get(sourceId))
      .toEqual({ userId: DEMO, query: 'Central bank building' });
    const item = buildFeed(db, DEMO).find(i => i.kind === 'capture' && i.sourceId === sourceId)!;
    expect(item.kind === 'capture' && item.image).toEqual(photo);
  });

  it('searches on the title when there is no LLM or it fails', async () => {
    const { db, sourceId } = await setup();
    const searched: string[] = [];
    const search = async (q: string) => { searched.push(q); return null; };
    const never = (async () => { throw new Error('down'); }) as any;
    expect(await illustrate(db, DEMO, sourceId, search, never, false, true)).toBeNull();
    expect(await illustrate(db, DEMO, sourceId, search, never, true, true)).toBeNull();
    // Each search that finds nothing is repeated a word shorter.
    const tries = ['How central banks set', 'How central banks', 'How central', 'How'];
    expect(searched).toEqual([...tries, ...tries]);
  });

  it('stores nothing with no photo key, a failed search or another student\'s capture', async () => {
    const { db, sourceId } = await setup();
    const chat = (async () => 'bank') as any;
    const never = async () => { throw new Error('should not be called'); };
    expect(await illustrate(db, DEMO, sourceId, never, chat, true, false)).toBeNull();
    expect(await illustrate(db, DEMO + 1, sourceId, never, chat, true, true)).toBeNull();
    expect(await illustrate(db, DEMO, sourceId, async () => { throw new Error('Unsplash replied 403'); }, chat, true, true)).toBeNull();
    expect(storedImage(db, sourceId)).toBeNull();
  });
});
