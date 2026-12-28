import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '@comeunity/shared';
import { createAccount, hashPassword, validateSignUp, type SessionUser } from './auth';
import type { DB } from './db';
import type { Delivery, SendMail } from './mail';

const rules = config.auth.professorCode;
const HOUR_MS = 3_600_000;

type Failure = { status: number; error: string };
const fail = (status: number, error: string): Failure => ({ status, error });

const TAKEN = 'That email already has an account. Sign in instead, or use another address.';
const GONE = 'That sign-up has expired. Start again.';
const iso = (ms: number) => new Date(ms).toISOString();
const codeHash = (id: string, code: string) => createHash('sha256').update(`${id}:${code}`).digest('hex');
const taken = (db: DB, email: string) => Boolean(db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(email));

// ---------- expertise ----------

// At least one area, each a short phrase, without repeats.
export function readExpertise(value: unknown): string[] | { error: string } {
  const { maxAreas, maxChars } = config.professor.expertise;
  const areas: string[] = [];
  for (const item of Array.isArray(value) ? value : []) {
    const area = typeof item === 'string' ? item.replace(/\s+/g, ' ').trim() : '';
    if (area && !areas.some(a => a.toLowerCase() === area.toLowerCase())) areas.push(area);
  }
  if (!areas.length) return { error: 'Add at least one area of expertise.' };
  if (areas.length > maxAreas) return { error: `Keep it to ${maxAreas} areas of expertise.` };
  if (areas.some(a => a.length > maxChars)) return { error: `Keep each area under ${maxChars} characters.` };
  return areas;
}

export const expertiseOf = (db: DB, userId: number) =>
  db.prepare('SELECT area FROM professor_expertise WHERE user_id = ? ORDER BY position').pluck().all(userId) as string[];

export const saveExpertise = (db: DB, userId: number, areas: string[]) => db.transaction(() => {
  db.prepare('DELETE FROM professor_expertise WHERE user_id = ?').run(userId);
  const add = db.prepare('INSERT INTO professor_expertise (user_id, area, position) VALUES (?, ?, ?)');
  areas.forEach((area, i) => add.run(userId, area, i));
})();

// ---------- the emailed code ----------

export interface Sent { signupId: string; email: string; delivery: Delivery; resendSeconds: number }

// Emails a new code for a waiting sign-up. The old code stops working only once the new one is sent.
async function sendCode(db: DB, signup: { id: string; email: string }, send: SendMail): Promise<Sent | Failure> {
  const now = Date.now();
  db.prepare('DELETE FROM verification_sends WHERE sent_at < ?').run(iso(now - HOUR_MS));
  const last = db.prepare('SELECT MAX(sent_at) FROM verification_sends WHERE email = ?').pluck().get(signup.email) as string | null;
  const wait = last ? Math.ceil((Date.parse(last) + rules.resendSeconds * 1000 - now) / 1000) : 0;
  if (wait > 0) return fail(429, `A code was just sent. Wait ${wait} seconds before asking for another.`);
  const count = db.prepare('SELECT COUNT(*) FROM verification_sends WHERE email = ?').pluck().get(signup.email) as number;
  const all = db.prepare('SELECT COUNT(*) FROM verification_sends').pluck().get() as number;
  if (count >= rules.perAddressPerHour || all >= rules.perHour) return fail(429, 'Too many codes were sent. Try again in an hour.');

  // Counted before sending, so two requests at once can't both go through.
  const { lastInsertRowid } = db.prepare('INSERT INTO verification_sends (email, sent_at) VALUES (?, ?)').run(signup.email, iso(now));
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  let delivery: Delivery;
  try {
    delivery = await send({
      to: signup.email,
      subject: `${code} is your ComeUnity code`,
      text: `Your ComeUnity code is ${code}\n\nEnter it on the page where you are creating your professor account. It works for ${rules.minutes} minutes.\n\nIf you did not ask for this, ignore this email: no account is created without the code.`,
    });
  } catch (err) {
    console.error('The confirmation email was not sent:', err instanceof Error ? err.message : err);
    db.prepare('DELETE FROM verification_sends WHERE id = ?').run(lastInsertRowid);
    return fail(502, 'The email could not be sent. Check the address, or try again later.');
  }
  db.prepare('UPDATE professor_signups SET code_hash = ?, attempts = 0, expires_at = ? WHERE id = ?')
    .run(codeHash(signup.id, code), iso(Date.now() + rules.minutes * 60_000), signup.id);
  return { signupId: signup.id, email: signup.email, delivery, resendSeconds: rules.resendSeconds };
}

// Holds the sign-up and emails a code. Each attempt has its own id, so someone else signing up
// with the same address can't have their password confirmed by the owner's code.
export async function startSignUp(db: DB, body: any, send: SendMail): Promise<Sent | Failure> {
  const input = validateSignUp(body);
  if ('error' in input) return fail(400, input.error);
  const expertise = readExpertise(body?.expertise);
  if ('error' in expertise) return fail(400, expertise.error);
  if (taken(db, input.email)) return fail(409, TAKEN);

  // Kept for a day after the code expires, so a professor who comes back late can ask for a new one.
  db.prepare('DELETE FROM professor_signups WHERE expires_at < ?').run(iso(Date.now() - 24 * HOUR_MS));
  const id = randomBytes(24).toString('hex');
  // The empty code hash matches nothing until a code is sent.
  db.prepare('INSERT INTO professor_signups (id, name, email, password_hash, expertise, code_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, input.name, input.email, hashPassword(input.password), JSON.stringify(expertise), '', iso(Date.now()));
  const sent = await sendCode(db, { id, email: input.email }, send);
  if ('error' in sent) db.prepare('DELETE FROM professor_signups WHERE id = ?').run(id);
  return sent;
}

const waiting = (db: DB, id: unknown) => (typeof id === 'string'
  ? db.prepare('SELECT * FROM professor_signups WHERE id = ?').get(id) as any
  : undefined);

export async function resendCode(db: DB, id: unknown, send: SendMail): Promise<Sent | Failure> {
  const signup = waiting(db, id);
  if (!signup) return fail(404, GONE);
  if (taken(db, signup.email)) return fail(409, TAKEN);
  return sendCode(db, signup, send);
}

// The right code creates the account. Nothing here waits, so the checks and the account can't
// be split by another request.
export function confirmSignUp(db: DB, id: unknown, code: unknown): { user: SessionUser } | Failure {
  const signup = waiting(db, id);
  if (!signup) return fail(404, GONE);
  if (signup.expires_at <= iso(Date.now())) return fail(410, 'That code has expired. Send a new one.');
  if (signup.attempts >= rules.attempts) return fail(429, 'Too many wrong codes. Send a new one.');
  const given = Buffer.from(codeHash(signup.id, typeof code === 'string' ? code.replace(/\s/g, '') : ''));
  const right = Buffer.from(signup.code_hash);
  if (given.length !== right.length || !timingSafeEqual(given, right)) {
    db.prepare('UPDATE professor_signups SET attempts = attempts + 1 WHERE id = ?').run(signup.id);
    return fail(400, 'That code is not right. Check the latest email.');
  }
  if (taken(db, signup.email)) return fail(409, TAKEN);
  return db.transaction(() => {
    const user = createAccount(db, { name: signup.name, email: signup.email, passwordHash: signup.password_hash, role: 'professor' });
    db.prepare('UPDATE accounts SET email_verified_at = ? WHERE user_id = ?').run(iso(Date.now()), user.id);
    saveExpertise(db, user.id, JSON.parse(signup.expertise));
    db.prepare('DELETE FROM professor_signups WHERE email = ?').run(signup.email);
    return { user };
  })();
}
