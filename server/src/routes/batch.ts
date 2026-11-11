import { Router } from 'express';
import type { DB } from '../db';
import { batchReadiness } from '../batch';

// The placement team's view: readiness by skill across the whole batch.
export function batchRoutes(db: DB) {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(batchReadiness(db));
  });
  return router;
}
