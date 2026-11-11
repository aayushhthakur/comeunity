import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { nextDayPlan } from '../arena/dailySet';
import { skillGraph } from '../graph';

// Update and adjust, as the student sees them: the skills graph with its blind
// spots, and the plan the adaptive rating model sets for the next day.
export function graphRoutes(db: DB) {
  const router = Router();

  router.get('/', (_req, res) => {
    const userId = studentId(res);
    res.json(skillGraph(db, userId));
  });

  router.get('/plan', async (_req, res, next) => {
    const userId = studentId(res);
    try {
      res.json(await nextDayPlan(db, userId));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
