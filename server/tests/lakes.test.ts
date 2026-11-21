import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../src/app';
import { ask } from '../src/ask';
import { ensureProfessor } from '../src/auth';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { resetToDemo, seedAll } from '../src/seed/seed';

let db: DB;
let server: Server;
let base: string;

// A browser stand-in that keeps the session cookie between calls.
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
const PROFESSOR = { PROFESSOR_EMAIL: 'professor@example.test', PROFESSOR_PASSWORD: PASSWORD };
const LECTURE = 'Lecture 6: Setting a price (synthetic)';
const PRICING = 'How should I set the price floor and ceiling for a new product?';
const MNA = 'How do synergies and valuation decide an acquisition in M&A due diligence?';

let student: ReturnType<typeof client>;
let professor: ReturnType<typeof client>;

const titles = (lake: string) => (db.prepare('SELECT title FROM sources WHERE lake = ?').all(lake) as { title: string }[]).map(s => s.title);
const statuses = () => new Map((db.prepare('SELECT id, status FROM sprint_cards WHERE user_id = 1').all() as { id: number; status: string }[]).map(c => [c.id, c.status]));

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  ensureProfessor(db, PROFESSOR);
  server = createApp(db).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}`;
  student = client();
  await student('POST', '/api/auth/demo');
  professor = client();
  await professor('POST', '/api/auth/sign-in', { email: PROFESSOR.PROFESSOR_EMAIL, password: PASSWORD });
});

afterAll(() => {
  server.close();
  db.close();
});

describe('what a student can list', () => {
  it('turns a student away from the generic lake and the professor lake', async () => {
    expect((await student('GET', '/api/lake/generic')).status).toBe(403);
    expect((await student('GET', '/api/lake/search?q=pricing')).status).toBe(403);
    expect((await student('GET', '/api/professor/material')).status).toBe(403);
    expect((await student('POST', '/api/professor/material', { title: 'Mine', text: 'x'.repeat(200) })).status).toBe(403);
  });

  it('lists nothing from the shared lakes in the Library, the Feed or the coverage counts', async () => {
    const shared = [...titles('generic'), ...titles('professor')];
    expect(shared.length).toBeGreaterThan(20);
    for (const path of ['/api/library', '/api/feed', '/api/student/coverage', '/api/student/skills']) {
      const res = await student('GET', path);
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      for (const title of shared) expect(text).not.toContain(title);
    }
  });

  it('does not open a shared source from the Feed', async () => {
    const { id } = db.prepare(`SELECT id FROM sources WHERE lake = 'generic' LIMIT 1`).get() as { id: number };
    expect((await student('POST', `/api/feed/${id}/open`)).status).toBe(404);
  });
});

describe('the professor lake', () => {
  it('signs a professor in to their own material and nothing else', async () => {
    const me = await professor('GET', '/api/auth/me');
    expect(me.body.user.role).toBe('professor');
    const { body } = await professor('GET', '/api/professor/material');
    expect(body.material.map((m: any) => m.title)).toEqual([LECTURE]);
    expect(body.material[0].passages).toBeGreaterThan(0);
    for (const path of ['/api/library', '/api/ask', '/api/lake/generic', '/api/admin/questions']) {
      expect((await professor('GET', path)).status).toBe(403);
    }
  });

  it('takes new material, which students then reach only through an answer', async () => {
    const text = 'Dynamic surge tariffs for ferry crossings rise when the harbour queue lengthens. '
      + 'A ferry operator sets the surge tariff from the harbour queue length and the tide timetable, and caps it so regular commuters keep crossing.';
    expect((await professor('POST', '/api/professor/material', { title: 'Short', text: 'too short' })).status).toBe(400);
    const added = await professor('POST', '/api/professor/material', { title: 'Lecture 7: Ferry tariffs', type: 'slides', text });
    expect(added.status).toBe(201);
    expect(added.body.material.map((m: any) => m.title)).toContain('Lecture 7: Ferry tariffs');

    expect(JSON.stringify((await student('GET', '/api/library')).body)).not.toContain('Ferry tariffs');
    const answer = await student('POST', '/api/ask', { question: 'How does a ferry operator set a surge tariff from the harbour queue?' });
    expect(answer.body.citations[0]).toMatchObject({ title: 'Lecture 7: Ferry tariffs', lake: 'professor' });
    const reached = (await professor('GET', '/api/professor/material')).body.material.find((m: any) => m.title === 'Lecture 7: Ferry tariffs');
    expect(reached.studentsReached).toBe(1);
  });
});

describe('ask', () => {
  it('answers from the lakes, naming each source, its lake and a line quoted from it', async () => {
    const { status, body } = await student('POST', '/api/ask', { question: PRICING });
    expect(status).toBe(201);
    expect(body.answeredBy).toBe('offline');
    expect(body.citations.length).toBeGreaterThan(0);
    expect(body.citations.map((c: any) => c.title)).toContain(LECTURE);
    for (const c of body.citations) {
      expect(['generic', 'professor', 'personal']).toContain(c.lake);
      expect(c.quote.length).toBeGreaterThan(10);
      expect(body.answer).toContain(`[${c.n}]`);
      const source = db.prepare('SELECT body FROM sources WHERE id = ?').get(c.sourceId) as { body: string };
      expect(source.body.replace(/\s+/g, ' ')).toContain(c.quote.replace(/…$/, '').slice(0, 60));
    }
  });

  it('moves a waiting card to Ready to verify when an answer cites its skill, and never to Done', async () => {
    const before = statuses();
    const { body } = await student('POST', '/api/ask', { question: MNA });
    const moved = body.cards.filter((c: any) => c.moved);
    expect(moved.length).toBeGreaterThan(0);
    const after = statuses();
    for (const card of moved) {
      expect(['backlog', 'this_sprint', 'in_progress']).toContain(before.get(card.cardId));
      expect(after.get(card.cardId)).toBe('ready_to_verify');
    }
    for (const [id, status] of after) if (status === 'done') expect(before.get(id)).toBe('done');
  });

  it('gives no answer, and moves nothing, when the lakes do not cover the question', async () => {
    const before = statuses();
    for (const question of ['What is the weather in Paris tomorrow?', 'Who won the cricket world cup?', 'quokka']) {
      const { body } = await student('POST', '/api/ask', { question });
      expect(body).toMatchObject({ answeredBy: 'none', citations: [], cards: [] });
    }
    expect(statuses()).toEqual(before);
  });

  it('rejects an empty or over-long question', async () => {
    expect((await student('POST', '/api/ask', { question: '  ' })).status).toBe(400);
    expect((await student('POST', '/api/ask', { question: 'x'.repeat(2000) })).status).toBe(400);
  });

  it('keeps the student\'s questions, newest first', async () => {
    const { body } = await student('GET', '/api/ask');
    expect(body.asks.length).toBeGreaterThan(3);
    expect(body.asks.map((a: any) => a.question)).toContain(PRICING);
    const ids = body.asks.map((a: any) => a.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
  });

  it('never cites another student\'s notes', async () => {
    const other = client();
    await other('POST', '/api/auth/sign-up', { name: 'Asha Rao', email: 'asha@example.test', password: PASSWORD });
    const text = 'Zanzibar clove auctions run on sealed bids each monsoon. '
      + 'A clove exporter reads the sealed bids from the Zanzibar auction to judge how much stock the monsoon harvest will release.';
    expect((await other('POST', '/api/capture', { title: 'Clove auctions', type: 'article', text })).status).toBe(201);
    const question = 'How do sealed bids work at the Zanzibar clove auction?';
    const theirs = await other('POST', '/api/ask', { question });
    expect(theirs.body.citations[0]).toMatchObject({ title: 'Clove auctions', lake: 'personal' });
    const mine = await student('POST', '/api/ask', { question });
    expect(mine.body.citations.map((c: any) => c.title)).not.toContain('Clove auctions');
    expect((await student('GET', '/api/ask')).body.asks.every((a: any) => a.id !== theirs.body.id)).toBe(true);
  });

  it('checks what the model returns: quotes must be in the passage, and sources are numbered once', async () => {
    const chat = (async () => ({
      answer: 'Start from the floor [1]. Then find the ceiling [3]. A bad passage number is dropped [9].',
      citations: [{ passage: 1, quote: 'A sentence the passage does not contain.' }, { passage: 3, quote: '' }, { passage: 9, quote: 'x' }],
    })) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    expect(result.answeredBy).toBe('gemini');
    expect(result.answer).not.toContain('[9]');
    expect(result.citations.map(c => c.n)).toEqual(result.citations.map((_c, i) => i + 1));
    expect(new Set(result.citations.map(c => c.sourceId)).size).toBe(result.citations.length);
    for (const c of result.citations) {
      expect(c.quote).not.toContain('does not contain');
      expect(c.quote.length).toBeGreaterThan(0);
    }
  });

  it('lists every source the answer points at, also when the model cites two at once and lists neither', async () => {
    const seen: string[] = [];
    const chat = (async (input: any) => {
      seen.push(input.user);
      return { answer: 'Start from the floor [1][1]. Then the ceiling [2, 6]. And a bad one [9, 1].', citations: [{ passage: 1, quote: '' }] };
    }) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    const numbers = [...result.answer.matchAll(/\[([\d, ]+)\]/g)].flatMap(m => m[1].split(', ').map(Number));
    expect(numbers.length).toBeGreaterThanOrEqual(4);
    expect(result.answer).not.toMatch(/9/);
    expect(result.answer).toContain('floor [1]. Then');
    expect([...new Set(numbers)].sort()).toEqual(result.citations.map(c => c.n));
    for (const c of result.citations) expect(seen[0]).toContain(c.passage);
  });

  it('says whose each source is and links to the original when it has one', async () => {
    db.prepare(`UPDATE sources SET url = 'https://example.com/lecture-6' WHERE lake = 'professor'`).run();
    const professor = db.prepare(`SELECT u.name FROM sources s JOIN users u ON u.id = s.user_id WHERE s.lake = 'professor'`).get() as { name: string };
    const chat = (async (input: any) => ({ answer: [...input.user.matchAll(/^\[(\d)\]/gm)].map(m => `Claim [${m[1]}].`).join(' '), citations: [] })) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    const lakes = new Set(result.citations.map(c => c.lake));
    expect(lakes.has('professor')).toBe(true);
    for (const c of result.citations) {
      expect(c.owner).toBe(c.lake === 'professor' ? professor.name : null);
      if (c.lake === 'professor') expect(c.url).toBe('https://example.com/lecture-6');
      if (c.lake === 'generic') expect(c.url).toBeNull();
    }
    const stored = (await student('GET', '/api/ask')).body.asks.find((a: any) => a.id === result.id);
    expect(stored.citations).toEqual(result.citations);
  });

  it('falls back to quoting the sources when the model fails', async () => {
    const chat = (async () => { throw new Error('model down'); }) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    expect(result.answeredBy).toBe('offline');
    expect(result.citations.length).toBeGreaterThan(0);
    const log = db.prepare('SELECT error FROM ask_contexts WHERE ask_id = ?').get(result.id) as { error: string };
    expect(log.error).toBe('model down');
  });

  it('still answers when the embedding model cannot be reached, matching passages by shared words', async () => {
    const down = { ...localEmbedder, live: true, embed: async () => { throw new Error('NVIDIA /embeddings timed out'); } };
    const chat = (async () => ({ answer: 'Start from the floor [1].', citations: [{ passage: 1, quote: '' }] })) as any;
    const result = await ask(db, 1, PRICING, { embedder: down, chat });
    expect(result.answeredBy).toBe('gemini');
    expect(result.citations.length).toBe(1);
    const log = db.prepare('SELECT embed_model, error, passages FROM ask_contexts WHERE ask_id = ?').get(result.id) as any;
    expect(log.embed_model).toBe(localEmbedder.model);
    expect(log.error).toBe('Searched by shared words: NVIDIA /embeddings timed out');
    expect(JSON.parse(log.passages).every((p: any) => p.sent)).toBe(true);
  });

  it('logs what each answer was prepared from: every passage retrieved, which were sent and which were cited', async () => {
    const chat = (async () => ({ answer: 'Start from the floor [1].', citations: [{ passage: 1, quote: '' }] })) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    const log = db.prepare('SELECT * FROM ask_contexts WHERE ask_id = ?').get(result.id) as any;
    const passages = JSON.parse(log.passages) as { chunkId: number; sourceId: number; sent: boolean; cited: boolean }[];
    expect(log).toMatchObject({ user_id: 1, prompt_version: 'ask-v1', embed_model: localEmbedder.model, error: null });
    expect(log.prompt_chars).toBeGreaterThan(0);
    expect(passages.length).toBeGreaterThan(1);
    expect(passages.every(p => p.sent)).toBe(true);
    expect(passages.filter(p => p.cited).map(p => p.sourceId)).toEqual([result.citations[0].sourceId]);
  });
});

describe('reset to demo', () => {
  it('keeps the professor sign-in and puts the seeded lecture back', async () => {
    await resetToDemo(db, { embedder: localEmbedder, cachePath: null });
    const again = client();
    expect((await again('POST', '/api/auth/sign-in', { email: PROFESSOR.PROFESSOR_EMAIL, password: PASSWORD })).status).toBe(200);
    expect((await again('GET', '/api/professor/material')).body.material.map((m: any) => m.title)).toEqual([LECTURE]);
  });
});
