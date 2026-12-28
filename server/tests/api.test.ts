import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { retrieve } from '../src/lake/retrieve';
import { evaluateMastery } from '../src/engine/mastery';
import { seedAll } from '../src/seed/seed';

let db: DB;
let server: Server;
let base: string;
const get = (path: string) => fetch(base + path).then(async r => ({ status: r.status, body: await r.json() as any }));
const post = (path: string, body?: unknown) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
}).then(async r => ({ status: r.status, body: await r.json() as any }));

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  server = createApp(db, { openAccess: true }).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}`;
});

afterAll(() => {
  server.close();
  db.close();
});

describe('generic lake', () => {
  it('reports health and seed state', async () => {
    expect((await get('/api/health')).body).toMatchObject({ ok: true, service: 'comeunity', seeded: true });
  });

  it('returns the skills map and about 25 primers with passages and tags', async () => {
    const { body } = await get('/api/lake/generic');
    expect(body.skills).toHaveLength(9);
    expect(body.edges.length).toBeGreaterThan(0);
    expect(body.primers).toHaveLength(25);
    for (const primer of body.primers) {
      expect(primer.chunks.length).toBeGreaterThan(0);
      for (const chunk of primer.chunks) expect(chunk.tags.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(body)).not.toContain('"embedding"');
  });

  it('covers every skill with primers and questions', () => {
    const skills = db.prepare('SELECT id FROM skills').all() as { id: string }[];
    for (const { id } of skills) {
      expect((db.prepare(`SELECT COUNT(*) n FROM sources WHERE primary_skill = ?`).get(id) as any).n).toBeGreaterThanOrEqual(2);
      expect((db.prepare(`SELECT COUNT(*) n FROM questions WHERE skill_id = ?`).get(id) as any).n).toBeGreaterThanOrEqual(4);
      // Every skill must offer a question that can satisfy the mastery bar.
      expect((db.prepare(`SELECT COUNT(*) n FROM questions WHERE skill_id = ? AND difficulty >= ?`)
        .get(id, config.mastery.hardDifficulty) as any).n).toBeGreaterThan(0);
    }
  });

  it('ranks market entry passages first for "entry barriers"', async () => {
    const { body } = await get('/api/lake/search?q=entry%20barriers');
    expect(body.hits[0].sourceTitle).toMatch(/barriers to entry/i);
    expect(body.hits[0].tags.map((t: any) => t.skillId)).toContain('market-entry');
  });

  it('requires a search query', async () => {
    expect((await get('/api/lake/search')).status).toBe(400);
  });
});

describe('two lakes, one retrieval path', () => {
  it('returns generic content and the student\'s own, never another student\'s', async () => {
    await ingestSource(db, {
      userId: 1001, lake: 'personal', type: 'article', title: 'Private zebra notes',
      text: 'Zebra zebra zebra crossing strategy notes.', reviewStatus: 'approved', createdBy: 'student',
      capturedAt: new Date().toISOString(),
    }, { embedder: localEmbedder, skills: loadSkills(db) });

    const asDemo = await retrieve(db, { userId: config.users.demoUserId, query: 'zebra crossing', embedder: localEmbedder, limit: 100 });
    expect(asDemo.some(h => h.sourceTitle === 'Private zebra notes')).toBe(false);
    expect(asDemo.some(h => h.lake === 'generic')).toBe(true);
    expect(asDemo.some(h => h.lake === 'personal')).toBe(true);

    const asOwner = await retrieve(db, { userId: 1001, query: 'zebra crossing', embedder: localEmbedder });
    expect(asOwner[0].sourceTitle).toBe('Private zebra notes');
  });

  // Except the two that hold a professor's sign-up before any user exists.
  const BEFORE_A_USER = ['professor_signups', 'verification_sends'];
  it('carries user_id on every table', () => {
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'`).all() as { name: string }[]).map(t => t.name);
    expect(tables.length).toBeGreaterThan(10);
    for (const name of tables.filter(t => !BEFORE_A_USER.includes(t))) {
      const columns = (db.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).map(c => c.name);
      expect(columns, name).toContain('user_id');
    }
  });
});

describe('demo seed', () => {
  const attemptsFor = (cardId: number) => db.prepare(`
    SELECT a.question_id AS questionId, q.difficulty, a.score, a.answered_at AS answeredAt
    FROM attempts a JOIN questions q ON q.id = a.question_id WHERE a.card_id = ?`).all(cardId) as any[];
  const cards = () => db.prepare('SELECT * FROM sprint_cards WHERE user_id = ?').all(config.users.demoUserId) as any[];

  it('has a sprint of 6 to 8 cards and a batch of 30', () => {
    expect(cards().length).toBeGreaterThanOrEqual(6);
    expect(cards().length).toBeLessThanOrEqual(8);
    expect((db.prepare(`SELECT COUNT(*) n FROM users WHERE is_synthetic = 1`).get() as any).n).toBe(30);
  });

  it('only has Done cards that genuinely meet the mastery bar, each with a re-test', () => {
    const done = cards().filter(c => c.status === 'done');
    expect(done.length).toBeGreaterThan(0);
    for (const card of done) {
      expect(evaluateMastery(attemptsFor(card.id), card.story_points).met).toBe(true);
      expect(card.next_retest_at).not.toBeNull();
    }
    for (const card of cards().filter(c => c.status !== 'done')) {
      expect(evaluateMastery(attemptsFor(card.id), card.story_points).met).toBe(false);
    }
  });

  it('leaves market entry and M&A untested, for the demo script', () => {
    for (const skill of ['market-entry', 'mna']) {
      const n = (db.prepare('SELECT COUNT(*) n FROM attempts a JOIN questions q ON q.id = a.question_id WHERE q.skill_id = ? AND a.user_id = ?')
        .get(skill, config.users.demoUserId) as any).n;
      expect(n).toBe(0);
    }
  });

  it('has a consumed-but-untested skill, which is the hollow node', () => {
    const consumed = db.prepare(`
      SELECT DISTINCT t.skill_id AS id FROM chunk_skill_tags t JOIN chunks c ON c.id = t.chunk_id
      WHERE c.user_id = ? AND c.lake = 'personal' AND t.relevance >= ?`).all(config.users.demoUserId, config.lake.alignmentThreshold) as { id: string }[];
    expect(consumed.map(s => s.id)).toContain('growth');
    const tested = (db.prepare('SELECT COUNT(*) n FROM attempts a JOIN questions q ON q.id = a.question_id WHERE q.skill_id = ?').get('growth') as any).n;
    expect(tested).toBe(0);
  });

  it('builds a personal edge from co-occurrence in the captured source', () => {
    const edges = db.prepare(`SELECT from_skill AS "from", to_skill AS "to", weight FROM skill_edges WHERE origin = 'personal' AND user_id = ?`).all(config.users.demoUserId);
    expect(edges).toContainEqual({ from: 'growth', to: 'pricing', weight: 1 });
  });

  it('makes operations the weakest skill and awards XP only for correct answers', () => {
    const weakest = db.prepare('SELECT skill_id AS id FROM skill_ratings WHERE user_id = ? ORDER BY rating LIMIT 1').get(config.users.demoUserId) as { id: string };
    expect(weakest.id).toBe('operations');
    const wrongWithXp = (db.prepare('SELECT COUNT(*) n FROM attempts WHERE correct = 0 AND xp_awarded > 0').get() as any).n;
    expect(wrongWithXp).toBe(0);
    const ledger = (db.prepare('SELECT SUM(amount) n FROM xp_ledger WHERE user_id = ?').get(config.users.demoUserId) as any).n;
    const attempts = (db.prepare('SELECT SUM(xp_awarded) n FROM attempts WHERE user_id = ?').get(config.users.demoUserId) as any).n;
    expect(ledger).toBe(attempts);
  });
});

describe('admin review', () => {
  it('starts every AI-drafted item as needs_review', async () => {
    const questions = await get('/api/admin/questions');
    expect(questions.body.questions).toHaveLength(60);
    expect(questions.body.counts).toEqual({ approved: 0, needs_review: 60, rejected: 0 });
    expect(questions.body.questions.every((q: any) => q.createdBy === 'ai')).toBe(true);
    const primers = await get('/api/admin/primers');
    expect(primers.body.counts).toEqual({ approved: 0, needs_review: 25, rejected: 0 });
  });

  it('rejects bad review input', async () => {
    const { body: { questions } } = await get('/api/admin/questions');
    expect((await post(`/api/admin/questions/${questions[0].id}/review`, { status: 'nope' })).status).toBe(400);
    expect((await post('/api/admin/questions/999999/review', { status: 'approved' })).status).toBe(404);
  });

  it('reviews one question, then bulk-approve leaves the rejected one alone', async () => {
    const { body: { questions } } = await get('/api/admin/questions');
    const rejected = await post(`/api/admin/questions/${questions[0].id}/review`, { status: 'rejected' });
    expect(rejected.body.counts).toEqual({ approved: 0, needs_review: 59, rejected: 1 });

    const bulk = await post('/api/admin/questions/bulk-approve');
    expect(bulk.body.changed).toBe(59);
    expect(bulk.body.counts).toEqual({ approved: 59, needs_review: 0, rejected: 1 });

    const filtered = await get('/api/admin/questions?status=rejected');
    expect(filtered.body.questions).toHaveLength(1);
  });

  it('bulk-approves all 25 primers', async () => {
    expect((await post('/api/admin/primers/bulk-approve')).body.counts).toEqual({ approved: 25, needs_review: 0, rejected: 0 });
  });

  it('removes a rejected primer from search', async () => {
    const before = await get('/api/lake/search?q=entry%20barriers');
    const top = before.body.hits[0];
    await post(`/api/admin/primers/${top.sourceId}/review`, { status: 'rejected' });
    const after = await get('/api/lake/search?q=entry%20barriers&limit=100');
    expect(after.body.hits.some((h: any) => h.sourceId === top.sourceId)).toBe(false);
  });
});
