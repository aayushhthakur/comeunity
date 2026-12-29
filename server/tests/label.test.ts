import { config } from '@comeunity/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb, type DB } from '../src/db';
import { copyToLibrary } from '../src/lake/copy';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { labelCounts, labelFromDocuments, labelPassages, liveLabel, type Labels } from '../src/lake/label';
import { recutSource } from '../src/lake/recut';
import { retrieve } from '../src/lake/retrieve';
import { INDUSTRIES, PROBLEMS, industriesIn, problemsIn, widen, within } from '../src/lake/topics';
import { localEmbedder } from '../src/llm';
import { seedAll } from '../src/seed/seed';

const DEMO = config.users.demoUserId;
const caseBody = (type: string, industry: string, opening: string) => `CASE-ID: X\nTYPE: ${type}\nINDUSTRY: ${industry}\nOPENING: ${opening}`;

let db: DB;
const add = (lake: 'generic' | 'personal' | 'professor', title: string, text: string, primarySkill: string | null = null) => ingestSource(db, {
  userId: lake === 'generic' ? config.users.lakeUserId : lake === 'personal' ? DEMO : config.users.demoProfessorId,
  lake, type: 'doc', title, text, primarySkill, reviewStatus: 'approved', createdBy: 'human', capturedAt: '2026-01-01',
}, { embedder: localEmbedder, skills: loadSkills(db), backup: null });
const labelsOf = (sourceId: number) => db.prepare(`SELECT DISTINCT l.kind || ':' || l.label FROM chunk_labels l JOIN chunks c ON c.id = l.chunk_id WHERE c.source_id = ? ORDER BY 1`).pluck().all(sourceId);
const labelledBy = (sourceId: number) => db.prepare('SELECT DISTINCT labelled_by FROM chunks WHERE source_id = ?').pluck().all(sourceId);
const search = async (request: Partial<Parameters<typeof retrieve>[1]>) =>
  [...new Set((await retrieve(db, { userId: DEMO, query: 'profit', limit: 500, embedder: localEmbedder, backup: null, ...request })).map(h => h.sourceTitle))];

const BISCUITS = 'Casebook CB-T01-001 — Biscuit Maker';
const SHAMPOO = 'Casebook CB-T01-002 — Shampoo Maker';
const AIRLINE = 'Casebook CB-T01-003 — Airline';

beforeEach(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  await add('generic', BISCUITS, caseBody('Profitability (cost side)', 'FMCG (biscuits)', 'Profit is falling at a biscuit maker.'));
  await add('generic', SHAMPOO, caseBody('Pricing', 'Personal care (shampoo)', 'What should a new shampoo cost to earn a profit?'));
  await add('generic', AIRLINE, caseBody('Profitability', 'Aviation', 'An airline makes less profit than its rival.'));
});

describe('the industry and problem lists', () => {
  it('has no id twice, and every industry sits in one that exists', () => {
    const ids = INDUSTRIES.map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(INDUSTRIES.every(i => i.parent === null || ids.includes(i.parent))).toBe(true);
    expect(new Set(PROBLEMS.map(p => p.id)).size).toBe(PROBLEMS.length);
  });

  it('widens step by step', () => {
    expect(industriesIn("How do I raise my pickle company's profit?").map(widen)).toEqual([['packaged-food', 'food', 'fmcg']]);
    expect(industriesIn('Why is my gym losing members?').map(widen)).toEqual([['gyms', 'fitness-leisure', 'consumer-services']]);
    expect(industriesIn('How should my courier firm price parcels?').map(widen)).toEqual([['couriers', 'logistics', 'transport']]);
    expect(within('food')).toEqual(['food', 'packaged-food', 'beverages', 'restaurants']);
    expect(widen('nonsense')).toEqual([]);
  });

  it('reads the closest industry, and none where none is named', () => {
    expect(industriesIn('FMCG (biscuits)')).toEqual(['packaged-food']);
    expect(industriesIn('Food & beverage (restaurant)')).toEqual(['restaurants']);
    expect(industriesIn('E-commerce (furniture)')).toEqual(['ecommerce', 'furniture']);
    expect(industriesIn('Our new product and its news')).toEqual([]);
    expect(problemsIn('What is a price floor?')).toEqual(['pricing']);
    expect(problemsIn('Why is my gym losing members?')).toEqual(['retention']);
  });
});

describe('the model\'s reply', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('keeps only ids on the lists, and leaves out a passage it did not answer for', async () => {
    vi.stubEnv('LLM_PROVIDER', 'nvidia');
    vi.stubEnv('NVIDIA_API_KEY', 'test');
    const reply = {
      1: { industries: ['food', 'packaged-food', 'pickles'], problems: ['profitability', 'profitability', 'sadness'] },
      2: { industries: [], problems: [] },
      3: { industries: 'food' },
    };
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      sent.push(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
    });
    const passage = (id: number) => ({ id, title: 'Bakery case', section: 'Costs', text: `Passage text ${id}.` });
    expect(await liveLabel([1, 2, 3, 4].map(passage))).toEqual([
      { industries: ['packaged-food'], problems: ['profitability'] }, { industries: [], problems: [] }, null, null,
    ]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Bakery case > Costs');
  });
});

describe('labelling', () => {
  it('labels a case from its own lines, and leaves other documents for the model', async () => {
    const id = db.prepare('SELECT id FROM sources WHERE title = ?').pluck().get(BISCUITS) as number;
    expect(labelsOf(id)).toEqual(['industry:packaged-food', 'problem:profitability']);
    expect(labelledBy(id)).toEqual(['case']);
    // The same lines in something that isn't a case mean nothing.
    const notes = await add('generic', 'Notes', caseBody('Pricing', 'FMCG', 'Notes on profit.'));
    expect(labelsOf(notes)).toEqual([]);
    expect(labelledBy(notes)).toEqual([null]);
    // Half known: the problem is kept and the model still gets a look.
    const odd = await add('generic', 'Casebook CB-T01-009 — Odd', caseBody('Pricing', 'Something unheard of', 'A question.'));
    expect(labelsOf(odd)).toEqual(['problem:pricing']);
    expect(labelledBy(odd)).toEqual([null]);
  });

  it('gives passages stored earlier the same labels, once', () => {
    const before = db.prepare('SELECT chunk_id, kind, label FROM chunk_labels ORDER BY 1, 2, 3').all();
    db.exec('DELETE FROM chunk_labels; UPDATE chunks SET labelled_by = NULL');
    expect(labelFromDocuments(db)).toBeGreaterThan(0);
    expect(db.prepare('SELECT chunk_id, kind, label FROM chunk_labels ORDER BY 1, 2, 3').all()).toEqual(before);
    expect(labelFromDocuments(db)).toBe(0);
  });

  it('asks the model about the rest, and keeps what it did when the model stops answering', async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await add('personal', `Note ${i}`, `Note ${i} on a bakery.`));
    await add('generic', 'Case interviewer: the rubric', 'How to run an interview.');
    db.prepare(`UPDATE chunks SET labelled_by = 'done' WHERE labelled_by IS NULL AND lake != 'personal' AND source_id NOT IN (SELECT id FROM sources WHERE title LIKE 'Case interviewer:%')`).run();
    db.prepare(`UPDATE chunks SET labelled_by = 'done' WHERE lake = 'personal' AND source_id NOT IN (${ids.join(',')})`).run();

    const answer: Labels = { industries: ['packaged-food'], problems: [] };
    const first = await labelPassages(db, { live: async batch => batch.map((_, i) => (i === 0 ? answer : null)) });
    expect(first).toEqual({ labelled: 1, waiting: 2, stopped: null });
    expect(labelsOf(ids[0])).toEqual(['industry:packaged-food']);
    expect(labelledBy(ids[1])).toEqual([null]);

    const failing = await labelPassages(db, { live: async () => { throw new Error('busy'); } });
    expect(failing.labelled).toBe(0);
    expect(labelledBy(ids[1])).toEqual([null]);
    const rest = await labelPassages(db, { live: async batch => batch.map(() => answer) });
    expect(rest).toEqual({ labelled: 2, waiting: 0, stopped: null });
  });

  it('stops after a few failed requests in a row, and at once when there were too many', async () => {
    await add('personal', 'Long note', 'A sentence about nothing in particular. '.repeat(1500));
    for (const [reply, tries] of [['the model is down', config.labels.failuresInARow], ['429 Too Many Requests', 1]] as const) {
      let calls = 0;
      const { stopped } = await labelPassages(db, { live: async () => { calls++; throw new Error(reply); } });
      expect(stopped).toBe(reply);
      expect(calls).toBe(tries);
    }
  });

  it('goes with a library copy and a new cut', async () => {
    const original = await add('professor', 'Lecture', `# Costs\n\n${'Wastage raises cost. '.repeat(20)}\n\n# Prices\n\n${'A price floor covers cost. '.repeat(20)}`);
    await labelPassages(db, { sourceId: original, live: async batch => batch.map(() => ({ industries: ['food'], problems: ['profitability'] })) });
    const { sourceId } = copyToLibrary(db, DEMO, original);
    expect(labelsOf(sourceId)).toEqual(['industry:food', 'problem:profitability']);
    expect(labelledBy(sourceId)).toEqual(labelledBy(original));

    // Stored without its place, as an older version did, so it is cut again.
    db.prepare('UPDATE chunks SET start_at = NULL, end_at = NULL WHERE source_id = ?').run(original);
    const ids = db.prepare('SELECT id FROM chunks WHERE source_id = ?').pluck().all(original);
    await recutSource(db, original, null);
    expect(db.prepare('SELECT id FROM chunks WHERE source_id = ?').pluck().all(original)).not.toEqual(ids);
    expect(labelsOf(original)).toEqual(['industry:food', 'problem:profitability']);
    expect(labelledBy(original)).toEqual(labelledBy(sourceId));
  });

  it('counts what can be found by label', () => {
    const generic = labelCounts(db).find(c => c.lake === 'generic')!;
    expect(generic.both).toBeGreaterThanOrEqual(3);
    expect(generic.passages).toBeGreaterThan(generic.both);
    expect(generic.waiting).toBeGreaterThan(0);
  });
});

describe('searching by label', () => {
  it('needs the industry and the problem, and takes in the industries inside', async () => {
    expect(await search({ about: { industry: 'packaged-food', problem: 'profitability' } })).toEqual([BISCUITS]);
    expect(await search({ about: { industry: 'fmcg', problem: 'profitability' } })).toEqual([BISCUITS]);
    expect(new Set(await search({ about: { industry: 'fmcg' } }))).toEqual(new Set([BISCUITS, SHAMPOO]));
    expect(await search({ about: { problem: 'profitability' } })).toEqual(expect.arrayContaining([BISCUITS, AIRLINE]));
  });

  it('returns nothing rather than something else when nothing matches', async () => {
    expect(await search({ about: { industry: 'telecom', problem: 'profitability' } })).toEqual([]);
    expect(await search({ about: { industry: 'food', problem: 'profitability', mentions: 'pickles' } })).toEqual([]);
    expect(await search({ about: { industry: 'food', problem: 'profitability', mentions: 'biscuits' } })).toEqual([BISCUITS]);
    await expect(search({ about: { industry: 'pickles' } })).rejects.toThrow('No industry');
    await expect(search({ about: { problem: 'profits' } })).rejects.toThrow('No problem');
  });

  it('can look only at what has no problem label', async () => {
    await add('personal', 'A video on agents', 'A protocol that lets agents use tools.');
    const rest = await search({ unlabelled: true });
    expect(rest).toContain('A video on agents');
    expect(rest).not.toContain(BISCUITS);
  });

  it("never shows another user's passages", async () => {
    await add('personal', 'A video on agents', 'A protocol that lets agents use tools.');
    const other = db.prepare(`SELECT id FROM users WHERE owner_type = 'student' AND id != ?`).pluck().get(DEMO) as number;
    expect(await search({ unlabelled: true, userId: other, owners: ['student'] })).not.toContain('A video on agents');
  });
});
