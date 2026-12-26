import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../src/app';
import { config } from '@comeunity/shared';
import { ask, askHistory, askPrompt, type Kind, KINDS, pickPassages, PROMPT_VERSION, recentTurns, searchesFor } from '../src/ask';
import { fillBackup, reembed } from '../src/lake/reembed';
import { createAccount, ensureProfessor } from '../src/auth';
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

  it('renames and describes material, and shows the new name and description under an answer that cites it', async () => {
    const ferry = (await professor('GET', '/api/professor/material')).body.material.find((m: any) => m.title === 'Lecture 7: Ferry tariffs');
    expect((await professor('PATCH', `/api/professor/material/${ferry.id}`, { title: '  ' })).status).toBe(400);
    const changed = await professor('PATCH', `/api/professor/material/${ferry.id}`, { title: 'Ferry pricing', description: 'How a ferry sets surge tariffs.' });
    expect(changed.body.material.find((m: any) => m.id === ferry.id)).toMatchObject({ title: 'Ferry pricing', description: 'How a ferry sets surge tariffs.', url: ferry.url });
    const asks = (await student('GET', '/api/ask')).body.asks;
    const cited = asks.flatMap((a: any) => a.citations).find((c: any) => c.sourceId === ferry.id);
    expect(cited).toMatchObject({ title: 'Ferry pricing', about: 'How a ferry sets surge tariffs.' });
    expect((await student('PATCH', `/api/professor/material/${ferry.id}`, { title: 'Mine now' })).status).toBe(403);
    // Renamed material is embedded again with its new title; until then search uses the backup.
    await new Promise(done => setTimeout(done, 50));
    const models = db.prepare('SELECT DISTINCT embed_model AS m FROM chunks WHERE source_id = ?').all(ferry.id) as { m: string }[];
    expect(models.map(r => r.m)).toEqual([localEmbedder.model]);
  });

  it('removes material and its passages, keeping test questions written from it', async () => {
    const text = 'Lighthouse keepers log the beam rotation period every night and report any drift to the harbour master. '.repeat(3);
    const added = await professor('POST', '/api/professor/material', { title: 'Lighthouse logs', type: 'slides', text });
    const id = added.body.material.find((m: any) => m.title === 'Lighthouse logs').id;
    const chunk = db.prepare('SELECT id FROM chunks WHERE source_id = ?').get(id) as { id: number };
    const question = db.prepare(`INSERT INTO questions (user_id, slug, skill_id, case_type, layer, difficulty, story_points, format, prompt, answer_key, review_status, created_by, source_chunk_id)
      SELECT 1, 'lighthouse-test', id, 'concept', 'professor', 2, 1, 'open', 'What is logged?', '{}', 'approved', 'ai', ? FROM skills LIMIT 1`).run(chunk.id).lastInsertRowid;

    const removed = await professor('DELETE', `/api/professor/material/${id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.material.map((m: any) => m.title)).not.toContain('Lighthouse logs');
    expect((db.prepare('SELECT COUNT(*) AS n FROM chunks WHERE source_id = ?').get(id) as { n: number }).n).toBe(0);
    expect(db.prepare('SELECT source_chunk_id FROM questions WHERE id = ?').get(question)).toEqual({ source_chunk_id: null });
    expect((await professor('DELETE', `/api/professor/material/${id}`)).status).toBe(404);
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

  it('keeps a rating with the answer, shows it to the admin without a name, and changes nothing else', async () => {
    const [target] = (await student('GET', '/api/ask')).body.asks;
    expect(target.rating).toBeNull();
    const rate = (body: unknown, who = student, id = target.id) => who('PUT', `/api/ask/${id}/rating`, body);
    expect((await rate({ liked: false, reason: 'too_general' })).body.rating).toEqual({ liked: false, reason: 'too_general' });
    expect((await student('GET', '/api/ask')).body.asks[0]).toEqual({ ...target, rating: { liked: false, reason: 'too_general' } });
    for (const bad of [{}, { liked: 'yes' }, { liked: true, reason: 'wrong' }, { liked: false, reason: 'rude' }]) expect((await rate(bad)).status).toBe(400);
    expect((await rate({ liked: true }, professor)).status).toBe(403);
    expect((await rate({ liked: true }, student, 999999)).status).toBe(404);
    const other = client();
    await other('POST', '/api/auth/sign-up', { name: 'Other', email: 'other@example.test', password: PASSWORD });
    expect((await rate({ liked: true }, other)).status).toBe(404);

    createAccount(db, { name: 'Admin', email: 'ratings-admin@example.test', password: PASSWORD, role: 'admin' });
    const admin = client();
    await admin('POST', '/api/auth/sign-in', { email: 'ratings-admin@example.test', password: PASSWORD });
    const seen = (await admin('GET', '/api/admin/ratings')).body;
    expect(seen.groups).toMatchObject([{ liked: 0, notHelpful: 1 }]);
    expect(seen.rated).toMatchObject([{ id: target.id, question: target.question, liked: false, reason: 'too_general' }]);
    expect(JSON.stringify(seen)).not.toMatch(/user|student_?name/i);
    expect((await student('GET', '/api/admin/ratings')).status).toBe(403);

    expect((await rate({ liked: null })).body.rating).toBeNull();
    expect((await student('GET', '/api/ask')).body.asks[0].rating).toBeNull();
    await rate({ liked: true });
  });

  it('removes a past answer from the student\'s own history only, keeping what it did', async () => {
    const before = (await student('GET', '/api/ask')).body.asks;
    const target = before[0];
    const reads = (db.prepare('SELECT COUNT(*) AS n FROM source_reads WHERE user_id = 1').get() as { n: number }).n;
    expect((await professor('DELETE', `/api/ask/${target.id}`)).status).toBe(403);
    const removed = await student('DELETE', `/api/ask/${target.id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.asks.map((a: any) => a.id)).not.toContain(target.id);
    expect(removed.body.asks.length).toBe(before.length - 1);
    expect(db.prepare('SELECT 1 FROM ask_contexts WHERE ask_id = ?').get(target.id)).toBeUndefined();
    expect(db.prepare('SELECT 1 FROM ask_ratings WHERE ask_id = ?').get(target.id)).toBeUndefined();
    expect((db.prepare('SELECT COUNT(*) AS n FROM source_reads WHERE user_id = 1').get() as { n: number }).n).toBe(reads);
    expect((await student('DELETE', `/api/ask/${target.id}`)).status).toBe(404);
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

  it('asks the writer again when its reply is not valid JSON', async () => {
    let calls = 0;
    const chat = (async () => {
      if (++calls === 1) throw new Error('The LLM did not return JSON');
      return { answer: 'Start from the floor [1].', citations: [] };
    }) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    expect(calls).toBe(2);
    expect(result.answeredBy).toBe('gemini');
  });

  it('falls back to quoting the sources when the model fails', async () => {
    const chat = (async () => { throw new Error('model down'); }) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    expect(result.answeredBy).toBe('offline');
    expect(result.citations.length).toBeGreaterThan(0);
    const log = db.prepare('SELECT error FROM ask_contexts WHERE ask_id = ?').get(result.id) as { error: string };
    expect(log.error).toBe('model down · model down');
  });

  it('declines, quoting nothing, when the writer finds the passages do not answer the question', async () => {
    for (const answer of ['', 'The provided passages do not state how long that takes. Growth has four sources [1].',
      'you should not pay that because the passages do not give it [1, 2]. Growth has four sources [1].',
      'You cannot determine that based on the provided passages. [1] Growth has four sources [2].']) {
      const chat = (async () => ({ answer, citations: [{ passage: 1, quote: '' }] })) as any;
      const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat, newTopic: true });
      expect(result.answeredBy).toBe('none');
      expect(result.citations).toEqual([]);
    }
  });

  it('searches with the backup model when the embedding model cannot be reached, and by shared words without one', async () => {
    const lake = openDb(':memory:');
    await seedAll(lake, { embedder: localEmbedder, cachePath: null, admin: false });
    await reembed(lake, { model: 'live-model', live: true, embed: async texts => texts.map(() => [1, 0]) });
    // A stand-in for the model on this machine: it scores passages that share the question's first word.
    const backup = { model: 'backup-model', live: true, embed: async (texts: string[]) => texts.map(t => (/floor|price/i.test(t) ? [1, 0] : [0, 1])) };
    await fillBackup(lake, backup);
    const down = { model: 'live-model', live: true, embed: async () => { throw new Error('NVIDIA /embeddings timed out'); } };
    const chat = (async () => ({ answer: 'Start from the floor [1].', citations: [{ passage: 1, quote: '' }] })) as any;

    const viaBackup = await ask(lake, 1, PRICING, { embedder: down, chat, backup });
    expect(viaBackup.answeredBy).toBe('gemini');
    let log = lake.prepare('SELECT embed_model, error, passages FROM ask_contexts WHERE ask_id = ?').get(viaBackup.id) as any;
    expect(log.embed_model).toBe('backup-model');
    expect(log.error).toBe('Searched with backup-model: live-model could not be reached: NVIDIA /embeddings timed out.');
    // The backup's own floor applies: only passages it scores as a match are sent.
    expect(JSON.parse(log.passages).filter((p: any) => p.sent).every((p: any) => p.score >= config.ask.backupMinScore)).toBe(true);

    const viaWords = await ask(lake, 1, PRICING, { embedder: down, chat, backup: null });
    log = lake.prepare('SELECT embed_model, error, passages FROM ask_contexts WHERE ask_id = ?').get(viaWords.id) as any;
    expect(log.embed_model).toBe(localEmbedder.model);
    expect(log.error).toMatch(/could not be reached/);
    // Shared words have no floor: the best passages fill every slot.
    expect(JSON.parse(log.passages).filter((p: any) => p.sent).length).toBe(config.ask.passages);
    lake.close();
  });

  it('uses no score floor when part of the lake is not embedded by the live model yet', async () => {
    const mixed = openDb(':memory:');
    await seedAll(mixed, { embedder: localEmbedder, cachePath: null, admin: false });
    // Every passage on the live model except one, as after material is added during an outage.
    const live = { model: 'live-model', live: true, embed: async (texts: string[]) => texts.map(() => [1, 0]) };
    await reembed(mixed, live);
    mixed.prepare('UPDATE chunks SET embed_model = ? WHERE id = (SELECT MAX(id) FROM chunks)').run(localEmbedder.model);
    const seen: string[] = [];
    const chat = (async (input: any) => { seen.push(input.user); return { answer: 'Start from the floor [1].', citations: [] }; }) as any;
    const result = await ask(mixed, 1, PRICING, { embedder: live, chat });
    const log = mixed.prepare('SELECT embed_model, error, passages FROM ask_contexts WHERE ask_id = ?').get(result.id) as any;
    const passages = JSON.parse(log.passages);
    expect(log.embed_model).toBe(localEmbedder.model);
    expect(log.error).toMatch(/not embedded by live-model yet/);
    expect(log.error).toMatch(/^Searched with local-hash/);
    expect(passages.filter((p: any) => p.sent).length).toBe(config.ask.passages);
    mixed.close();
  });

  it('logs what each answer was prepared from: every passage retrieved, which were sent and which were cited', async () => {
    const chat = (async () => ({ answer: 'Start from the floor [1].', citations: [{ passage: 1, quote: '' }] })) as any;
    const result = await ask(db, 1, PRICING, { embedder: localEmbedder, chat });
    const log = db.prepare('SELECT * FROM ask_contexts WHERE ask_id = ?').get(result.id) as any;
    const passages = JSON.parse(log.passages) as { chunkId: number; sourceId: number; sent: boolean; cited: boolean }[];
    expect(log).toMatchObject({ user_id: 1, prompt_version: PROMPT_VERSION, embed_model: localEmbedder.model, error: null, searches: JSON.stringify([PRICING]) });
    expect(log.prompt_chars).toBeGreaterThan(0);
    expect(passages.length).toBeGreaterThan(config.ask.passages);
    expect(passages.filter(p => p.sent).length).toBe(config.ask.passages);
    expect(passages.filter(p => p.cited).map(p => p.sourceId)).toEqual([result.citations[0].sourceId]);
  });
});

describe('questions about several things', () => {
  const hit = (chunkId: number, sourceId: number, score: number) => ({ chunkId, sourceId, score } as any);

  it('splits a question into one search per thing, and falls back to the question itself', async () => {
    const split = (async () => ({ searches: ["Anthropic's corporate strategy", 'Outthink strategy', 'Outthink strategy', ''] })) as any;
    const only = async (...args: Parameters<typeof searchesFor>) => (await searchesFor(...args)).searches;
    expect(await only('Compare Anthropic with Outthink', split)).toEqual(["Anthropic's corporate strategy", 'Outthink strategy']);
    expect(await only('Q', (async () => ({ searches: [] })) as any)).toEqual(['Q']);
    expect(await only('Q', (async () => { throw new Error('timed out'); }) as any)).toEqual(['Q']);
    expect(await only('Q', null)).toEqual(['Q']);
    const many = (async () => ({ searches: ['a', 'b', 'c', 'd', 'e'] })) as any;
    expect((await only('Q', many)).length).toBe(config.ask.maxSearches);
  });

  it('shares the passage slots between searches and caps any one document', () => {
    // The first search's best passages all come from one long video (source 1).
    const video = [hit(1, 1, 0.9), hit(2, 1, 0.89), hit(3, 1, 0.88), hit(4, 1, 0.87), hit(5, 1, 0.86)];
    const pdf = [hit(10, 2, 0.7), hit(11, 2, 0.69), hit(2, 1, 0.5)];
    const picked = pickPassages([video, pdf], 6, 3);
    expect(picked.map(h => h.chunkId)).toEqual([1, 10, 2, 11, 3]);
    expect(pickPassages([video], 6, 3).map(h => h.chunkId)).toEqual([1, 2, 3]);
  });

  it('asks the writer with passages from each search, each labelled with its document', async () => {
    const split = (async () => ({ searches: ['price floor and ceiling', 'barriers to entry'] })) as any;
    const seen: string[] = [];
    const chat = (async (input: any) => { seen.push(input.user); return { answer: 'Floor [1]. Barriers [2].', citations: [] }; }) as any;
    const result = await ask(db, 1, 'How do pricing and entry barriers relate?', { embedder: localEmbedder, chat, split });
    const log = db.prepare('SELECT searches, passages FROM ask_contexts WHERE ask_id = ?').get(result.id) as any;
    expect(JSON.parse(log.searches)).toEqual(['price floor and ceiling', 'barriers to entry']);
    const titles = [...seen[0].matchAll(/from "([^"]+)"\)/g)].map(m => m[1]);
    expect(titles.length).toBe(config.ask.passages);
    expect(titles.some(t => /price|pricing/i.test(t))).toBe(true);
    expect(titles.some(t => /entry|barrier/i.test(t))).toBe(true);
  });
});

describe('kinds of question', () => {
  it('reads the kind of question, and ignores a kind it does not know', async () => {
    expect((await searchesFor('Q', (async () => ({ kind: 'compare', searches: ['a', 'b'] })) as any)).kind).toBe('compare');
    expect((await searchesFor('Q', (async () => ({ kind: 'case', searches: ['a'] })) as any)).kind).toBe('case');
    expect((await searchesFor('Q', (async () => ({ kind: 'poem', searches: ['a'] })) as any)).kind).toBeNull();
    expect((await searchesFor('Q', null)).kind).toBeNull();
  });

  it("gives the writer that kind's guidance, and logs the kind", async () => {
    const split = (async () => ({ kind: 'example', searches: ['price elasticity example'] })) as any;
    const seen: string[] = [];
    const chat = (async (input: any) => { seen.push(input.system); return { answer: 'A 10 percent rise cut volume 20 percent [1].', citations: [] }; }) as any;
    const result = await ask(db, 1, 'Give me an example of price elasticity.', { embedder: localEmbedder, chat, split, newTopic: true });
    expect(seen[0]).toContain(`This question: ${KINDS.example}`);
    expect(seen[0]).not.toContain('say what it adds');
    expect((db.prepare('SELECT kind FROM ask_contexts WHERE ask_id = ?').get(result.id) as any).kind).toBe('example');
  });

  it('lets a how-to or case answer run longer', () => {
    const system = (kind: Kind | null) => askPrompt('Q', [], [], kind).system;
    expect(system('how-to')).toContain(`3 to ${config.ask.maxSentencesLong} plain`);
    expect(system('case')).toContain(`3 to ${config.ask.maxSentencesCase} plain`);
    for (const kind of ['explain', null] as const) expect(system(kind)).toContain(`3 to ${config.ask.maxSentences} plain`);
  });

  it('declines a near miss, but answers a business situation from the closest material', () => {
    const system = (kind: Kind | null) => askPrompt('Q', [], [], kind).system;
    expect(system('explain')).toContain('passages on a related topic');
    expect(system('case')).not.toContain('passages on a related topic');
    expect(system('case')).toContain('Use the closest that truly fits');
    expect(system('explain')).not.toContain('openCase');
  });

  it('gives no kind guidance when the question was not read', async () => {
    const seen: string[] = [];
    const chat = (async (input: any) => { seen.push(input.system); return { answer: 'Floor [1].', citations: [] }; }) as any;
    await ask(db, 1, PRICING, { embedder: localEmbedder, chat, split: null, newTopic: true });
    expect(seen[0]).not.toContain('This question:');
  });
});

describe('follow-up questions', () => {
  const ANSOFF = 'What is the Ansoff matrix?';
  const RISKIEST = 'Which of those four is the riskiest?';
  const writer = (seen: string[]) => (async (input: any) => { seen.push(input.user); return { answer: 'Diversification is riskiest [1].', citations: [] }; }) as any;

  it('reads a follow-up with the earlier questions, and searches for what it refers to', async () => {
    const splits: any[] = [];
    const split = (async (input: any) => {
      splits.push(input);
      return /Earlier/.test(input.user) ? { followUp: true, question: 'Which of the four Ansoff growth options is the riskiest?', searches: ['riskiest Ansoff matrix growth strategy'] } : { searches: [input.user] };
    }) as any;
    const seen: string[] = [];
    const first = await ask(db, 1, ANSOFF, { embedder: localEmbedder, chat: writer(seen), split, newTopic: true });
    expect(splits[0].user).toBe(ANSOFF);
    const second = await ask(db, 1, RISKIEST, { embedder: localEmbedder, chat: writer(seen), split });
    expect(splits[1].user).toContain(`Q: ${ANSOFF}`);
    // The earlier answer reaches the models without its citation markers.
    expect(splits[1].user).toContain('A: Diversification is riskiest.');
    expect(seen[1]).toContain('Earlier in this conversation:');
    expect(seen[1]).toContain(`Q: ${ANSOFF}`);
    // The writer answers the follow-up as rewritten to stand on its own.
    expect(seen[1]).toContain('Question: Which of the four Ansoff growth options is the riskiest?');
    expect(second.follows).toBe(ANSOFF);
    const log = db.prepare('SELECT searches, earlier, rewritten FROM ask_contexts WHERE ask_id = ?').get(second.id) as any;
    expect(JSON.parse(log.searches)).toEqual(['riskiest Ansoff matrix growth strategy']);
    expect(JSON.parse(log.earlier)).toContain(first.id);
    expect(log.rewritten).toBe('Which of the four Ansoff growth options is the riskiest?');
    expect(askHistory(db, 1).find(a => a.id === second.id)?.follows).toBe(ANSOFF);
  });

  it('leaves the earlier questions out of a question that is not a follow-up', async () => {
    const split = (async () => ({ followUp: false, question: 'Something else entirely', searches: ['barriers to entry'] })) as any;
    const seen: string[] = [];
    const result = await ask(db, 1, 'What are the main barriers to entry?', { embedder: localEmbedder, chat: writer(seen), split });
    expect(seen[0]).not.toContain('Earlier in this conversation');
    expect(seen[0]).toContain('Question: What are the main barriers to entry?');
    expect(result.follows).toBeNull();
  });

  it('asks a new topic without the earlier questions', async () => {
    const users: string[] = [];
    const split = (async (input: any) => { users.push(input.user); return { followUp: true, searches: [input.user] }; }) as any;
    const result = await ask(db, 1, RISKIEST, { embedder: localEmbedder, chat: writer([]), split, newTopic: true });
    expect(users).toEqual([RISKIEST]);
    expect(result.follows).toBeNull();
  });

  it('remembers only recent questions that got an answer', () => {
    const fresh = openDb(':memory:');
    fresh.prepare("INSERT INTO users (id, user_id, name, owner_type) VALUES (7, 7, 'S', 'student')").run();
    const add = fresh.prepare("INSERT INTO asks (user_id, question, answer, citations, cards, answered_by, asked_at) VALUES (7, ?, ?, '[]', '[]', ?, ?)");
    const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
    add.run('old', 'Old answer [1].', 'gemini', at(config.ask.memoryMinutes + 5));
    add.run('unanswered', '', 'none', at(3));
    for (let i = 1; i <= config.ask.memoryTurns + 1; i++) add.run(`q${i}`, `Answer ${i} [1].`, 'gemini', at(20 - i));
    const turns = recentTurns(fresh, 7);
    expect(turns.map(t => t.question)).toEqual(Array.from({ length: config.ask.memoryTurns }, (_, i) => `q${i + 2}`));
    expect(turns[0].answer).toBe('Answer 2.');
    fresh.close();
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
