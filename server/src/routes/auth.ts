import { Router, type Response } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { checkPassword, createAccount, createSession, endSession, loadUser, sessionToken, setSessionCookie, validateSignUp } from '../auth';
import type { SendMail } from '../mail';
import { confirmSignUp, resendCode, startSignUp } from '../professorSignUp';

export function authRoutes(db: DB, sendMail: SendMail) {
  const router = Router();

  router.get('/me', (_req, res) => {
    if (!res.locals.user) return res.status(401).json({ error: 'Not signed in.' });
    res.json({ user: res.locals.user });
  });

  // Anyone can create a student account. A professor confirms their email first (below).
  // Admins are never created here.
  router.post('/sign-up', (req, res) => {
    const input = validateSignUp(req.body);
    if ('error' in input) return res.status(400).json({ error: input.error });
    if (db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(input.email)) return res.status(409).json({ error: 'That email already has an account. Sign in instead.' });
    const user = createAccount(db, { ...input, role: 'student' });
    const remember = req.body?.remember === true;
    setSessionCookie(res, createSession(db, user.id, remember), remember);
    res.status(201).json({ user });
  });

  // A professor's account in two steps: the details, which emails a code, then the code.
  // The skills are offered as areas of expertise; a professor can also write their own.
  router.get('/professor/areas', (_req, res) => {
    res.json({ areas: db.prepare('SELECT name FROM skills ORDER BY name').pluck().all() });
  });

  const answer = (res: Response, result: { status: number; error: string } | object, status: number) =>
    ('error' in result ? res.status((result as any).status).json({ error: result.error }) : res.status(status).json(result));

  router.post('/professor/sign-up', async (req, res, next) => {
    try { answer(res, await startSignUp(db, req.body, sendMail), 202); } catch (err) { next(err); }
  });

  router.post('/professor/resend', async (req, res, next) => {
    try { answer(res, await resendCode(db, req.body?.signupId, sendMail), 202); } catch (err) { next(err); }
  });

  router.post('/professor/verify', (req, res) => {
    const result = confirmSignUp(db, req.body?.signupId, req.body?.code);
    if ('user' in result) {
      const remember = req.body?.remember === true;
      setSessionCookie(res, createSession(db, result.user.id, remember), remember);
    }
    answer(res, result, 201);
  });

  router.post('/sign-in', (req, res) => {
    const user = checkPassword(db, req.body?.email, req.body?.password);
    if (!user) return res.status(401).json({ error: 'That email and password do not match an account.' });
    const remember = req.body?.remember === true;
    setSessionCookie(res, createSession(db, user.id, remember), remember);
    res.json({ user });
  });

  // The seeded demo student, for the pitch. It holds only synthetic data.
  router.post('/demo', (req, res) => {
    const user = config.auth.demoSignIn ? loadUser(db, config.users.demoUserId) : null;
    if (!user) return res.status(404).json({ error: 'The demo student is not available.' });
    const remember = req.body?.remember === true;
    setSessionCookie(res, createSession(db, user.id, remember), remember);
    res.json({ user });
  });

  router.post('/sign-out', (req, res) => {
    const token = sessionToken(req);
    if (token) endSession(db, token);
    setSessionCookie(res, null);
    res.json({ ok: true });
  });

  return router;
}
