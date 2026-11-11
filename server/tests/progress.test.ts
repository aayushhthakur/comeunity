import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { addDays, now } from '../src/clock';
import { allocate, skillWeights } from '../src/engine/plan';
import { skillGraph } from '../src/graph';
import { seedAll } from '../src/seed/seed';

const DEMO = config.users.demoUserId;
const DAY_MS = 86_400_000;

describe('plan weights', () => {
  it('weighs the lowest-rated skill most and the best-rated least', () => {
    const weights = skillWeights({ a: 1100, b: 1200, c: 1300 });
    expect(weights).toEqual({ a: 1 + config.plan.weakBoost, b: 1 + config.plan.weakBoost / 2, c: 1 });
  });

  it('weighs equal ratings the same', () => {
    expect(skillWeights({ a: 1200, b: 1200 })).toEqual({ a: 1, b: 1 });
  });

  it('shares whole slots in proportion to the weights', () => {
    expect(allocate([3, 2, 1], 6)).toEqual([3, 2, 1]);
    expect(allocate([3, 1], 5)).toEqual([4, 1]);
    expect(allocate([1, 1, 1], 5).reduce((a, b) => a + b, 0)).toBe(5);
    expect(allocate([2, 1], 0)).toEqual([0, 0]);
  });
});

// One seeded student with the bank approved, served over HTTP.
function setup() {
  const ctx = {} as { db: DB; server: Server; base: string };
  beforeAll(async () => {
    ctx.db = openDb(':memory:');
    await seedAll(ctx.db, { embedder: localEmbedder, cachePath: null });
    ctx.db.prepare(`UPDATE questions SET review_status = 'approved' WHERE layer = 'generic'`).run();
    ctx.server = createApp(ctx.db, { openAccess: true }).listen(0);
    ctx.base = `http://localhost:${(ctx.server.address() as { port: number }).port}`;
  });
  afterAll(() => {
    ctx.server.close();
    ctx.db.close();
  });
  const request = (method: string, path: string, body?: unknown) => fetch(ctx.base + path, {
    method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async r => ({ status: r.status, body: await r.json() as any }));

  // An answer that scores full marks, or none.
  const answerFor = (questionId: number, right: boolean) => {
    const q = ctx.db.prepare('SELECT format, answer_key, rubric FROM questions WHERE id = ?').get(questionId) as any;
    const key = JSON.parse(q.answer_key);
    if (q.format === 'mcq') return right ? key.correct : key.correct === 0 ? 1 : 0;
    if (q.format === 'numeric') return right ? key.value : key.value * 3 + 1000;
    return right ? (JSON.parse(q.rubric) as string[]).join(' ') : 'I am not sure.';
  };
  const answer = (questionId: number, right = true) => request('POST', '/api/arena/answer', { questionId, answer: answerFor(questionId, right) });
  const card = (id: number) => ctx.db.prepare('SELECT * FROM sprint_cards WHERE id = ?').get(id) as any;
  const cardOn = (skillId: string) => ctx.db.prepare(`SELECT * FROM sprint_cards WHERE user_id = ? AND skill_ids LIKE ?`).get(DEMO, `%"${skillId}"%`) as any;
  const bank = (skillId: string) => ctx.db.prepare(`SELECT id, difficulty FROM questions WHERE layer = 'generic' AND skill_id = ? ORDER BY difficulty DESC, id`).all(skillId) as { id: number; difficulty: number }[];
  const moveClock = (days: number) => ctx.db.prepare('INSERT INTO app_clock (user_id, day_offset) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET day_offset = day_offset + excluded.day_offset').run(DEMO, days);
  return { ctx, request, answer, card, cardOn, bank, moveClock };
}

describe('mastery bar and re-tests', () => {
  const { ctx, request, answer, card, cardOn, bank, moveClock } = setup();
  let entry: any;

  it('moves a card to Done only when its mastery bar is met', async () => {
    entry = cardOn('market-entry');
    expect(entry.status).toBe('this_sprint');
    const required = (config.mastery.requiredQuestionsByPoints as Record<number, number>)[entry.story_points];
    const questions = bank('market-entry');
    const easy = questions.filter(q => q.difficulty < config.mastery.hardDifficulty).slice(0, required);

    // Enough right answers, but none on a hard question: the card stays open.
    for (const q of easy) expect((await answer(q.id)).body.cardChange).toBeNull();
    expect(card(entry.id).status).toBe('this_sprint');

    const res = await answer(questions[0].id);
    expect(questions[0].difficulty).toBeGreaterThanOrEqual(config.mastery.hardDifficulty);
    expect(res.body.cardChange.kind).toBe('done');
    expect(res.body.card.status).toBe('done');
    const first = new Date(res.body.cardChange.nextRetestAt).getTime() - now(ctx.db, DEMO).getTime();
    expect(Math.round(first / DAY_MS)).toBe(config.retest.intervalsDays[0]);
    expect(card(entry.id)).toMatchObject({ status: 'done', retest_step: 0 });
  });

  it('leaves a finished card alone until its re-test is due', async () => {
    const before = card(entry.id);
    const res = await answer(bank('market-entry')[1].id, false);
    expect(res.body.cardChange).toBeNull();
    expect(card(entry.id)).toEqual(before);
    const board = (await request('GET', '/api/sprint')).body;
    expect(JSON.stringify(board)).toContain('"retestDue":false');
  });

  it('puts due re-tests first in the daily set', async () => {
    moveClock(config.retest.intervalsDays[0]);
    const set = (await request('GET', '/api/arena/today')).body;
    const retests = set.items.filter((i: any) => i.part === 'retest');
    expect(retests.length).toBeGreaterThan(0);
    expect(set.items.slice(0, retests.length).every((i: any) => i.part === 'retest')).toBe(true);
    expect(retests.map((i: any) => i.card.id)).toContain(entry.id);
    expect(retests.every((i: any) => i.card.status === 'done')).toBe(true);
    expect(set.mix.counts.retest).toBe(retests.length);
  });

  it('moves a passed re-test out to the next interval', async () => {
    const set = (await request('GET', '/api/arena/today')).body;
    const item = set.items.find((i: any) => i.part === 'retest' && i.card.id === entry.id);
    const res = await answer(item.question.id);
    expect(res.body.cardChange.kind).toBe('retest_passed');
    const gap = new Date(res.body.cardChange.nextRetestAt).getTime() - now(ctx.db, DEMO).getTime();
    expect(Math.round(gap / DAY_MS)).toBe(config.retest.intervalsDays[1]);
    expect(card(entry.id)).toMatchObject({ status: 'done', retest_step: 1 });
  });

  it('reopens the card on a failed re-test and counts only answers given since', async () => {
    const set = (await request('GET', '/api/arena/today')).body;
    const item = set.items.find((i: any) => i.part === 'retest' && i.card.id !== entry.id);
    const res = await answer(item.question.id, false);
    expect(res.body.cardChange).toEqual({ kind: 'retest_failed' });
    expect(res.body.card.status).toBe('in_progress');
    expect(res.body.card.mastery).toMatchObject({ answered: 0, hasHardQuestion: false });
    expect(card(item.card.id)).toMatchObject({ status: 'in_progress', retest_step: 0, next_retest_at: null });
  });
});

describe('next-day plan', () => {
  const { ctx, request } = setup();
  const count = (table: string) => (ctx.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  it('gives the lowest-rated skills the most questions and story points', async () => {
    const plan = (await request('GET', '/api/graph/plan')).body;
    expect(plan.day).toBe(addDays(now(ctx.db, DEMO), 1).toISOString().slice(0, 10));
    expect(plan.questions).toBe(config.arena.dailySetSize);
    expect(plan.skills.reduce((n: number, s: any) => n + s.questions, 0)).toBe(plan.questions);

    const ratings = plan.skills.map((s: any) => s.rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => a - b));
    // Bank slots follow the weights. Captured passages add personal questions on top.
    const bankOnly = plan.skills.filter((s: any) => !ctx.db.prepare(`SELECT 1 FROM questions WHERE layer = 'personal' AND skill_id = ?`).get(s.skillId));
    const [weakest, strongest] = [bankOnly[0], bankOnly[bankOnly.length - 1]];
    expect(weakest.weak).toBe(true);
    expect(weakest.weight).toBeGreaterThan(strongest.weight);
    expect(weakest.questions).toBeGreaterThan(strongest.questions - strongest.retests);
  });

  it('lists the re-tests that fall due tomorrow', async () => {
    const plan = (await request('GET', '/api/graph/plan')).body;
    expect(plan.retests.map((r: any) => r.title)).toEqual([expect.stringMatching(/^Pricing/)]);
    expect(plan.skills.find((s: any) => s.skillId === 'pricing').retests).toBe(config.plan.retestQuestions);
  });

  it('is a preview: it stores no set and writes no questions', async () => {
    const before = [count('daily_sets'), count('questions')];
    await request('GET', '/api/graph/plan');
    expect([count('daily_sets'), count('questions')]).toEqual(before);
  });
});

describe('skills graph and blind spots', () => {
  const { ctx, request, answer, bank } = setup();
  const graph = async () => (await request('GET', '/api/graph')).body;
  const node = (g: any, id: string) => g.nodes.find((n: any) => n.skillId === id);

  it('fills tested skills, rings consumed-but-untested ones and leaves the rest empty', async () => {
    const g = await graph();
    expect(node(g, 'pricing')).toMatchObject({ state: 'demonstrated' });
    expect(node(g, 'pricing').mastery).toBeGreaterThan(0);
    expect(node(g, 'pricing').mastery).toBeLessThan(1);
    expect(node(g, 'growth')).toMatchObject({ state: 'untested', mastery: null, rating: null, captures: 1 });
    expect(node(g, 'mna')).toMatchObject({ state: 'untouched', mastery: null });
  });

  it('reports both kinds of blind spot', async () => {
    const { blindSpots } = await graph();
    expect(blindSpots.untested.map((s: any) => s.skillId)).toEqual(['growth']);
    expect(blindSpots.untouched.map((s: any) => s.skillId).sort()).toEqual(['competitive-dynamics', 'market-entry', 'mna']);
  });

  it('draws shared edges from the seed and personal edges from captures', async () => {
    const { edges } = await graph();
    const seeded = ctx.db.prepare(`SELECT COUNT(*) AS n FROM skill_edges WHERE origin = 'shared'`).get() as { n: number };
    expect(edges.filter((e: any) => e.origin === 'shared')).toHaveLength(seeded.n);
    expect(edges.filter((e: any) => e.origin === 'personal')).toEqual([{ from: 'growth', to: 'pricing', weight: 1, origin: 'personal' }]);
  });

  it('counts a read primer as consumed, and a test as demonstrated', async () => {
    const primer = ctx.db.prepare(`
      SELECT c.source_id AS id FROM chunks c JOIN chunk_skill_tags t ON t.chunk_id = c.id
      WHERE c.lake = 'generic' AND t.skill_id = 'mna' AND t.relevance >= ? LIMIT 1`).get(config.lake.alignmentThreshold) as { id: number };
    expect((await request('POST', `/api/feed/${primer.id}/open`)).status).toBeLessThan(300);
    expect(node(await graph(), 'mna')).toMatchObject({ state: 'untested', primersRead: 1 });

    await answer(bank('growth')[0].id);
    const g = await graph();
    expect(node(g, 'growth').state).toBe('demonstrated');
    expect(g.blindSpots.untested.map((s: any) => s.skillId)).not.toContain('growth');
  });

  it("shows another student none of this student's activity", () => {
    const other = skillGraph(ctx.db, 1001);
    expect(other.nodes.every(n => n.state === 'untouched')).toBe(true);
    expect(other.edges.every(e => e.origin === 'shared')).toBe(true);
  });
});

describe('batch readiness, the demo clock and demo reset', () => {
  let db: DB;
  let server: Server;
  let base: string;
  const get = (path: string) => fetch(base + path).then(r => r.json() as Promise<any>);
  const post = (path: string, body: unknown = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() as any }));

  beforeAll(async () => {
    db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null });
    server = createApp(db, { openAccess: true }).listen(0);
    base = `http://localhost:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => { server.close(); db.close(); });

  it('reports every student on every skill, weakest skill first', async () => {
    const batch = await get('/api/batch');
    expect(batch.students).toBe(31);
    expect(batch.synthetic).toBe(30);
    expect(batch.skills).toHaveLength(9);
    for (const s of batch.skills) {
      expect(s.ready + s.below).toBe(31);
      expect(s.distribution.reduce((a: number, b: number) => a + b, 0)).toBe(31);
    }
    const medians = batch.skills.map((s: any) => s.median);
    expect(medians).toEqual([...medians].sort((a, b) => a - b));
    // The seed makes M&A the batch's weakest skill and market sizing its strongest.
    expect(batch.skills[0].skillId).toBe('mna');
    expect(batch.skills[8].skillId).toBe('market-sizing');
  });

  it('lists as at risk only students below the bar on enough skills', async () => {
    const batch = await get('/api/batch');
    expect(batch.atRisk.length).toBeGreaterThan(0);
    for (const s of batch.atRisk) {
      expect(s.belowCount).toBeGreaterThanOrEqual(config.batch.atRiskSkills);
      expect(s.below).toHaveLength(s.belowCount);
    }
  });

  it('moves the day forward and surfaces the re-test that falls due', async () => {
    await post('/api/admin/questions/bulk-approve');
    const before = await get('/api/clock');
    expect(before.dayOffset).toBe(0);
    expect(before.retestsDue).toEqual([]);
    const { body: after } = await post('/api/clock/advance');
    expect(after.dayOffset).toBe(1);
    expect(after.day > before.day).toBe(true);
    expect(after.retestsDue.length).toBeGreaterThan(0);
    expect(after.set.counts.retest).toBe(after.retestsDue.length);
    expect((await get('/api/arena/today')).items[0].part).toBe('retest');
  });

  it('shows bank coverage and the questions written from captures', async () => {
    const { skills } = await get('/api/admin/coverage');
    expect(skills).toHaveLength(9);
    const total = skills.flatMap((s: any) => s.byDifficulty).reduce((n: number, d: any) => n + d.approved + d.needsReview + d.rejected, 0);
    expect(total).toBe((db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE layer = 'generic'`).get() as { n: number }).n);
    const { questions } = await get('/api/admin/generated');
    expect(questions.length).toBe((db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE layer = 'personal'`).get() as { n: number }).n);
  });

  it('resets to the demo state in place: day 0, bank approved, new work gone', async () => {
    expect((await post('/api/admin/demo-reset')).status).toBe(400);
    const res = await fetch(base + '/api/admin/demo-reset', { method: 'POST', headers: { 'X-ComeUnity-Confirm': 'demo-reset' } });
    expect(res.status).toBe(200);
    expect((await get('/api/clock')).dayOffset).toBe(0);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE layer = 'generic' AND review_status != 'approved'`).get() as { n: number }).n).toBe(0);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE layer = 'personal'`).get() as { n: number }).n).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_synthetic = 1').get() as { n: number }).n).toBe(30);
  });
});
