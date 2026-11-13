import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { retrieve } from '../src/lake/retrieve';
import { seedAll } from '../src/seed/seed';
import { randomBytes } from 'node:crypto';
import { extractFile } from '../src/lake/extract';
import { docx, pdf, pptx } from './fixtures';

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
      ['sheet.xlsx', 'x', 415, /not supported/],
      ['old.doc', 'x', 415, /\.docx or PDF/],
      ['no-extension', CASE_TEXT, 415, /not supported/],
      [null, CASE_TEXT, 400, /name is missing/],
      ['scan.pdf', pdf(''), 422, /pages are pictures/],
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

const DECK = [
  { text: 'Lecture 7: Price wars\nA price war starts when a rival cuts price to win share', notes: 'Ask which segment the incumbent can least afford to lose.' },
  { text: 'Responding to a cut\nMatch selectively & protect the core segment <first>' },
];

describe('reading slides and pages that are pictures', () => {
  it('reads a PowerPoint file in the order the slides are shown, with speaker notes', async () => {
    const file = await extractFile('Lecture 7.pptx', pptx(DECK), null);
    expect(file).toMatchObject({ title: 'Lecture 7', type: 'slides', imagesRead: 0, imagesSkipped: 0 });
    expect(file.text).toBe([
      'Lecture 7: Price wars\nA price war starts when a rival cuts price to win share\nSpeaker notes: Ask which segment the incumbent can least afford to lose.',
      'Responding to a cut\nMatch selectively & protect the core segment <first>',
    ].join('\n\n'));
  });

  it('sends a slide\'s picture to the image reader, once, and leaves logos out', async () => {
    const chart = randomBytes(config.upload.pictureMinBytes);
    const seen: string[] = [];
    const read = async (image: Buffer, mime: string) => { seen.push(`${mime} ${image.equals(chart)}`); return 'Average revenue per user fell from Rs 180 to Rs 110'; };
    const deck = pptx([{ ...DECK[0], picture: chart }, { ...DECK[1], picture: randomBytes(200) }]);
    const file = await extractFile('Lecture 7.pptx', deck, read);
    expect(seen).toEqual(['image/png true']);
    expect(file).toMatchObject({ imagesRead: 1, imagesSkipped: 0 });
    expect(file.text).toContain('least afford to lose.\nPicture on the slide: Average revenue per user fell from Rs 180 to Rs 110\n\nResponding');

    const unread = await extractFile('Lecture 7.pptx', deck, null);
    expect(unread).toMatchObject({ imagesRead: 0, imagesSkipped: 1 });
    expect(unread.text).not.toContain('Picture on the slide');
  });

  it('renders a PDF page that has no text and reads it as an image', async () => {
    const seen: string[] = [];
    const read = async (image: Buffer, mime: string) => { seen.push(`${mime} ${image.subarray(1, 4).toString('latin1')}`); return CASE_TEXT; };
    const file = await extractFile('scan.pdf', pdf(''), read);
    expect(seen).toEqual(['image/png PNG']);
    expect(file).toMatchObject({ type: 'pdf', imagesRead: 1, imagesSkipped: 0 });
    expect(file.text).toContain('barriers to entry');
    // A page with its own text is never sent to the reader.
    expect((await extractFile('typed.pdf', pdf(CASE_TEXT), async () => { throw new Error('not called'); })).imagesRead).toBe(0);
  });

  it('says why when the pages are pictures and the reader finds nothing', async () => {
    await expect(extractFile('scan.pdf', pdf(''), async () => { throw new Error('model down'); })).rejects.toThrow(/could not read them/);
    await expect(extractFile('old.ppt', Buffer.from('x'), null)).rejects.toThrow(/Save an old \.ppt file as \.pptx/);
  });
});

describe('a professor attaching files', () => {
  const attach = (name: string, data: Buffer) => fetch(`${base}/api/professor/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(name) },
    body: new Uint8Array(data),
  }).then(async r => ({ status: r.status, body: await r.json() as any }));

  it('stores slides in the professor lake, not in a student\'s', async () => {
    const before = count();
    const added = await attach('Lecture 7.pptx', pptx(DECK));
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ duplicate: false, imagesRead: 0 });
    expect(db.prepare('SELECT user_id AS userId, lake, type, title, created_by AS createdBy, review_status AS reviewStatus FROM sources WHERE id = ?').get(added.body.id))
      .toEqual({ userId: config.users.demoProfessorId, lake: 'professor', type: 'slides', title: 'Lecture 7', createdBy: 'professor', reviewStatus: 'approved' });
    expect(added.body.material.find((m: any) => m.id === added.body.id).passages).toBeGreaterThan(0);
    expect(count()).toBe(before + 1);

    const again = await attach('Lecture 7 copy.pptx', pptx(DECK));
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: added.body.id, duplicate: true });
    expect(count()).toBe(before + 1);
  });

  it('turns away files it cannot read', async () => {
    expect((await attach('deck.ppt', Buffer.from('x'))).status).toBe(415);
    expect((await attach('deck.pptx', Buffer.from('PK not a zip'))).status).toBe(422);
    expect((await attach('scan.pdf', pdf(''))).status).toBe(422);
  });
});
