import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { caseView, closestCase } from '../src/lake/cases';
import { importFolder } from '../src/lake/import';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { recutAll } from '../src/lake/recut';
import { retrieve } from '../src/lake/retrieve';
import { localEmbedder } from '../src/llm';
import { seedAll } from '../src/seed/seed';

let db: DB;
let server: Server;
let base: string;
let folder: string;
const call = (method: string, path: string, body?: unknown) => fetch(`${base}/api/admin/documents${path}`, {
  method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
}).then(async r => ({ status: r.status, body: await r.json() as any }));
const list = async () => (await call('GET', '')).body.documents as any[];
const file = (name: string, head: string, text = 'Quokka logistics: a quokka depot cuts delivery cost by pooling quokka parcels.') =>
  writeFileSync(join(folder, name), `---\n${head}\n---\n\n${text}\n`);
const found = async (title: string) => (await retrieve(db, { userId: config.users.demoUserId, query: 'quokka depot parcels', embedder: localEmbedder, backup: null }))
  .some(h => h.sourceTitle === title);
const FULL = 'author: Ayush\npermission: own';

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  server = createApp(db, { openAccess: true }).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server.close(); db.close(); });
beforeEach(() => {
  db.prepare(`DELETE FROM sources WHERE lake = 'generic' AND type != 'primer'`).run();
  folder = mkdtempSync(join(tmpdir(), 'lake-'));
  return () => rmSync(folder, { recursive: true });
});

describe('the waiting area', () => {
  it('holds an imported document: stored, cut into nothing, and out of every answer', async () => {
    file('a.md', `title: Quokka notes\n${FULL}`);
    expect(await importFolder(db, folder)).toEqual({ added: ['Quokka notes'], skipped: [], incomplete: 0 });
    const [doc] = await list();
    expect(doc).toMatchObject({ title: 'Quokka notes', state: 'waiting', author: 'Ayush', permission: 'own', missing: [] });
    expect(db.prepare('SELECT COUNT(*) FROM chunks WHERE source_id = ?').pluck().get(doc.id)).toBe(0);
    expect(await found('Quokka notes')).toBe(false);
    // Cutting the library again must not let it in.
    await recutAll(db, null);
    expect(await found('Quokka notes')).toBe(false);
  });

  it('lets Ask use it once approved, and hides it again when sent back or rejected', async () => {
    file('a.md', `title: Quokka notes\n${FULL}`);
    await importFolder(db, folder);
    const [{ id }] = await list();
    const approved = await call('POST', `/${id}/review`, { status: 'approved' });
    expect(approved.body.document).toMatchObject({ state: 'approved' });
    expect(approved.body.document.reviewedAt).toBeTruthy();
    expect(await found('Quokka notes')).toBe(true);
    const cut = db.prepare('SELECT COUNT(*) FROM chunks WHERE source_id = ?').pluck().get(id);

    expect((await call('POST', `/${id}/review`, { status: 'needs_review' })).body.document.state).toBe('waiting');
    expect(await found('Quokka notes')).toBe(false);
    expect((await call('POST', `/${id}/review`, { status: 'rejected' })).body.document.state).toBe('rejected');
    expect(await found('Quokka notes')).toBe(false);
    await call('POST', `/${id}/review`, { status: 'approved' });
    expect(await found('Quokka notes')).toBe(true);
    expect(db.prepare('SELECT COUNT(*) FROM chunks WHERE source_id = ?').pluck().get(id)).toBe(cut);
  });

  it('takes one approval at a time for a document', async () => {
    file('a.md', `title: Quokka notes\n${FULL}`, 'Quokka depot parcels cost less when pooled. '.repeat(400));
    await importFolder(db, folder);
    const [{ id }] = await list();
    const both = await Promise.all([1, 2].map(() => call('POST', `/${id}/review`, { status: 'approved' })));
    expect(both.filter(r => r.status === 200).length).toBeGreaterThan(0);
    const ords = db.prepare('SELECT ord FROM chunks WHERE source_id = ?').pluck().all(id) as number[];
    expect(new Set(ords).size).toBe(ords.length);
  });

  it('never offers or opens a held case', async () => {
    file('c.md', `title: Casebook CB-T-001 — Quokka Couriers\n${FULL}`, 'TYPE: Profitability\nINDUSTRY: Logistics\nOPENING: A quokka courier is losing money.\nGOOD ANSWER: Pool the parcels.');
    await importFolder(db, folder);
    const [{ id, kind }] = await list();
    expect(kind).toBe('case');
    // An embedder that finds everything identical, so only being held can keep the case out.
    const same = { ...localEmbedder, embed: async (texts: string[]) => texts.map(() => [1, 0]) };
    expect(caseView(db, id)).toBeNull();
    expect(await closestCase(db, ['Quokka Couriers. Profitability, Logistics'], same)).toBeNull();
    await call('POST', `/${id}/review`, { status: 'approved' });
    expect(caseView(db, id)).not.toBeNull();
    expect(await closestCase(db, ['Quokka Couriers. Profitability, Logistics'], same)).toBe(id);
  });

  it('leaves documents stored before there was a waiting area in use', async () => {
    await ingestSource(db, {
      userId: config.users.lakeUserId, lake: 'generic', type: 'doc', title: 'Old notes', text: 'Quokka depot parcels, the old notes.',
      reviewStatus: 'needs_review', createdBy: 'ai', capturedAt: '2026-12-22T00:00:00Z',
    }, { embedder: localEmbedder, skills: loadSkills(db) });
    expect((await list())[0].state).toBe('unreviewed');
    expect(await found('Old notes')).toBe(true);
  });
});

describe('the source record', () => {
  it('must say who wrote it and why it may be used before approval', async () => {
    file('a.md', 'title: Quokka notes');
    expect((await importFolder(db, folder)).incomplete).toBe(1);
    const [{ id }] = await list();
    const refused = await call('POST', `/${id}/review`, { status: 'approved' });
    expect(refused).toMatchObject({ status: 409, body: { error: 'Record who wrote it and why we may use it first.' } });
    await call('POST', '/record', { ids: [id], record: { author: 'World Bank', permission: 'open' } });
    expect((await list())[0].missing).toEqual(['which licence']);
    await call('POST', '/record', { ids: [id], record: { permissionNote: 'CC BY 4.0' } });
    expect((await call('POST', `/${id}/review`, { status: 'approved' })).status).toBe(200);
  });

  it('saves only the fields given, on many documents at once', async () => {
    file('a.md', 'title: One\nauthor: Someone\nreview_by: 2027-03-01');
    file('b.md', 'title: Two');
    await importFolder(db, folder);
    const ids = (await list()).map(d => d.id);
    await call('POST', '/record', { ids, record: { permission: 'granted', permissionNote: 'Emailed yes' } });
    const docs = await list();
    expect(docs.map(d => d.permission)).toEqual(['granted', 'granted']);
    expect(docs.find(d => d.title === 'One')).toMatchObject({ author: 'Someone', reviewBy: '2027-03-01' });
  });

  it('refuses a bad link, date, permission or document', async () => {
    file('a.md', 'title: One');
    await importFolder(db, folder);
    const [{ id }] = await list();
    for (const record of [{ url: 'javascript:alert(1)' }, { reviewBy: '2027-02-30' }, { permission: 'maybe' }, { author: 5 }])
      expect((await call('POST', '/record', { ids: [id], record })).status).toBe(400);
    const primer = db.prepare(`SELECT id FROM sources WHERE type = 'primer' LIMIT 1`).pluck().get();
    expect((await call('POST', '/record', { ids: [id, primer], record: { author: 'X' } })).status).toBe(404);
    expect((await list())[0].author).toBeNull();
    expect((await call('GET', `/${primer}`)).status).toBe(404);
  });
});

describe('import', () => {
  it('adds nothing when one file is wrong, and skips titles already there', async () => {
    file('a.md', 'title: One');
    file('b.md', 'title: Two\nreview_by: soon');
    await expect(importFolder(db, folder)).rejects.toThrow('b.md');
    expect(await list()).toEqual([]);
    file('b.md', 'title: Two');
    await importFolder(db, folder);
    expect(await importFolder(db, folder)).toEqual({ added: [], skipped: ['One', 'Two'], incomplete: 0 });
  });
});
