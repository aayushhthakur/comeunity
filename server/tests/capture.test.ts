import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { retrieve } from '../src/lake/retrieve';
import { seedAll } from '../src/seed/seed';

const DEMO = config.users.demoUserId;
const EXTENSION = join(import.meta.dirname, '../../extension');

const MARKET_ENTRY_TEXT = `Should a company enter a new market? Start with barriers to entry, then the entry mode:
a joint venture, an acquisition or a greenfield build. Ask how the incumbent will respond to a new entrant, and
whether the new geography needs localisation. Market entry decisions turn on these barriers. Pricing matters too:
a price war with a rival can erase the case for entry, so test elasticity and willingness to pay early.`;
const UNALIGNED_TEXT = 'Sourdough starters need feeding twice a day. Keep the jar somewhere warm, discard half, and add equal parts flour and water until the dough doubles.';

let db: DB;
let server: Server;
let base: string;

const request = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => fetch(base + path, {
  method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
}).then(async r => ({ status: r.status, headers: r.headers, body: await r.json() as any }));
const capture = (over: object = {}) => request('POST', '/api/capture', {
  url: 'https://www.youtube.com/watch?v=test1', title: 'Market entry in 10 minutes', type: 'youtube', text: MARKET_ENTRY_TEXT, ...over,
});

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

describe('capture', () => {
  it('stores a capture in the student\'s personal lake, tagged and aligned', async () => {
    const { status, body } = await capture();
    expect(status).toBe(201);
    expect(body.duplicate).toBe(false);
    expect(body.source.aligned).toBe(true);
    expect(body.source.tags[0].skillId).toBe('market-entry');
    expect(body.source.tags[0].relevance).toBeGreaterThanOrEqual(config.lake.alignmentThreshold);

    const row = db.prepare('SELECT user_id AS userId, lake, created_by AS createdBy, type FROM sources WHERE id = ?').get(body.source.id);
    expect(row).toEqual({ userId: DEMO, lake: 'personal', createdBy: 'student', type: 'youtube' });
    const chunks = db.prepare('SELECT user_id AS userId, lake FROM chunks WHERE source_id = ?').all(body.source.id) as any[];
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.every(c => c.userId === DEMO && c.lake === 'personal')).toBe(true);
  });

  it('makes the capture findable through the one retrieval lookup, for its owner only', async () => {
    const asOwner = await retrieve(db, { userId: DEMO, query: 'barriers to entry joint venture', embedder: localEmbedder, limit: 100 });
    expect(asOwner.some(h => h.sourceTitle === 'Market entry in 10 minutes')).toBe(true);
    const asOther = await retrieve(db, { userId: 1002, query: 'barriers to entry joint venture', embedder: localEmbedder, limit: 100 });
    expect(asOther.some(h => h.sourceTitle === 'Market entry in 10 minutes')).toBe(false);
  });

  it('updates the personal edges from co-occurring skills', async () => {
    const edges = db.prepare(`SELECT from_skill AS "from", to_skill AS "to" FROM skill_edges WHERE user_id = ? AND origin = 'personal'`).all(DEMO) as any[];
    expect(edges.some(e => [e.from, e.to].includes('market-entry') && [e.from, e.to].includes('pricing'))).toBe(true);
  });

  it('never finishes a card or changes attempts', async () => {
    const snapshot = () => JSON.stringify({
      done: db.prepare(`SELECT id FROM sprint_cards WHERE user_id = ? AND status = 'done' ORDER BY id`).all(DEMO),
      attempts: db.prepare('SELECT COUNT(*) n FROM attempts').get(),
    });
    const before = snapshot();
    await capture({ url: 'https://example.com/entry-2', title: 'More on market entry' });
    expect(snapshot()).toBe(before);
  });

  it('marks content that fits no skill as not aligned, and still stores it', async () => {
    const { status, body } = await capture({ url: 'https://example.com/bread', title: 'Sourdough', type: 'article', text: UNALIGNED_TEXT });
    expect(status).toBe(201);
    expect(body.source.aligned).toBe(false);
  });

  it('streams its progress, then the result, to a client that asks for a stream', async () => {
    const res = await fetch(`${base}/api/capture`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=long', title: 'A long lecture', type: 'youtube', text: `${MARKET_ENTRY_TEXT}\n\n`.repeat(8) }),
    });
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const lines = (await res.text()).trim().split('\n').map(line => JSON.parse(line));
    const steps = lines.filter(l => l.progress).map(l => l.progress);
    expect(steps.map(p => p.stage)).toEqual(expect.arrayContaining(['tagging', 'embedding', 'saving']));
    const tagging = steps.filter(p => p.stage === 'tagging');
    expect(tagging[0].done).toBe(0);
    expect(tagging.at(-1).done).toBe(tagging.at(-1).total);
    expect(tagging.at(-1).total).toBeGreaterThan(1);
    const last = lines.at(-1);
    expect(last.status).toBe(201);
    expect(last.result.source.title).toBe('A long lecture');
    expect(last.result.source.aligned).toBe(true);
  });

  it('removes a capture and its passages from the library, keeping card progress', async () => {
    const saved = await capture({ url: 'https://www.youtube.com/watch?v=remove-me', title: 'To be removed' });
    const id = saved.body.source.id;
    const cards = db.prepare('SELECT id, status FROM sprint_cards WHERE user_id = ? ORDER BY id').all(DEMO);
    const removed = await request('DELETE', `/api/library/${id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.captured.map((c: any) => c.id)).not.toContain(id);
    expect((db.prepare('SELECT COUNT(*) AS n FROM chunks WHERE source_id = ?').get(id) as { n: number }).n).toBe(0);
    expect(db.prepare('SELECT id, status FROM sprint_cards WHERE user_id = ? ORDER BY id').all(DEMO)).toEqual(cards);
    expect((await request('DELETE', `/api/library/${id}`)).status).toBe(404);
    // The seeded generic primers are not the student's to remove.
    const primer = db.prepare(`SELECT id FROM sources WHERE type = 'primer' LIMIT 1`).get() as { id: number };
    expect((await request('DELETE', `/api/library/${primer.id}`)).status).toBe(404);
  });

  it('does not store the same URL twice', async () => {
    const count = () => (db.prepare('SELECT COUNT(*) n FROM sources').get() as any).n;
    const before = count();
    const { status, body } = await capture();
    expect(status).toBe(200);
    expect(body.duplicate).toBe(true);
    expect(body.source.tags.length).toBeGreaterThan(0);
    expect(count()).toBe(before);
  });

  it('accepts pasted text with no URL', async () => {
    const { status } = await capture({ url: undefined, title: 'Pasted transcript' });
    expect(status).toBe(201);
  });

  it('rejects bad input without storing anything', async () => {
    const count = () => (db.prepare('SELECT COUNT(*) n FROM sources').get() as any).n;
    const before = count();
    expect((await capture({ url: 'https://x.test/1', type: 'primer' })).status).toBe(400);
    expect((await capture({ url: 'https://x.test/2', title: '  ' })).status).toBe(400);
    expect((await capture({ url: 'https://x.test/3', text: 'too short' })).status).toBe(400);
    expect((await capture({ url: 'https://x.test/4', text: 'x'.repeat(config.capture.maxChars + 1) })).status).toBe(413);
    expect((await capture({ url: 12 })).status).toBe(400);
    expect(count()).toBe(before);
  });

  it('allows the extension to call it cross-origin, but not an ordinary website', async () => {
    const preflight = (origin: string) => fetch(`${base}/api/capture`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    }).then(r => r.headers.get('access-control-allow-origin'));
    expect(await preflight('chrome-extension://abcdefgh')).toBe('chrome-extension://abcdefgh');
    expect(await preflight('https://evil.example')).toBeNull();
  });
});

describe('library', () => {
  it('lists the student\'s captures with tags and badges, newest first, and nothing from the generic lake', async () => {
    const { body } = await request('GET', '/api/library');
    expect(body.captured.some((s: any) => s.title === 'Growth for mature consumer brands (synthetic)')).toBe(true);
    expect(body.captured.every((s: any) => typeof s.aligned === 'boolean' && Array.isArray(s.tags) && s.passages > 0)).toBe(true);
    const dates = body.captured.map((s: any) => s.capturedAt);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(body.core).toBeUndefined();
    const primer = db.prepare(`SELECT title FROM sources WHERE lake = 'generic' LIMIT 1`).get() as { title: string };
    expect(JSON.stringify(body)).not.toContain(primer.title);
    expect(body.alignmentThreshold).toBe(config.lake.alignmentThreshold);
  });

});

describe('onboarding', () => {
  const coverage = async () => (await request('GET', '/api/student/coverage')).body;
  const skillsOf = async () => new Set<string>((await coverage()).skills.map((s: any) => s.skillId));

  it('saving changes what the lakes hold for the student, reported as counts only', async () => {
    await request('PUT', '/api/student', { interests: ['operations'], goal: null });
    const operations = await coverage();
    expect(Object.keys(operations).sort()).toEqual(['passages', 'skills', 'yours']);
    expect(JSON.stringify(operations)).not.toMatch(/title|text/i);
    await request('PUT', '/api/student', { interests: ['fit'], goal: null });
    const fit = await coverage();
    expect(operations.passages).toBeGreaterThan(0);
    expect(fit.passages).toBeGreaterThan(0);
    expect(fit.skills[0].skillId).toBe('fit');
    expect(operations.skills[0].skillId).toBe('operations');

    const saved = await request('PUT', '/api/student', { interests: ['fit'], goal: { type: 'exam', title: ' Finals ', skillIds: ['mna'] } });
    expect(saved.body.goal).toEqual({ type: 'exam', title: 'Finals', skillIds: ['mna'] });
    expect((await coverage()).passages).toBeGreaterThan(fit.passages);
    expect((await skillsOf()).has('mna')).toBe(true);
  });

  it('clears a goal and its skills', async () => {
    await request('PUT', '/api/student', { interests: ['fit'], goal: { type: 'role', title: 'Consultant', skillIds: ['mna'] } });
    const { body } = await request('PUT', '/api/student', { interests: ['fit'], goal: null });
    expect(body.goal).toBeNull();
    expect((db.prepare('SELECT COUNT(*) n FROM student_goal_skills WHERE user_id = ?').get(DEMO) as any).n).toBe(0);
  });

  it('requires interests from the skills map and a complete goal, and keeps the old profile on failure', async () => {
    await request('PUT', '/api/student', { interests: ['fit'], goal: null });
    const bad = [
      { interests: [] },
      {},
      { interests: ['not-a-skill'] },
      { interests: ['fit'], goal: { type: 'hobby', title: 'x', skillIds: ['fit'] } },
      { interests: ['fit'], goal: { type: 'role', title: '  ', skillIds: ['fit'] } },
      { interests: ['fit'], goal: { type: 'role', title: 'x', skillIds: [] } },
      { interests: ['fit'], goal: { type: 'role', title: 'x', skillIds: ['not-a-skill'] } },
    ];
    for (const body of bad) expect((await request('PUT', '/api/student', body)).status, JSON.stringify(body)).toBe(400);
    expect((await request('GET', '/api/student')).body.interests).toEqual(['fit']);
  });
});

describe('extension', () => {
  const manifest = JSON.parse(readFileSync(join(EXTENSION, 'manifest.json'), 'utf8'));

  it('has no way to capture on its own', () => {
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.background).toBeUndefined();
    expect(manifest.permissions.sort()).toEqual(['activeTab', 'scripting']);
    expect(manifest.host_permissions).toEqual(['http://localhost:4100/*']);
  });

  it('has its page-reading libraries after install', () => {
    for (const file of ['Readability.js', 'pdf.min.mjs', 'pdf.worker.min.mjs']) {
      expect(existsSync(join(EXTENSION, 'vendor', file)), file).toBe(true);
    }
  });
});
