import express from 'express';
import cors from 'cors';
import type { DB } from './db';
import { llmConfigured } from './llm';
import { adminRoutes } from './routes/admin';
import { arenaRoutes } from './routes/arena';
import { batchRoutes } from './routes/batch';
import { captureRoutes } from './routes/capture';
import { clockRoutes } from './routes/clock';
import { feedRoutes } from './routes/feed';
import { graphRoutes } from './routes/graph';
import { lakeRoutes } from './routes/lake';
import { libraryRoutes } from './routes/library';
import { sprintRoutes } from './routes/sprint';
import { studentRoutes } from './routes/student';

// The Express app, built separately from listen() so route tests can mount it.
export function createApp(db: DB) {
  const app = express();
  // The web app reaches the API through the Vite proxy. Only the extension calls it
  // cross-origin, so an ordinary website can't post into a student's lake.
  app.use(cors({ origin: /^chrome-extension:\/\// }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    const seeded = Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get());
    res.json({ ok: true, service: 'comeunity', llmConfigured: llmConfigured(), seeded });
  });

  app.use('/api/lake', lakeRoutes(db));
  app.use('/api/admin', adminRoutes(db));
  app.use('/api/student', studentRoutes(db));
  app.use('/api/capture', captureRoutes(db));
  app.use('/api/library', libraryRoutes(db));
  app.use('/api/sprint', sprintRoutes(db));
  app.use('/api/feed', feedRoutes(db));
  app.use('/api/arena', arenaRoutes(db));
  app.use('/api/graph', graphRoutes(db));
  app.use('/api/batch', batchRoutes(db));
  app.use('/api/clock', clockRoutes(db));

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: err.message });
  });

  return app;
}
