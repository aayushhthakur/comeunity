import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { createAccount, ensureAdmin, hashPassword, verifyPassword } from '../src/auth';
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
    return { status: res.status, body: await res.json() as any, setCookie: set ?? '' };
  };
}

const PASSWORD = 'correct horse battery';
const signUp = async (email: string, name = 'Asha Rao') => {
  const call = client();
  const res = await call('POST', '/api/auth/sign-up', { name, email, password: PASSWORD });
  return { call, res };
};

beforeAll(async () => {
  db = openDb(':memory:');
  await seedAll(db, { embedder: localEmbedder, cachePath: null });
  createAccount(db, { name: 'Admin', email: 'admin@example.test', password: PASSWORD, role: 'admin' });
  server = createApp(db).listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}`;
});

afterAll(() => {
  server.close();
  db.close();
});

describe('passwords', () => {
  it('stores a salted hash and verifies only the right password', () => {
    const hash = hashPassword(PASSWORD);
    expect(hash).not.toContain(PASSWORD);
    expect(hashPassword(PASSWORD)).not.toBe(hash);
    expect(verifyPassword(PASSWORD, hash)).toBe(true);
    expect(verifyPassword('wrong', hash)).toBe(false);
    expect(verifyPassword(PASSWORD, null)).toBe(false);
  });
});

describe('sign-in', () => {
  it('turns away a request with no session', async () => {
    const call = client();
    for (const path of ['/api/auth/me', '/api/student', '/api/feed', '/api/sprint', '/api/lake/generic', '/api/admin/questions']) {
      expect((await call('GET', path)).status, path).toBe(401);
    }
  });

  it('rejects a weak password, a bad email and a repeated email', async () => {
    const call = client();
    expect((await call('POST', '/api/auth/sign-up', { name: 'A', email: 'a@example.test', password: 'short' })).status).toBe(400);
    expect((await call('POST', '/api/auth/sign-up', { name: 'A', email: 'nope', password: PASSWORD })).status).toBe(400);
    await signUp('twice@example.test');
    expect((await signUp('Twice@Example.test')).res.status).toBe(409);
  });

  it('signs a new student up with an HttpOnly cookie and their own empty data', async () => {
    const { call, res } = await signUp('new@example.test');
    expect(res.status).toBe(201);
    expect(res.setCookie).toMatch(/HttpOnly/i);
    expect(res.body.user).toMatchObject({ name: 'Asha Rao', role: 'student', onboarded: false });
    expect(res.body.user.id).not.toBe(config.users.demoUserId);
    expect((await call('GET', '/api/sprint')).body.cards).toEqual([]);
    expect((await call('GET', '/api/library')).body.captured).toEqual([]);
    expect((await call('GET', '/api/student')).body.interests).toEqual([]);
  });

  it('signs in with the right password only, and signs out', async () => {
    await signUp('back@example.test');
    const call = client();
    expect((await call('POST', '/api/auth/sign-in', { email: 'back@example.test', password: 'not the password' })).status).toBe(401);
    expect((await call('POST', '/api/auth/sign-in', { email: 'BACK@example.test', password: PASSWORD })).status).toBe(200);
    expect((await call('GET', '/api/auth/me')).status).toBe(200);
    await call('POST', '/api/auth/sign-out');
    expect((await call('GET', '/api/auth/me')).status).toBe(401);
  });

  it('keeps a session past the browser closing only when asked to', async () => {
    await signUp('stay@example.test');
    const lifetimeHours = (id: number) => {
      const row = db.prepare('SELECT created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(id) as { created_at: string; expires_at: string };
      return (Date.parse(row.expires_at) - Date.parse(row.created_at)) / 3_600_000;
    };
    const brief = await client()('POST', '/api/auth/sign-in', { email: 'stay@example.test', password: PASSWORD });
    expect(brief.setCookie).not.toMatch(/Max-Age|Expires/i);
    expect(lifetimeHours(brief.body.user.id)).toBe(config.auth.briefSessionHours);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(brief.body.user.id);
    const kept = await client()('POST', '/api/auth/sign-in', { email: 'stay@example.test', password: PASSWORD, remember: true });
    expect(kept.setCookie).toMatch(new RegExp(`Max-Age=${config.auth.sessionDays * 86_400}`));
    expect(lifetimeHours(kept.body.user.id)).toBe(config.auth.sessionDays * 24);
  });

  it('opens the seeded demo student without a password', async () => {
    const call = client();
    const { body } = await call('POST', '/api/auth/demo');
    expect(body.user).toMatchObject({ id: config.users.demoUserId, role: 'student', onboarded: true });
    expect((await call('GET', '/api/sprint')).body.cards.length).toBeGreaterThan(0);
  });
});

describe('onboarding', () => {
  it('is done once the student first saves interests, and the choices persist across sign-ins', async () => {
    const { call } = await signUp('prefs@example.test');
    expect((await call('PUT', '/api/student', { interests: [] })).status).toBe(400);
    expect((await call('GET', '/api/auth/me')).body.user.onboarded).toBe(false);

    const goal = { type: 'role', title: 'Consulting role', skillIds: ['pricing'] };
    expect((await call('PUT', '/api/student', { interests: ['pricing', 'mna'], goal })).status).toBe(200);
    expect((await call('GET', '/api/auth/me')).body.user.onboarded).toBe(true);

    const again = client();
    const signedIn = await again('POST', '/api/auth/sign-in', { email: 'prefs@example.test', password: PASSWORD });
    expect(signedIn.body.user.onboarded).toBe(true);
    expect((await again('GET', '/api/student')).body).toMatchObject({ interests: ['mna', 'pricing'], goal });
  });

  it('keeps one student\'s choices apart from another\'s', async () => {
    const a = await signUp('a@example.test');
    const b = await signUp('b@example.test');
    await a.call('PUT', '/api/student', { interests: ['pricing'] });
    expect((await b.call('GET', '/api/student')).body.interests).toEqual([]);
    const demo = client();
    await demo('POST', '/api/auth/demo');
    expect((await demo('GET', '/api/student')).body.interests).not.toEqual(['pricing']);
  });
});

describe('admin', () => {
  it('is closed to students and open to the admin', async () => {
    const { call } = await signUp('student@example.test');
    for (const [method, path] of [['GET', '/api/admin/questions'], ['GET', '/api/admin/primers'], ['POST', '/api/admin/questions/bulk-approve'], ['POST', '/api/admin/demo-reset']]) {
      expect((await call(method, path)).status, path).toBe(403);
    }
    const admin = client();
    expect((await admin('POST', '/api/auth/sign-in', { email: 'admin@example.test', password: PASSWORD })).body.user.role).toBe('admin');
    expect((await admin('GET', '/api/admin/questions')).status).toBe(200);
  });

  it('onboards a professor, who can then sign in and add course material', async () => {
    const admin = client();
    await admin('POST', '/api/auth/sign-in', { email: 'admin@example.test', password: PASSWORD });
    const added = await admin('POST', '/api/admin/professors', { name: 'Meera Iyer', email: 'Meera@Example.test', password: PASSWORD });
    expect(added.status).toBe(201);
    expect(added.body.professor).toMatchObject({ name: 'Meera Iyer', email: 'meera@example.test' });
    expect(JSON.stringify(added.body)).not.toContain(PASSWORD);

    expect((await admin('POST', '/api/admin/professors', { name: 'Again', email: 'meera@example.test', password: PASSWORD })).status).toBe(409);
    expect((await admin('POST', '/api/admin/professors', { name: 'Short', email: 'short@example.test', password: 'abc' })).status).toBe(400);
    expect((await admin('GET', '/api/admin/professors')).body.professors).toContainEqual(expect.objectContaining({ email: 'meera@example.test', sources: 0 }));

    const professor = client();
    expect((await professor('POST', '/api/auth/sign-in', { email: 'meera@example.test', password: PASSWORD })).body.user.role).toBe('professor');
    expect((await professor('GET', '/api/professor/material')).status).toBe(200);
    expect((await professor('POST', '/api/admin/professors', { name: 'X', email: 'x@example.test', password: PASSWORD })).status).toBe(403);
  });

  it('lists every student account for the admin only, without what they asked', async () => {
    const student = client();
    await student('POST', '/api/auth/sign-up', { name: 'Listed Student', email: 'listed@example.test', password: PASSWORD });
    expect((await student('GET', '/api/admin/students')).status).toBe(403);
    expect((await student('GET', '/api/admin/documents')).status).toBe(403);
    const admin = client();
    await admin('POST', '/api/auth/sign-in', { email: 'admin@example.test', password: PASSWORD });
    const { students } = (await admin('GET', '/api/admin/students')).body;
    const listed = students.find((s: any) => s.email === 'listed@example.test');
    expect(listed).toMatchObject({ name: 'Listed Student', saved: 0, asked: 0 });
    expect(listed.signedInSince).toBeTruthy();
    expect(Object.keys(listed).sort()).toEqual(['asked', 'email', 'id', 'joinedAt', 'name', 'saved', 'signedInSince']);
    expect(students.some((s: any) => s.email === 'admin@example.test')).toBe(false);
  });

  it('keeps the admin out of student screens', async () => {
    const admin = client();
    await admin('POST', '/api/auth/sign-in', { email: 'admin@example.test', password: PASSWORD });
    expect((await admin('GET', '/api/sprint')).status).toBe(403);
    expect((await admin('GET', '/api/lake/generic')).status).toBe(200);
  });

  it('cannot be created through sign-up', async () => {
    const { res } = await signUp('sneaky@example.test');
    const call = client();
    await call('POST', '/api/auth/sign-up', { name: 'X', email: 'role@example.test', password: PASSWORD, role: 'admin' });
    expect(res.body.user.role).toBe('student');
    expect((await call('GET', '/api/auth/me')).body.user.role).toBe('student');
  });

  it('comes from the environment, and a student email is never promoted', () => {
    expect(ensureAdmin(db, {})).toMatch(/not created/);
    expect(ensureAdmin(db, { ADMIN_EMAIL: 'boss@example.test', ADMIN_PASSWORD: PASSWORD })).toBe('boss@example.test');
    expect(ensureAdmin(db, { ADMIN_EMAIL: 'student@example.test', ADMIN_PASSWORD: PASSWORD })).toMatch(/belongs to a student/);
  });
});

describe('capture', () => {
  const capture = { url: 'https://example.test/pricing', title: 'Pricing notes', type: 'article', text: 'Price elasticity measures how volume responds to a price change. '.repeat(12) };

  it('lands in the signed-in student\'s lake, or the demo student\'s when nobody is signed in', async () => {
    const { call } = await signUp('capture@example.test');
    expect((await call('POST', '/api/capture', capture)).status).toBeLessThan(300);
    expect((await call('GET', '/api/library')).body.captured.map((c: any) => c.title)).toEqual(['Pricing notes']);

    const demo = client();
    await demo('POST', '/api/auth/demo');
    const before = (await demo('GET', '/api/library')).body.captured.length;
    expect((await client()('POST', '/api/capture', capture)).status).toBeLessThan(300);
    expect((await demo('GET', '/api/library')).body.captured).toHaveLength(before + 1);
  });
});

describe('demo reset', () => {
  it('keeps sign-ins and saved choices, and clears what students did', async () => {
    const { call } = await signUp('keeper@example.test');
    await call('PUT', '/api/student', { interests: ['operations'] });
    await call('POST', '/api/sprint/cards', { title: 'Mine', skillId: 'operations', storyPoints: 3 });

    await resetToDemo(db, { embedder: localEmbedder, cachePath: null });

    expect((await call('GET', '/api/auth/me')).body.user).toMatchObject({ onboarded: true, role: 'student' });
    expect((await call('GET', '/api/student')).body.interests).toEqual(['operations']);
    expect((await call('GET', '/api/sprint')).body.cards).toEqual([]);
    const admin = client();
    expect((await admin('POST', '/api/auth/sign-in', { email: 'admin@example.test', password: PASSWORD })).status).toBe(200);
  });
});
