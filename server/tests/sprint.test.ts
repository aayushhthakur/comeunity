import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { ingestSource, loadSkills, sourceAlignment } from '../src/lake/ingest';
import { seedAll } from '../src/seed/seed';
import { breakDownGoal, draftCards } from '../src/sprint/breakdown';
import { saveProfile } from '../src/student';

const DEMO = config.users.demoUserId;
const THRESHOLD = config.lake.alignmentThreshold;

const MARKET_ENTRY_TEXT = `Should a company enter a new market? Start with barriers to entry, then the entry mode:
a joint venture, an acquisition or a greenfield build. Ask how the incumbent will respond to a new entrant, and
whether the new geography needs localisation. Market entry decisions turn on these barriers.`;
const UNALIGNED_TEXT = 'Sourdough starters need feeding twice a day. Keep the jar somewhere warm, discard half, and add equal parts flour and water until the dough doubles.';

let db: DB;
let server: Server;
let base: string;

const request = (method: string, path: string, body?: unknown) => fetch(base + path, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
}).then(async r => ({ status: r.status, body: await r.json() as any }));
const board = async () => (await request('GET', '/api/sprint')).body.cards as any[];
const cardFor = async (skill: string) => (await board()).find(c => c.skillIds.includes(skill));
const statuses = () => JSON.stringify(db.prepare('SELECT id, status FROM sprint_cards WHERE user_id = ? ORDER BY id').all(DEMO));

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

describe('sprint board', () => {
  it('has the five states and starts with the seeded capture linked to its card', async () => {
    const { body } = await request('GET', '/api/sprint');
    expect(body.states).toEqual(['backlog', 'this_sprint', 'in_progress', 'ready_to_verify', 'done']);
    const growth = body.cards.find((c: any) => c.skillIds.includes('growth'));
    expect(growth.status).toBe('ready_to_verify');
    expect(growth.links[0]).toMatchObject({ skillId: 'growth' });
    expect(growth.links[0].relevance).toBeGreaterThanOrEqual(THRESHOLD);
  });

  it('moves a card to Ready to verify when aligned content is captured, and never to Done', async () => {
    expect((await cardFor('market-entry')).status).toBe('this_sprint');
    const done = (await board()).filter(c => c.status === 'done').map(c => c.id);

    const { body } = await request('POST', '/api/capture', { url: 'https://example.com/entry', title: 'Market entry in 10 minutes', type: 'article', text: MARKET_ENTRY_TEXT });
    const card = await cardFor('market-entry');
    expect(card.status).toBe('ready_to_verify');
    expect(card.links.map((l: any) => l.title)).toContain('Market entry in 10 minutes');
    expect(body.cards).toContainEqual({ id: card.id, moved: true, title: card.title });
    expect((await board()).filter(c => c.status === 'done').map(c => c.id)).toEqual(done);
  });

  it('leaves the board alone when a capture is not aligned', async () => {
    const before = statuses();
    const { body } = await request('POST', '/api/capture', { url: 'https://example.com/bread', title: 'Sourdough', type: 'article', text: UNALIGNED_TEXT });
    expect(body.cards).toEqual([]);
    expect(statuses()).toBe(before);
  });

  it('lets a student plan a card but not finish one', async () => {
    const mna = await cardFor('mna');
    expect((await request('PATCH', `/api/sprint/cards/${mna.id}`, { status: 'in_progress' })).status).toBe(200);
    expect((await cardFor('mna')).status).toBe('in_progress');
    expect((await request('PATCH', `/api/sprint/cards/${mna.id}`, { status: 'done' })).status).toBe(409);
    // No captured content on M&A, so it can't be marked ready by hand.
    expect((await request('PATCH', `/api/sprint/cards/${mna.id}`, { status: 'ready_to_verify' })).status).toBe(409);
    const done = (await board()).find(c => c.status === 'done');
    expect((await request('PATCH', `/api/sprint/cards/${done.id}`, { status: 'backlog' })).status).toBe(409);
    expect((await request('PATCH', `/api/sprint/cards/${mna.id}`, { status: 'nope' })).status).toBe(400);
  });

  it('links a new card to what was already captured on its skill', async () => {
    const { status, body } = await request('POST', '/api/sprint/cards', { title: 'Market entry: entry modes', skillId: 'market-entry', storyPoints: 2 });
    expect(status).toBe(201);
    const card = body.cards.find((c: any) => c.title === 'Market entry: entry modes');
    expect(card.status).toBe('ready_to_verify');
    expect(card.links.length).toBeGreaterThan(0);
    expect((await request('POST', '/api/sprint/cards', { title: 'x', skillId: 'market-entry', storyPoints: 4 })).status).toBe(400);
  });

  it('breaks the goal into cards for skills with none, once', async () => {
    expect(await cardFor('competitive-dynamics')).toBeUndefined();
    const first = await breakDownGoal(db, DEMO, null);
    expect(first.created?.map(c => c.skillId)).toEqual(['competitive-dynamics']);
    const card = await cardFor('competitive-dynamics');
    expect(card).toMatchObject({ status: 'backlog', storyPoints: config.sprint.defaultStoryPoints });
    const again = await breakDownGoal(db, DEMO, null);
    expect(again.created).toEqual([]);
  });

  it('uses the LLM card when it is valid and the default when it is not', async () => {
    const skills = [{ id: 'pricing', name: 'Pricing', description: '' }, { id: 'mna', name: 'M&A', description: '' }];
    const chat = (async () => ({ cards: [
      { skillId: 'pricing', title: 'Pricing: value-based pricing', storyPoints: 5 },
      { skillId: 'mna', title: 'M&A: synergies', storyPoints: 4 },
    ] })) as any;
    const drafts = await draftCards('Consulting role', skills, chat);
    expect(drafts[0]).toEqual({ skillId: 'pricing', title: 'Pricing: value-based pricing', storyPoints: 5, sizedBy: 'ai' });
    expect(drafts[1]).toMatchObject({ storyPoints: config.sprint.defaultStoryPoints, sizedBy: 'default' });
  });
});

describe('personal feed', () => {
  const feed = async () => (await request('GET', '/api/feed')).body;

  it('holds what the student did: captures, cards passed and Arena days, newest first', async () => {
    const { items } = await feed();
    const capture = items.find((i: any) => i.title === 'Market entry in 10 minutes');
    expect(capture.kind).toBe('capture');
    expect(capture.cards.length).toBeGreaterThan(0);
    const done = db.prepare(`SELECT id FROM sprint_cards WHERE user_id = ? AND status = 'done' ORDER BY id`).all(DEMO) as { id: number }[];
    expect(done.length).toBeGreaterThan(0);
    expect(items.filter((i: any) => i.kind === 'card').map((i: any) => i.cardId).sort()).toEqual(done.map(c => c.id));
    const days = items.filter((i: any) => i.kind === 'arena');
    expect(days.length).toBeGreaterThan(0);
    expect(days.length).toBeLessThanOrEqual(config.feed.arenaDays);
    expect(days[0].answers).toBeGreaterThanOrEqual(days[0].correct);
    const dates = items.map((i: any) => i.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('lists nothing from the generic or professor lake, and does not open it', async () => {
    const { items } = await feed();
    const shared = new Set((db.prepare(`SELECT id FROM sources WHERE lake != 'personal'`).all() as { id: number }[]).map(s => s.id));
    expect(items.some((i: any) => shared.has(i.sourceId))).toBe(false);
    for (const id of [...shared].slice(0, 3)) expect((await request('POST', `/api/feed/${id}/open`)).status).toBe(404);
    const professor = db.prepare(`SELECT id FROM sources WHERE lake = 'professor'`).get() as { id: number };
    expect((await request('POST', `/api/feed/${professor.id}/open`)).status).toBe(404);
  });

  it('opens a capture, records the read and moves no card', async () => {
    const capture = (await feed()).items.find((i: any) => i.kind === 'capture' && !i.read);
    const before = statuses();
    const { status, body } = await request('POST', `/api/feed/${capture.sourceId}/open`);
    expect(status).toBe(200);
    expect(body.body.length).toBeGreaterThan(0);
    expect(statuses()).toBe(before);
    expect((await feed()).items.find((i: any) => i.sourceId === capture.sourceId).read).toBe(true);
  });

  it('never shows or opens another student\'s capture', async () => {
    const sourceId = await ingestSource(db, {
      userId: 1001, lake: 'personal', type: 'article', title: 'Private notes', text: MARKET_ENTRY_TEXT,
      reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
    }, { embedder: localEmbedder, skills: loadSkills(db) });
    expect((await feed()).items.some((i: any) => i.sourceId === sourceId)).toBe(false);
    expect((await request('POST', `/api/feed/${sourceId}/open`)).status).toBe(404);
  });

  it('does not depend on interests or a goal', async () => {
    const before = (await feed()).items.map((i: any) => i.key);
    saveProfile(db, DEMO, { interests: ['pricing', 'growth'], goal: null });
    const { items, goal } = await feed();
    expect(goal).toBeNull();
    expect(items.map((i: any) => i.key)).toEqual(before);
  });
});
