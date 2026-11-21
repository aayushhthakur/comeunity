import { describe, expect, it } from 'vitest';
import { config } from '@comeunity/shared';
import { openDb } from '../src/db';
import { localEmbedder } from '../src/llm';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { storedSummary, summarise, summaryWords } from '../src/lake/summary';
import { buildFeed } from '../src/routes/feed';
import { seedAll } from '../src/seed/seed';

const DEMO = 1;
const words = (n: number, word = 'pricing') => Array.from({ length: n }, () => word).join(' ');

async function setup(bodyWords: number) {
  const db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  const sourceId = await ingestSource(db, {
    userId: DEMO, lake: 'personal', type: 'youtube', url: null, title: 'A long talk on pricing', text: words(bodyWords),
    reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
  }, { embedder: localEmbedder, skills: loadSkills(db) });
  return { db, sourceId };
}

describe('feed articles', () => {
  it('sizes the article to the source, between the shortest and the longest', () => {
    expect(summaryWords(1000)).toBe(config.feed.summaryMinWords);
    expect(summaryWords(3500)).toBe(700);
    expect(summaryWords(50_000)).toBe(config.feed.summaryMaxWords);
  });

  it('writes the article once, keeps it under the student and leads the feed with it', async () => {
    const { db, sourceId } = await setup(3000);
    const paragraphs = Math.round(summaryWords(3000) / config.feed.summaryParagraphWords);
    let calls = 0;
    // One call for each part of the source, each answered with one paragraph.
    const chat = (async ({ system, user, fast }: { system: string; user: string; fast?: boolean }) => {
      calls++;
      expect(fast).toBe(true);
      expect(system).toContain(`paragraph ${calls} from part ${calls}`);
      expect(user).toContain(`Part ${calls} of ${paragraphs} of the source`);
      return words(config.feed.summaryParagraphWords, 'value');
    }) as any;
    const article = Array.from({ length: paragraphs }, () => words(config.feed.summaryParagraphWords, 'value')).join('\n\n');

    expect(await summarise(db, DEMO, sourceId, chat, true)).toBe(article);
    expect(await summarise(db, DEMO, sourceId, chat, true)).toBe(article);
    expect(calls).toBe(paragraphs);
    expect(db.prepare('SELECT user_id AS userId, written_by AS writtenBy FROM source_summaries WHERE source_id = ?').get(sourceId))
      .toEqual({ userId: DEMO, writtenBy: 'llm' });
    const item = buildFeed(db, DEMO).find(i => i.kind === 'capture' && i.sourceId === sourceId)!;
    expect(item.excerpt.startsWith('value value')).toBe(true);
  });

  it('stores nothing when there is no LLM, the LLM fails or it writes too little', async () => {
    const { db, sourceId } = await setup(3000);
    const never = (async () => { throw new Error('should not be called'); }) as any;
    expect(await summarise(db, DEMO, sourceId, never, false)).toBeNull();
    expect(await summarise(db, DEMO, sourceId, (async () => { throw new Error('down'); }) as any, true)).toBeNull();
    expect(await summarise(db, DEMO, sourceId, (async () => 'Too short.') as any, true)).toBeNull();
    expect(storedSummary(db, sourceId)).toBeNull();
  });

  it('leaves a short source and another student\'s source alone', async () => {
    const never = (async () => { throw new Error('should not be called'); }) as any;
    const short = await setup(config.feed.summarySkipWords);
    expect(await summarise(short.db, DEMO, short.sourceId, never, true)).toBeNull();
    const long = await setup(3000);
    expect(await summarise(long.db, DEMO + 1, long.sourceId, never, true)).toBeNull();
  });
});
