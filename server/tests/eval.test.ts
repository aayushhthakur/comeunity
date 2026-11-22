import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { seedAll } from '../src/seed/seed';
import { loadCoursePack } from '../src/eval/pack';
import { runCase, scoreCase, summarise, type EvalCase } from '../src/eval/ask';

const CASE: EvalCase = {
  id: 'floor', category: 'professor', turns: ['How do I set a price floor?'],
  expect: { sources: ['lecture', 'pricing-three-references'], also: ['pricing-tactics'], mentions: [['floor'], ['willingness to pay', 'value']] },
};

describe('scoring one eval case', () => {
  it('passes only when every expected source is cited, nothing unexpected is, and every mention is made', () => {
    const good = { answer: 'The floor is cost, the ceiling is value.', answeredBy: 'gemini', sent: ['lecture', 'pricing-three-references'], cited: ['lecture', 'pricing-three-references', 'pricing-tactics'] };
    expect(scoreCase(CASE, good)).toMatchObject({ retrievalRecall: 1, citationRecall: 1, citationPrecision: 1, mentions: 1, passed: true });

    const partial = { ...good, answer: 'The floor is cost.', cited: ['lecture', 'ops-capacity'] };
    expect(scoreCase(CASE, partial)).toMatchObject({ citationRecall: 0.5, citationPrecision: 0.5, mentions: 0.5, passed: false, missedMentions: [['willingness to pay', 'value']] });
  });

  it('scores a question that gets no answer as nothing cited, and a not-covered question by whether it was left unanswered', () => {
    const none = { answer: 'Nothing covers that.', answeredBy: 'none', sent: ['lecture'], cited: [] };
    expect(scoreCase(CASE, none)).toMatchObject({ retrievalRecall: 0.5, citationRecall: 0, citationPrecision: null, mentions: 0, passed: false });
    const offTopic: EvalCase = { id: 'x', category: 'not-covered', turns: ['Capital of Australia?'], expect: { notCovered: true } };
    expect(scoreCase(offTopic, none).passed).toBe(true);
    expect(scoreCase(offTopic, { ...none, answeredBy: 'offline', cited: ['ops-capacity'] }).passed).toBe(false);
  });
});

describe('running the eval', () => {
  let db: DB;
  beforeAll(async () => {
    db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
    await loadCoursePack(db, { embedder: localEmbedder, backup: null });
  });
  afterAll(() => db.close());

  it('names sources by slug or title, reads what was sent from the log, and scores the last turn', async () => {
    const chat = (async (input: any) => ({ answer: 'Start from the floor [1]. Value sets the ceiling [2].', citations: [] })) as any;
    const c: EvalCase = { id: 'f', category: 'follow-up', turns: ['How do I set a price?', 'Where is the floor?'], expect: { sources: ['pricing-three-references'] } };
    const result = await runCase(db, 1, c, { embedder: localEmbedder, chat });
    expect(result.question).toBe('Where is the floor?');
    expect(result.sent.length).toBeGreaterThan(result.cited.length);
    expect(result.cited.length).toBe(2);
    expect(result.cited.every(key => result.sent.includes(key))).toBe(true);
    expect(result.sent.some(key => /^[a-z-]+$/.test(key))).toBe(true);
    expect(result.promptChars).toBeGreaterThan(0);
    expect(summarise([result]).map(s => s.group)).toEqual(['follow-up', 'all']);
  });

  it('expects only sources that exist in the seed', () => {
    const cases = (JSON.parse(readFileSync(new URL('../eval/ask-cases.json', import.meta.url), 'utf8')) as { cases: EvalCase[] }).cases;
    const known = new Set((db.prepare('SELECT COALESCE(slug, title) AS key FROM sources').all() as { key: string }[]).map(s => s.key));
    expect(new Set(cases.map(c => c.id)).size).toBe(cases.length);
    for (const c of cases) {
      for (const s of [...(c.expect.sources ?? []), ...(c.expect.also ?? [])]) expect(known.has(s), `${c.id}: ${s}`).toBe(true);
    }
  });
});
