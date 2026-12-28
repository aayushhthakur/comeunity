import express from 'express';
import cors from 'cors';
import { config } from '@comeunity/shared';
import type { DB } from './db';
import { authenticate, requireAdmin, requireProfessor, requireStudent, requireUser } from './auth';
import { llmConfigured } from './llm';
import { sendMail as smtp, type SendMail } from './mail';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { arenaRoutes } from './routes/arena';
import { askRoutes } from './routes/ask';
import { batchRoutes } from './routes/batch';
import { captureRoutes } from './routes/capture';
import { clockRoutes } from './routes/clock';
import { feedRoutes } from './routes/feed';
import { graphRoutes } from './routes/graph';
import { lakeRoutes } from './routes/lake';
import { libraryRoutes } from './routes/library';
import { professorRoutes } from './routes/professor';
import { professorsRoutes } from './routes/professors';
import { sprintRoutes } from './routes/sprint';
import { studentRoutes } from './routes/student';

// The Express app, built separately from listen() so route tests can mount it.
// `openAccess` skips sign-in for those tests and `sendMail` catches their email; the real server sets neither.
export function createApp(db: DB, { openAccess = false, sendMail = smtp }: { openAccess?: boolean; sendMail?: SendMail } = {}) {
  const app = express();
  // The web app reaches the API through the Vite proxy. Only the extension calls it
  // cross-origin, so an ordinary website can't post into a student's lake.
  app.use(cors({ origin: /^chrome-extension:\/\//, credentials: true }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    const seeded = Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get());
    res.json({ ok: true, service: 'comeunity', llmConfigured: llmConfigured(), seeded });
  });

  app.use(authenticate(db, openAccess));
  app.use('/api/auth', authRoutes(db, sendMail));

  // A capture goes to the signed-in student. The extension has no sign-in of its
  // own, so one that arrives without a student's session goes to the demo student.
  app.use('/api/capture', (_req, res, next) => {
    if (res.locals.studentId === undefined && config.auth.captureFallsBackToDemoStudent) res.locals.studentId = config.users.demoUserId;
    if (res.locals.studentId === undefined) return res.status(401).json({ error: 'Sign in to ComeUnity first.' });
    next();
  }, captureRoutes(db));

  app.use('/api/admin', requireAdmin, adminRoutes(db));
  // The generic lake can be browsed by the admin only: a student reaches it through answers
  // and tests. They can browse their own lake, and what the professors they subscribe to share.
  app.use('/api/lake', requireAdmin, lakeRoutes(db));
  app.use('/api/professor', requireProfessor, professorRoutes(db));
  // The student's side of it: find professors, subscribe, read and add to the library.
  app.use('/api/professors', requireStudent, professorsRoutes(db));
  app.use('/api/ask', requireStudent, askRoutes(db));
  app.use('/api/batch', requireUser, batchRoutes(db));
  app.use('/api/student', requireStudent, studentRoutes(db));
  app.use('/api/library', requireStudent, libraryRoutes(db));
  app.use('/api/sprint', requireStudent, sprintRoutes(db));
  app.use('/api/feed', requireStudent, feedRoutes(db));
  app.use('/api/arena', requireStudent, arenaRoutes(db));
  app.use('/api/graph', requireStudent, graphRoutes(db));
  app.use('/api/clock', requireStudent, clockRoutes(db));

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: err.message });
  });

  return app;
}
