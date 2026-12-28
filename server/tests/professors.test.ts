import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../src/app';
import { createAccount } from '../src/auth';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { retrieve } from '../src/lake/retrieve';
import { resetToDemo, seedAll } from '../src/seed/seed';

let db: DB;
let server: Server;
let base: string;

function client() {
  let cookie = '';
  return async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() as any };
  };
}

const PASSWORD = 'correct horse battery';
const TITLE = 'Lecture 7: Ferry tariffs';
const TEXT = 'Dynamic surge tariffs for ferry crossings rise when the harbour queue lengthens. '
  + 'A ferry operator sets the surge tariff from the harbour queue length and the tide timetable, and caps it so regular commuters keep crossing.';
const QUESTION = 'How does a ferry operator set a surge tariff from the harbour queue?';

let student: ReturnType<typeof client>;
let other: ReturnType<typeof client>;
let professor: ReturnType<typeof client>;
let rao: number;
let studentUser: number;
let materialId: number;

const at = (path = '') => `/api/professors/${rao}${path}`;
const library = async (who = student) => (await who('GET', '/api/library')).body.captured as any[];
const feed = async (who = student) => (await who('GET', '/api/feed')).body.items as any[];

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
  createAccount(db, { name: 'Admin', email: 'admin@example.test', password: PASSWORD, role: 'admin' });
  rao = createAccount(db, { name: 'Asha Rao', email: 'rao@example.test', password: PASSWORD, role: 'professor' }).id;
  studentUser = createAccount(db, { name: 'Mira', email: 'mira@example.test', password: PASSWORD, role: 'student' }).id;
  createAccount(db, { name: 'Dev', email: 'dev@example.test', password: PASSWORD, role: 'student' });
  server = createApp(db).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}`;
  [student, other, professor] = [client(), client(), client()];
  await student('POST', '/api/auth/sign-in', { email: 'mira@example.test', password: PASSWORD });
  await other('POST', '/api/auth/sign-in', { email: 'dev@example.test', password: PASSWORD });
  await professor('POST', '/api/auth/sign-in', { email: 'rao@example.test', password: PASSWORD });
  const added = await professor('POST', '/api/professor/material', { title: TITLE, type: 'video', text: TEXT });
  materialId = added.body.id;
});

afterAll(() => {
  server.close();
  db.close();
});

describe('finding a professor', () => {
  it('lists every professor, without admins, emails or material titles', async () => {
    const { status, body } = await student('GET', '/api/professors');
    expect(status).toBe(200);
    expect(body.professors.map((p: any) => p.name)).toEqual(['Asha Rao', 'Demo Professor']);
    expect(body.professors[0]).toMatchObject({ materials: 1, subscribed: false });
    expect(JSON.stringify(body)).not.toMatch(/example\.test|Lecture/);
  });

  it('is for students only', async () => {
    expect((await professor('GET', '/api/professors')).status).toBe(403);
    expect((await client()('GET', '/api/professors')).status).toBe(401);
  });

  it('keeps materials closed until the student subscribes', async () => {
    for (const [method, path] of [['GET', '/materials'], ['GET', `/materials/${materialId}`], ['POST', `/materials/${materialId}/library`]]) {
      const res = await student(method, at(path));
      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain('Ferry');
    }
    expect((await student('PUT', `/api/professors/${studentUser}/subscription`)).status).toBe(404);
  });
});

describe('a subscriber', () => {
  it('reads the materials, and subscribing opens them to that student alone', async () => {
    expect((await student('PUT', at('/subscription'))).body.professor.subscribed).toBe(true);
    expect((await student('PUT', at('/subscription'))).status).toBe(200);
    expect((await student('GET', at('/materials'))).body.materials).toMatchObject([{ title: TITLE, inLibrary: false }]);
    expect((await student('GET', at(`/materials/${materialId}`))).body.body).toBe(TEXT);
    expect((await other('GET', at('/materials'))).status).toBe(403);
    const own = (await professor('GET', '/api/professor/material')).body;
    expect(own.subscribers).toBe(1);
    // Reading is not an answer citing it.
    expect(own.material[0].studentsReached).toBe(0);
  });

  it('cannot reach another professor\'s material through this one', async () => {
    const { id } = db.prepare(`SELECT id FROM sources WHERE lake = 'professor' AND user_id != ?`).get(rao) as { id: number };
    expect((await student('GET', at(`/materials/${id}`))).status).toBe(404);
    expect((await student('POST', at(`/materials/${id}/library`))).status).toBe(404);
  });

  it('adds a material to the library once, and it shows in the feed', async () => {
    const [first, second] = await Promise.all([student('POST', at(`/materials/${materialId}/library`)), student('POST', at(`/materials/${materialId}/library`))]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.sourceId).toBe(second.body.sourceId);

    expect(await library()).toMatchObject([{ id: first.body.sourceId, title: TITLE, professor: 'Asha Rao', passages: 1 }]);
    const [story] = await feed();
    expect(story).toMatchObject({ kind: 'capture', sourceId: first.body.sourceId, professor: 'Asha Rao' });
    expect(story.excerpt).toContain('Dynamic surge tariffs');
    const opened = await student('POST', `/api/feed/${first.body.sourceId}/open`);
    expect(opened.body.body).toBe(TEXT);
    expect((await student('GET', at('/materials'))).body.materials[0].inLibrary).toBe(true);
    expect(await library(other)).toEqual([]);
  });

  it('gets the material once in an answer, under the professor\'s name', async () => {
    const hits = await retrieve(db, { userId: studentUser, owners: ['system', 'professor', 'student'], query: QUESTION, embedder: localEmbedder });
    expect(hits.filter(h => h.sourceTitle === TITLE).map(h => h.lake)).toEqual(['professor']);
    // A search that leaves the professor lake out still finds the student's copy.
    const own = await retrieve(db, { userId: studentUser, owners: ['student'], query: QUESTION, embedder: localEmbedder });
    expect(own.map(h => h.sourceTitle)).toEqual([TITLE]);
  });

  it('reuses the feed article already written for another student', async () => {
    const mine = (await library())[0].id;
    db.prepare('INSERT INTO source_summaries (source_id, user_id, summary, written_by, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(mine, studentUser, 'Ferries charge more when the queue is long.', 'llm', new Date().toISOString());
    await other('PUT', at('/subscription'));
    await other('POST', at(`/materials/${materialId}/library`));
    expect((await feed(other))[0].excerpt).toBe('Ferries charge more when the queue is long.');
  });

  it('can remove it from the library and add it again', async () => {
    const { id } = (await library())[0];
    expect((await student('DELETE', `/api/library/${id}`)).body.captured).toEqual([]);
    expect(await feed()).toEqual([]);
    expect((await student('POST', at(`/materials/${materialId}/library`))).status).toBe(201);
  });
});

describe('subscribing to all', () => {
  it('subscribes to every professor at once, and each can still be dropped', async () => {
    const all = await student('PUT', '/api/professors/subscriptions');
    expect(all.body.professors.map((p: any) => p.subscribed)).toEqual([true, true]);
    expect((await student('PUT', '/api/professors/subscriptions')).status).toBe(200);
    expect((await professor('PUT', '/api/professors/subscriptions')).status).toBe(403);
    await student('DELETE', '/api/professors/2/subscription');
    expect((await student('GET', '/api/professors')).body.professors.map((p: any) => p.subscribed)).toEqual([true, false]);
  });
});

describe('what stays', () => {
  it('keeps the copy after unsubscribing', async () => {
    expect((await student('DELETE', at('/subscription'))).body.professor.subscribed).toBe(false);
    expect((await student('GET', at('/materials'))).status).toBe(403);
    expect(await library()).toHaveLength(1);
  });

  it('keeps the copy, and answers from it, after the professor removes the original', async () => {
    expect((await professor('DELETE', `/api/professor/material/${materialId}`)).status).toBe(200);
    expect(await library()).toMatchObject([{ title: TITLE, professor: 'Asha Rao' }]);
    const hits = await retrieve(db, { userId: studentUser, owners: ['system', 'professor', 'student'], query: QUESTION, embedder: localEmbedder });
    expect(hits.filter(h => h.sourceTitle === TITLE).map(h => h.lake)).toEqual(['personal']);
  });

  it('shuts Ask out of a professor the student no longer subscribes to', async () => {
    const added = await professor('POST', '/api/professor/material', { title: 'Lecture 8: Lighthouse dues', text: 'Lighthouse dues are charged on each vessel by its net tonnage. '.repeat(3) });
    expect(added.status).toBe(201);
    const question = { question: 'How are lighthouse dues charged on a vessel by net tonnage?' };
    const cited = async (who: typeof student) => ((await who('POST', '/api/ask', question)).body.citations as any[]).map(c => c.title);
    expect(await cited(student)).not.toContain('Lecture 8: Lighthouse dues');
    // The other student is still subscribed, unless they switch professors off for a question.
    const only = async (libraries: unknown) => (await other('POST', '/api/ask', { ...question, libraries })).body;
    const limited = await only(['generic', 'personal']);
    expect(limited.citations.every((c: any) => c.lake !== 'professor')).toBe(true);
    expect(limited.lookedIn).toEqual(['generic', 'personal']);
    expect((await only(['professor'])).citations.map((c: any) => c.title)).toEqual(['Lecture 8: Lighthouse dues']);
    for (const bad of [[], ['admin'], 'professor']) expect((await other('POST', '/api/ask', { ...question, libraries: bad })).status).toBe(400);
    expect(await cited(other)).toContain('Lecture 8: Lighthouse dues');
  });

  it('answers from the student\'s own copy once they unsubscribe, and names the professor while they don\'t', async () => {
    const found = async (userId: number) => (await retrieve(db, {
      userId, owners: ['system', 'professor', 'student'], subscribedOnly: true, query: 'lighthouse dues net tonnage', embedder: localEmbedder,
    })).filter(h => h.sourceTitle === 'Lecture 8: Lighthouse dues').map(h => h.lake);
    const { id } = db.prepare(`SELECT id FROM sources WHERE title = 'Lecture 8: Lighthouse dues' AND lake = 'professor'`).get() as { id: number };
    await student('PUT', at('/subscription'));
    await student('POST', at(`/materials/${id}/library`));
    expect(await found(studentUser)).toEqual(['professor']);
    await student('DELETE', at('/subscription'));
    expect(await found(studentUser)).toEqual(['personal']);
  });

  it('keeps subscriptions, not copies, through a demo reset', async () => {
    await resetToDemo(db, { embedder: localEmbedder, cachePath: null });
    // The other student's, and the one the demo student is seeded with.
    expect(db.prepare('SELECT user_id FROM professor_subscriptions WHERE professor_id = ?').pluck().all(rao)).toHaveLength(1);
    expect(db.prepare('SELECT professor_id FROM professor_subscriptions WHERE user_id = 1').pluck().all()).toEqual([2]);
    expect(db.prepare('SELECT COUNT(*) FROM library_copies').pluck().get()).toBe(0);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
});
