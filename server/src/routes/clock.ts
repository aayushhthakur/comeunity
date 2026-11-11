import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { dayOffset, now } from '../clock';
import { dailySet } from '../arena/dailySet';
import { dueRetests } from '../sprint/progress';

// The demo clock. "Simulate next day" moves the student's day forward by one, so
// re-tests fall due and the next daily set is built without waiting a real day.
export function clockRoutes(db: DB) {
  const router = Router();

  const state = (userId: number) => ({
    day: now(db, userId).toISOString().slice(0, 10),
    dayOffset: dayOffset(db, userId),
    retestsDue: dueRetests(db, userId).map(c => ({ cardId: c.id, title: c.title })),
  });

  router.get('/', (_req, res) => {
    const userId = studentId(res);
    res.json(state(userId));
  });

  router.post('/advance', async (_req, res, next) => {
    const userId = studentId(res);
    try {
      db.prepare(`INSERT INTO app_clock (user_id, day_offset) VALUES (?, 1)
                  ON CONFLICT (user_id) DO UPDATE SET day_offset = day_offset + 1`).run(userId);
      // Build the new day's set now, so the response can say what is in it.
      const set = await dailySet(db, userId);
      res.json({ ...state(userId), set: { questions: set.items.length, counts: set.mix.counts } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
