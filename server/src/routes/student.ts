import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { markOnboarded, studentId } from '../auth';
import { retrieve } from '../lake/retrieve';
import { loadStudent, saveProfile, validateProfile } from '../student';

// The signed-in student's profile.
export function studentRoutes(db: DB) {
  const router = Router();

  router.get('/', (_req, res) => {
    const userId = studentId(res);
    res.json(loadStudent(db, userId));
  });

  router.put('/', (req, res) => {
    const userId = studentId(res);
    const known = (db.prepare('SELECT id FROM skills').all() as { id: string }[]).map(s => s.id);
    const result = validateProfile(req.body, known);
    if ('error' in result) return res.status(400).json({ error: result.error });
    saveProfile(db, userId, result.profile);
    // Saving interests for the first time is what ends onboarding.
    markOnboarded(db, userId);
    res.json(loadStudent(db, userId));
  });

  // What the one retrieval lookup returns for this student's interests and goal.
  router.get('/retrieval', async (req, res, next) => {
    const userId = studentId(res);
    try {
      const student = loadStudent(db, userId)!;
      const limit = Number(req.query.limit) || undefined;
      const hits = await retrieve(db, { userId, interests: student.interests, goal: student.goal, limit });
      res.json({ hits });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
