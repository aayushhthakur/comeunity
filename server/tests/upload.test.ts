import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { retrieve } from '../src/lake/retrieve';
import { seedAll } from '../src/seed/seed';
import { docx, pdf } from './fixtures';

const DEMO = config.users.demoUserId;
const CASE_TEXT = `Should a company enter a new market? Start with barriers to entry, then the entry mode:
a joint venture, an acquisition or a greenfield build. Ask how the incumbent will respond to a new entrant.
Market entry decisions turn on these barriers, and on whether the new geography needs localisation.`;

let db: DB;
let server: Server;
let base: string;

const upload = (name: string | null, data: Buffer | string, headers: Record<string, string> = {}) => fetch(`${base}/api/library/upload`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/octet-stream', ...(name === null ? {} : { 'X-File-Name': encodeURIComponent(name) }), ...headers },
  body: typeof data === 'string' ? data : new Uint8Array(data),
}).then(async r => ({ status: r.status, body: await r.json() as any }));
const count = () => (db.prepare('SELECT COUNT(*) n FROM sources').get() as { n: number }).n;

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

describe('uploading into the personal lake', () => {
  it('reads a PDF, stores its text in the student\'s lake and tags it', async () => {
    const { status, body } = await upload('Market entry case.pdf', pdf(CASE_TEXT));
    expect(status).toBe(201);
    expect(body.source).toMatchObject({ title: 'Market entry case', type: 'pdf', url: null, aligned: true });
    expect(body.source.tags[0].skillId).toBe('market-entry');
    const row = db.prepare('SELECT user_id AS userId, lake, created_by AS createdBy, body FROM sources WHERE id = ?').get(body.source.id) as any;
    expect(row).toMatchObject({ userId: DEMO, lake: 'personal', createdBy: 'student' });
    expect(row.body).toContain('a joint venture, an acquisition or a greenfield build');
  });

  it('reads a Word file as a document', async () => {
    const { status, body } = await upload('Notes on entry (week 3).docx', docx(`${CASE_TEXT}\nPricing & elasticity come next.`));
    expect(status).toBe(201);
    expect(body.source).toMatchObject({ title: 'Notes on entry (week 3)', type: 'doc' });
    const row = db.prepare('SELECT body FROM sources WHERE id = ?').get(body.source.id) as { body: string };
    expect(row.body).toContain('Pricing & elasticity come next.');
  });

  it('reads text and Markdown files, with a name that is not plain ASCII', async () => {
    const { status, body } = await upload('Größe des Marktes.md', `# Sizing\n\n${CASE_TEXT} Size the market top-down, then bottom-up.`);
    expect(status).toBe(201);
    expect(body.source).toMatchObject({ title: 'Größe des Marktes', type: 'doc' });
  });

  it('shows the upload in the Library and in retrieval, for its owner only', async () => {
    const library = await fetch(`${base}/api/library`).then(r => r.json()) as any;
    expect(library.captured.map((s: any) => s.title)).toEqual(expect.arrayContaining(['Market entry case', 'Notes on entry (week 3)']));
    const titles = async (userId: number) =>
      (await retrieve(db, { userId, query: 'barriers to entry joint venture', embedder: localEmbedder, limit: 100 })).map(h => h.sourceTitle);
    expect(await titles(DEMO)).toContain('Market entry case');
    expect(await titles(1002)).not.toContain('Market entry case');
  });

  it('links the upload to the student\'s cards and never finishes one', async () => {
    const done = () => JSON.stringify(db.prepare(`SELECT id FROM sprint_cards WHERE user_id = ? AND status = 'done' ORDER BY id`).all(DEMO));
    const before = done();
    const { body } = await upload('Entry again.txt', `${CASE_TEXT} A second look at the same decision.`);
    expect(body.cards.length).toBeGreaterThan(0);
    expect(done()).toBe(before);
  });

  it('does not store the same file twice, whatever it is called', async () => {
    const before = count();
    const { status, body } = await upload('Renamed copy.pdf', pdf(CASE_TEXT));
    expect(status).toBe(200);
    expect(body.duplicate).toBe(true);
    expect(count()).toBe(before);
  });

  it('rejects what it cannot read, with a reason, and stores nothing', async () => {
    const before = count();
    const cases: [string | null, Buffer | string, number, RegExp][] = [
      ['slides.pptx', 'x', 415, /not supported/],
      ['old.doc', 'x', 415, /\.docx or PDF/],
      ['no-extension', CASE_TEXT, 415, /not supported/],
      [null, CASE_TEXT, 400, /name is missing/],
      ['scan.pdf', pdf(''), 422, /scanned PDF/],
      ['fake.pdf', CASE_TEXT, 422, /could not be read/],
      ['broken.docx', 'PK but not a real archive', 422, /could not be read/],
      ['short.txt', 'too short', 400, /too short/],
      ['long.txt', 'word '.repeat(config.capture.maxChars / 5 + 1), 413, /too long/],
    ];
    for (const [name, data, status, message] of cases) {
      const res = await upload(name, data);
      expect(res.status, String(name)).toBe(status);
      expect(res.body.error, String(name)).toMatch(message);
    }
    const tooBig = await upload('big.txt', Buffer.alloc(config.upload.maxBytes + 1, 'a'));
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error).toMatch(/too large/);
    expect(count()).toBe(before);
  });

  it('is closed to anyone who is not a signed-in student', async () => {
    const real = createApp(db).listen(0);
    try {
      const res = await fetch(`http://localhost:${(real.address() as { port: number }).port}/api/library/upload`, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'a.txt' }, body: CASE_TEXT,
      });
      expect(res.status).toBe(401);
    } finally {
      real.close();
    }
  });
});

describe('an excerpt sent from the extension', () => {
  const send = (over: object = {}) => fetch(`${base}/api/capture`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://example.com/long-read', title: 'A long read (selection)', type: 'article', text: CASE_TEXT, excerpt: true, ...over }),
  }).then(async r => ({ status: r.status, body: await r.json() as any }));

  it('stores two different selections from one page, and the same one once', async () => {
    expect((await send()).status).toBe(201);
    expect((await send({ text: `${CASE_TEXT} And a second passage on pricing.` })).status).toBe(201);
    const again = await send();
    expect(again.status).toBe(200);
    expect(again.body.duplicate).toBe(true);
  });

  it('accepts a Google Doc as a document', async () => {
    const { status, body } = await send({ url: 'https://docs.google.com/document/d/abc/edit', title: 'My case notes', type: 'doc', excerpt: false });
    expect(status).toBe(201);
    expect(body.source.type).toBe('doc');
  });
});
