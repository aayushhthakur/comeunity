import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { config } from '@comeunity/shared';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { retrieve } from '../src/lake/retrieve';
import { seedAll } from '../src/seed/seed';
import { loadStudent } from '../src/student';

const DEMO = config.users.demoUserId;
const OTHER_STUDENT = 1001;
const PROFESSOR = 5000;

let db: DB;

const add = (userId: number, lake: 'personal' | 'professor', title: string, text: string, primarySkill: string) =>
  ingestSource(db, {
    userId, lake, type: 'article', title, text, primarySkill, reviewStatus: 'approved',
    createdBy: lake === 'professor' ? 'professor' : 'student', capturedAt: new Date().toISOString(),
  }, { embedder: localEmbedder, skills: loadSkills(db) });

const find = (request: Omit<Parameters<typeof retrieve>[1], 'embedder'>) =>
  retrieve(db, { limit: 500, embedder: localEmbedder, ...request });

const titles = (hits: { sourceTitle: string }[]) => hits.map(h => h.sourceTitle);

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  db.prepare(`INSERT INTO users (id, user_id, name, owner_type) VALUES (?, ?, 'A professor', 'professor')`).run(PROFESSOR, PROFESSOR);
  db.prepare(`INSERT INTO skills (id, user_id, name, domain, description) VALUES ('ledger-basics', 0, 'Ledger basics', 'accounting', 'Bookkeeping.')`).run();
  await add(DEMO, 'personal', 'My quokka notes', 'Quokka quokka notes on double entry.', 'ledger-basics');
  await add(OTHER_STUDENT, 'personal', 'Their quokka notes', 'Quokka quokka notes from another student.', 'pricing');
  await add(PROFESSOR, 'professor', 'Professor quokka lecture', 'Quokka quokka lecture slides.', 'pricing');
});

afterAll(() => db.close());

describe('retrieve: whose content comes back', () => {
  it('returns only system content and the student\'s own', async () => {
    const hits = await find({ userId: DEMO, query: 'quokka' });
    expect(titles(hits)).toContain('My quokka notes');
    expect(titles(hits)).not.toContain('Their quokka notes');
    expect(titles(hits)).not.toContain('Professor quokka lecture');
    expect(new Set(hits.map(h => h.lake))).toEqual(new Set(['generic', 'personal']));
  });

  it('honours the owners input', async () => {
    const system = await find({ userId: DEMO, query: 'quokka', owners: ['system'] });
    expect(new Set(system.map(h => h.lake))).toEqual(new Set(['generic']));
    const own = await find({ userId: DEMO, query: 'quokka', owners: ['student'] });
    expect(titles(own)).toEqual(expect.arrayContaining(['My quokka notes']));
    expect(new Set(own.map(h => h.lake))).toEqual(new Set(['personal']));
  });

  it('returns professor content only when a caller asks for it', async () => {
    const asked = await find({ userId: DEMO, query: 'pricing', owners: ['professor'] });
    expect(asked.length).toBeGreaterThan(0);
    expect(new Set(asked.map(h => h.lake))).toEqual(new Set(['professor']));
    const byDefault = await find({ userId: DEMO, query: 'pricing', limit: 1000 });
    expect(byDefault.some(h => h.lake === 'professor')).toBe(false);
  });
});

describe('retrieve: filters', () => {
  it('filters by domain', async () => {
    const consulting = await find({ userId: DEMO, query: 'quokka', domain: 'consulting' });
    expect(consulting.length).toBeGreaterThan(0);
    expect(titles(consulting)).not.toContain('My quokka notes');
    const accounting = await find({ userId: DEMO, query: 'quokka', domain: 'accounting' });
    expect(titles(accounting)).toEqual(['My quokka notes']);
  });

  it('filters by skill, with or without a query', async () => {
    for (const query of [undefined, 'barriers to entry']) {
      const hits = await find({ userId: DEMO, query, skillId: 'market-entry' });
      expect(hits.length).toBeGreaterThan(0);
      for (const hit of hits) {
        expect(hit.tags.some(t => t.skillId === 'market-entry' && t.relevance >= config.lake.alignmentThreshold)).toBe(true);
      }
    }
  });

  it('with no goal, filters to the student\'s interests', async () => {
    const hits = await find({ userId: DEMO, domain: 'consulting', interests: ['pricing'] });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit.tags.some(t => t.skillId === 'pricing' && t.relevance >= config.lake.alignmentThreshold)).toBe(true);
    }
  });

  it('with a goal, adds the goal\'s skills and boosts interests', async () => {
    const interestsOnly = await find({ userId: DEMO, interests: ['pricing'] });
    const withGoal = await find({ userId: DEMO, interests: ['pricing'], goal: { skillIds: ['mna'] } });
    expect(withGoal.length).toBeGreaterThan(interestsOnly.length);
    const covers = (hit: typeof withGoal[number], skill: string) =>
      hit.tags.some(t => t.skillId === skill && t.relevance >= config.lake.alignmentThreshold);
    expect(withGoal.some(h => covers(h, 'mna'))).toBe(true);
    // The boost lifts interest passages above the goal's other skills.
    expect(covers(withGoal[0], 'pricing')).toBe(true);
    const pricing = withGoal.find(h => covers(h, 'pricing'))!;
    const raw = pricing.tags.find(t => t.skillId === 'pricing')!.relevance;
    expect(pricing.score).toBeCloseTo(raw + config.retrieval.interestBoost);
  });

  it('accepts a tier without changing the results', async () => {
    const plain = await find({ userId: DEMO, query: 'pricing' });
    const paid = await find({ userId: DEMO, query: 'pricing', tier: 'paid' });
    expect(paid).toEqual(plain);
  });
});

describe('student profile and data model', () => {
  it('seeds the demo student with interests and a consulting role goal', () => {
    const student = loadStudent(db, DEMO)!;
    expect(student.interests.length).toBeGreaterThan(0);
    expect(student.interests).not.toContain('mna');
    expect(student.goal).toMatchObject({ type: 'role', title: 'Consulting role' });
    expect(student.goal!.skillIds).toContain('mna');
  });

  it('gives every synthetic student interests and a goal', () => {
    const { n } = db.prepare(`
      SELECT COUNT(*) n FROM users u
      WHERE u.is_synthetic = 1
        AND EXISTS (SELECT 1 FROM student_interests i WHERE i.user_id = u.id)
        AND EXISTS (SELECT 1 FROM student_goals g WHERE g.user_id = u.id)`).get() as { n: number };
    expect(n).toBe(30);
  });

  it('has no target role column; a role is now a goal', () => {
    const columns = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map(c => c.name);
    expect(columns).not.toContain('target_role');
  });

  it('tags the seeded skills consulting', () => {
    const domains = db.prepare(`SELECT domain, COUNT(*) n FROM skills WHERE id != 'ledger-basics' GROUP BY domain`).all();
    expect(domains).toEqual([{ domain: 'consulting', n: 9 }]);
  });

  it('only allows student, system or professor as owner type', () => {
    expect(() => db.prepare(`INSERT INTO users (id, user_id, name, owner_type) VALUES (6000, 6000, 'x', 'parent')`).run()).toThrow(/CHECK/);
  });

  it('only allows interests from the skills map', () => {
    expect(() => db.prepare(`INSERT INTO student_interests (user_id, skill_id) VALUES (?, 'not-a-skill')`).run(DEMO)).toThrow(/FOREIGN KEY/);
  });
});
