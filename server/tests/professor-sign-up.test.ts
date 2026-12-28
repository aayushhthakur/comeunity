import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { createAccount } from '../src/auth';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import type { Mail } from '../src/mail';
import { resetToDemo, seedAll } from '../src/seed/seed';

let db: DB;
let server: Server;
let base: string;
let outbox: Mail[] = [];
let mailWorks = true;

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
const details = (email: string, more = {}) => ({ name: 'Leela Nair', email, password: PASSWORD, expertise: ['Pricing', 'Supply chain'], ...more });
const start = (call: ReturnType<typeof client>, email: string, more = {}) => call('POST', '/api/auth/professor/sign-up', details(email, more));
const verify = (call: ReturnType<typeof client>, signupId: string, code: string) => call('POST', '/api/auth/professor/verify', { signupId, code });
const lastCode = () => outbox.at(-1)!.text.match(/\b\d{6}\b/)![0];
const wrong = (code: string) => (code === '000000' ? '000001' : '000000');
const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
const account = (email: string) => db.prepare('SELECT role, email_verified_at AS verified FROM accounts WHERE email = ?').get(email) as { role: string; verified: string | null } | undefined;

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
  createAccount(db, { name: 'Mira', email: 'mira@example.test', password: PASSWORD, role: 'student' });
  createAccount(db, { name: 'Admin', email: 'admin@example.test', password: PASSWORD, role: 'admin' });
  server = createApp(db, {
    sendMail: async mail => {
      if (!mailWorks) throw new Error('mail server down');
      outbox.push(mail);
      return 'email';
    },
  }).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}`;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  outbox = [];
  mailWorks = true;
  db.prepare('DELETE FROM verification_sends').run();
});
afterEach(() => { vi.useRealTimers(); });
afterAll(() => {
  server.close();
  db.close();
});

describe('a professor signing up', () => {
  it('gets an account only once the emailed code is entered', async () => {
    const call = client();
    const { status, body } = await start(call, 'Leela@Example.test');
    expect(status).toBe(202);
    expect(body).toMatchObject({ email: 'leela@example.test', delivery: 'email' });
    expect(outbox.map(m => m.to)).toEqual(['leela@example.test']);
    expect(JSON.stringify(body)).not.toContain(lastCode());
    expect(account('leela@example.test')).toBeUndefined();
    expect((await call('GET', '/api/auth/me')).status).toBe(401);
    expect((await call('POST', '/api/auth/sign-in', { email: 'leela@example.test', password: PASSWORD })).status).toBe(401);

    expect((await verify(call, body.signupId, wrong(lastCode()))).status).toBe(400);
    const done = await verify(call, body.signupId, lastCode());
    expect(done.status).toBe(201);
    expect(done.body.user).toMatchObject({ name: 'Leela Nair', role: 'professor' });
    expect(account('leela@example.test')?.verified).toBeTruthy();
    expect((await call('GET', '/api/professor/material')).body.expertise).toEqual(['Pricing', 'Supply chain']);
    expect((await client()('POST', '/api/auth/sign-in', { email: 'leela@example.test', password: PASSWORD })).status).toBe(200);
    expect((await verify(client(), body.signupId, lastCode())).status).toBe(404);
  });

  it('is shown to students with their expertise, and to the admin as confirmed', async () => {
    const [student, admin] = [client(), client()];
    await student('POST', '/api/auth/sign-in', { email: 'mira@example.test', password: PASSWORD });
    await admin('POST', '/api/auth/sign-in', { email: 'admin@example.test', password: PASSWORD });
    const listed = (await student('GET', '/api/professors')).body.professors;
    expect(listed.find((p: any) => p.name === 'Leela Nair').expertise).toEqual(['Pricing', 'Supply chain']);
    expect(JSON.stringify(listed)).not.toContain('example.test');

    await admin('POST', '/api/admin/professors', { name: 'By hand', email: 'hand@example.test', password: PASSWORD });
    const { professors } = (await admin('GET', '/api/admin/professors')).body;
    expect(professors.find((p: any) => p.email === 'leela@example.test')).toMatchObject({ emailVerifiedAt: expect.any(String), expertise: ['Pricing', 'Supply chain'] });
    expect(professors.find((p: any) => p.email === 'hand@example.test')).toMatchObject({ emailVerifiedAt: null, expertise: [] });
  });

  it('needs valid details and an unused address', async () => {
    const call = client();
    for (const more of [{ name: '' }, { password: 'short' }, { expertise: [] }, { expertise: ['  '] }, { expertise: undefined },
      { expertise: ['x'.repeat(config.professor.expertise.maxChars + 1)] }, { expertise: Array.from({ length: config.professor.expertise.maxAreas + 1 }, (_, i) => `Area ${i}`) }]) {
      expect((await start(call, 'bad@example.test', more)).status, JSON.stringify(more)).toBe(400);
    }
    expect((await start(call, 'mira@example.test')).status).toBe(409);
    expect(outbox).toEqual([]);
  });
});

describe('the code', () => {
  it('stops working after too many wrong tries, until a new one is sent', async () => {
    const call = client();
    const { signupId } = (await start(call, 'tries@example.test')).body;
    const first = lastCode();
    for (let i = 0; i < config.auth.professorCode.attempts; i++) expect((await verify(call, signupId, wrong(first))).status).toBe(400);
    expect((await verify(call, signupId, first)).status).toBe(429);

    expect((await call('POST', '/api/auth/professor/resend', { signupId })).status).toBe(429);
    later(config.auth.professorCode.resendSeconds + 1);
    expect((await call('POST', '/api/auth/professor/resend', { signupId })).status).toBe(202);
    expect((await verify(call, signupId, lastCode())).status).toBe(201);
  });

  it('expires', async () => {
    const call = client();
    const { signupId } = (await start(call, 'slow@example.test')).body;
    later(config.auth.professorCode.minutes * 60 + 1);
    expect((await verify(call, signupId, lastCode())).status).toBe(410);
    expect(account('slow@example.test')).toBeUndefined();
  });

  it('confirms only the sign-up it was sent for', async () => {
    const [owner, stranger] = [client(), client()];
    const theirs = (await start(stranger, 'shared@example.test', { password: 'a stranger chose this' })).body.signupId;
    later(config.auth.professorCode.resendSeconds + 1);
    const mine = (await start(owner, 'shared@example.test')).body.signupId;
    const code = lastCode();
    expect((await verify(stranger, theirs, code)).status).toBe(400);
    expect((await verify(owner, mine, code)).status).toBe(201);
    expect((await client()('POST', '/api/auth/sign-in', { email: 'shared@example.test', password: 'a stranger chose this' })).status).toBe(401);
    expect((await verify(stranger, theirs, code)).status).toBe(404);
  });

  it('is sent to one address a limited number of times an hour', async () => {
    const call = client();
    const { signupId } = (await start(call, 'often@example.test')).body;
    const { perAddressPerHour, resendSeconds } = config.auth.professorCode;
    for (let i = 1; i < perAddressPerHour; i++) {
      later(resendSeconds + 1);
      expect((await call('POST', '/api/auth/professor/resend', { signupId })).status).toBe(202);
    }
    later(resendSeconds + 1);
    expect((await call('POST', '/api/auth/professor/resend', { signupId })).status).toBe(429);
    expect(outbox).toHaveLength(perAddressPerHour);
  });

  it('says so when the email could not be sent, and can be tried again at once', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    mailWorks = false;
    expect((await start(client(), 'down@example.test')).status).toBe(502);
    mailWorks = true;
    expect((await start(client(), 'down@example.test')).status).toBe(202);
    quiet.mockRestore();
  });
});

describe('expertise', () => {
  it('can be changed by the professor, and survives a demo reset', async () => {
    const call = client();
    await call('POST', '/api/auth/sign-in', { email: 'leela@example.test', password: PASSWORD });
    expect((await call('PUT', '/api/professor/expertise', { expertise: [] })).status).toBe(400);
    expect((await call('PUT', '/api/professor/expertise', { expertise: ['Operations', ' operations ', 'Game  theory'] })).body.expertise).toEqual(['Operations', 'Game theory']);
    await resetToDemo(db, { embedder: localEmbedder, cachePath: null });
    expect((await call('GET', '/api/professor/material')).body.expertise).toEqual(['Operations', 'Game theory']);
    expect(account('leela@example.test')?.verified).toBeTruthy();
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
});
