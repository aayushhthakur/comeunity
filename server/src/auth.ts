import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from './db';

export type Role = 'student' | 'admin' | 'professor';
export interface SessionUser { id: number; name: string; email: string | null; role: Role; onboarded: boolean }

const DAY_MS = 86_400_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- passwords ----------

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  const [scheme, salt, hash] = (stored ?? '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), expected.length), expected);
}

// ---------- accounts ----------

const USER = `
  SELECT u.id, u.name, a.email, a.role, a.onboarded_at IS NOT NULL AS onboarded
  FROM accounts a JOIN users u ON u.id = a.user_id`;
const toUser = (row: any): SessionUser | null => (row ? { ...row, onboarded: Boolean(row.onboarded) } : null);

export const loadUser = (db: DB, userId: number) => toUser(db.prepare(`${USER} WHERE u.id = ?`).get(userId));

export function validateSignUp(body: any): { name: string; email: string; password: string } | { error: string } {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!name) return { error: 'Enter your name.' };
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address.' };
  if (password.length < config.auth.minPasswordLength) return { error: `Use a password of at least ${config.auth.minPasswordLength} characters.` };
  return { name, email, password };
}

// A new person: their users row, their account and, for a student, their clock.
// Admins and professors are stored with owner_type 'professor', so student lookups never match one.
// `passwordHash` is for a professor whose password was hashed while they confirmed their email.
export function createAccount(db: DB, input: { name: string; email: string; role: Role } & ({ password: string } | { passwordHash: string })): SessionUser {
  return db.transaction(() => {
    const { next } = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM users').get() as { next: number };
    db.prepare('INSERT INTO users (id, user_id, name, owner_type) VALUES (?, ?, ?, ?)')
      .run(next, next, input.name, input.role === 'student' ? 'student' : 'professor');
    db.prepare('INSERT INTO accounts (user_id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(next, input.email.toLowerCase(), 'password' in input ? hashPassword(input.password) : input.passwordHash, input.role, new Date().toISOString());
    if (input.role === 'student') db.prepare('INSERT INTO app_clock (user_id, day_offset) VALUES (?, 0)').run(next);
    return loadUser(db, next)!;
  })();
}

export function checkPassword(db: DB, email: unknown, password: unknown): SessionUser | null {
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const row = db.prepare('SELECT user_id AS id, password_hash AS hash FROM accounts WHERE email = ?').get(email.trim().toLowerCase()) as { id: number; hash: string | null } | undefined;
  return row && verifyPassword(password, row.hash) ? loadUser(db, row.id) : null;
}

export function markOnboarded(db: DB, userId: number) {
  db.prepare('UPDATE accounts SET onboarded_at = COALESCE(onboarded_at, ?) WHERE user_id = ?').run(new Date().toISOString(), userId);
}

// The admin sign-in comes from .env, so no password is ever committed.
export function ensureAdmin(db: DB, env: NodeJS.ProcessEnv = process.env) {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD ?? '';
  if (!email || !password) return 'not created: set ADMIN_EMAIL and ADMIN_PASSWORD in .env, then run `npm run seed:admin`';
  const existing = db.prepare('SELECT user_id AS id, role FROM accounts WHERE email = ?').get(email) as { id: number; role: Role } | undefined;
  if (existing && existing.role !== 'admin') return `not created: ${email} already belongs to a student`;
  if (existing) db.prepare('UPDATE accounts SET password_hash = ? WHERE user_id = ?').run(hashPassword(password), existing.id);
  else createAccount(db, { name: env.ADMIN_NAME?.trim() || 'Admin', email, password, role: 'admin' });
  return email;
}

// The professor sign-in also comes from .env. It is attached to the seeded professor,
// so the seeded professor-lake material is theirs to see and add to.
export function ensureProfessor(db: DB, env: NodeJS.ProcessEnv = process.env) {
  const email = env.PROFESSOR_EMAIL?.trim().toLowerCase();
  const password = env.PROFESSOR_PASSWORD ?? '';
  if (!email || !password) return 'not created: set PROFESSOR_EMAIL and PROFESSOR_PASSWORD in .env, then run `npm run seed:admin`';
  const existing = db.prepare('SELECT user_id AS id, role FROM accounts WHERE email = ?').get(email) as { id: number; role: Role } | undefined;
  if (existing && existing.role !== 'professor') return `not created: ${email} already belongs to another account`;
  const seeded = config.users.demoProfessorId;
  if (existing) {
    db.prepare('UPDATE accounts SET password_hash = ? WHERE user_id = ?').run(hashPassword(password), existing.id);
  } else if (db.prepare('SELECT 1 FROM users WHERE id = ?').get(seeded) && !db.prepare('SELECT 1 FROM accounts WHERE user_id = ?').get(seeded)) {
    db.prepare(`INSERT INTO accounts (user_id, email, password_hash, role, created_at) VALUES (?, ?, ?, 'professor', ?)`)
      .run(seeded, email, hashPassword(password), new Date().toISOString());
  } else {
    createAccount(db, { name: env.PROFESSOR_NAME?.trim() || 'Professor', email, password, role: 'professor' });
  }
  return email;
}

// ---------- sessions ----------

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

// `remember` is the "Keep me signed in" box: a long session, or one that ends with the browser.
const sessionMs = (remember: boolean) => (remember ? config.auth.sessionDays * DAY_MS : config.auth.briefSessionHours * 3_600_000);

export function createSession(db: DB, userId: number, remember: boolean): string {
  const token = randomBytes(32).toString('hex');
  const at = Date.now();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash(token), userId, new Date(at).toISOString(), new Date(at + sessionMs(remember)).toISOString());
  return token;
}

export function endSession(db: DB, token: string) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
}

function sessionUser(db: DB, token: string): SessionUser | null {
  const row = db.prepare('SELECT user_id AS id FROM sessions WHERE token_hash = ? AND expires_at > ?').get(tokenHash(token), new Date().toISOString()) as { id: number } | undefined;
  return row ? loadUser(db, row.id) : null;
}

export function sessionToken(req: Request): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === config.auth.cookieName) return value.join('=') || null;
  }
  return null;
}

// Without `remember` the cookie has no lifetime, so the browser drops it when it closes.
export function setSessionCookie(res: Response, token: string | null, remember = false) {
  const base = { httpOnly: true, sameSite: 'lax' as const, path: '/' };
  if (token) res.cookie(config.auth.cookieName, token, remember ? { ...base, maxAge: sessionMs(true) } : base);
  else res.clearCookie(config.auth.cookieName, base);
}

// ---------- middleware ----------

// Reads the session cookie. `openAccess` is for route tests only: every request
// is then the demo student and may also use the admin and professor routes.
export function authenticate(db: DB, openAccess = false) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (openAccess) {
      res.locals.user = { ...loadUser(db, config.users.demoUserId)!, role: 'admin' };
      res.locals.studentId = config.users.demoUserId;
      res.locals.professorId = config.users.demoProfessorId;
    } else {
      const token = sessionToken(req);
      res.locals.user = token ? sessionUser(db, token) : null;
      if (res.locals.user?.role === 'student') res.locals.studentId = res.locals.user.id;
      if (res.locals.user?.role === 'professor') res.locals.professorId = res.locals.user.id;
    }
    next();
  };
}

export const requireUser = (_req: Request, res: Response, next: NextFunction) =>
  (res.locals.user ? next() : res.status(401).json({ error: 'Sign in first.' }));

export const requireStudent = (_req: Request, res: Response, next: NextFunction) => {
  if (!res.locals.user) return res.status(401).json({ error: 'Sign in first.' });
  if (res.locals.studentId === undefined) return res.status(403).json({ error: 'This is for students.' });
  next();
};

export const requireAdmin = (_req: Request, res: Response, next: NextFunction) => {
  if (!res.locals.user) return res.status(401).json({ error: 'Sign in first.' });
  if (res.locals.user.role !== 'admin') return res.status(403).json({ error: 'This is for admins only.' });
  next();
};

export const requireProfessor = (_req: Request, res: Response, next: NextFunction) => {
  if (!res.locals.user) return res.status(401).json({ error: 'Sign in first.' });
  if (res.locals.professorId === undefined) return res.status(403).json({ error: 'This is for professors.' });
  next();
};

// The professor a request acts for. Only valid behind requireProfessor.
export const professorId = (res: Response): number => res.locals.professorId;

// The student a request acts for. Only valid behind requireStudent.
export const studentId = (res: Response): number => res.locals.studentId;
