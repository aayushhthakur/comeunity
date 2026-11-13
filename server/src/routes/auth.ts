import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { checkPassword, createAccount, createSession, endSession, loadUser, sessionToken, setSessionCookie, validateSignUp } from '../auth';

export function authRoutes(db: DB) {
  const router = Router();

  router.get('/me', (_req, res) => {
    if (!res.locals.user) return res.status(401).json({ error: 'Not signed in.' });
    res.json({ user: res.locals.user });
  });

  // Anyone can create a student account. Admins are never created here.
  router.post('/sign-up', (req, res) => {
    const input = validateSignUp(req.body);
    if ('error' in input) return res.status(400).json({ error: input.error });
    if (db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(input.email)) return res.status(409).json({ error: 'That email already has an account. Sign in instead.' });
    const user = createAccount(db, { ...input, role: 'student' });
    const remember = req.body?.remember === true;
    setSessionCookie(res, createSession(db, user.id, remember), remember);
    res.status(201).json({ user });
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
