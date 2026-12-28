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

  router.get('/skills', (_req, res) => {
    res.json({ skills: db.prepare('SELECT id, name, domain, description FROM skills ORDER BY name').all() });
  });

  // How much Ask can use from the three lakes for this student's interests and goal, by skill.
  // Counts only: what is in the generic and professor lakes is never listed to a student.
  router.get('/coverage', async (_req, res, next) => {
    const userId = studentId(res);
    try {
      const student = loadStudent(db, userId)!;
      const hits = await retrieve(db, {
        userId, owners: ['system', 'professor', 'student'], subscribedOnly: true, interests: student.interests, goal: student.goal, limit: Number.MAX_SAFE_INTEGER,
      });
      const bySkill = new Map<string, number>();
      for (const hit of hits) {
        const top = hit.tags[0];
        if (top && top.relevance >= config.lake.alignmentThreshold) bySkill.set(top.skillId, (bySkill.get(top.skillId) ?? 0) + 1);
      }
      res.json({
        passages: hits.length,
        yours: hits.filter(h => h.lake === 'personal').length,
        skills: [...bySkill].map(([skillId, passages]) => ({ skillId, passages })).sort((a, b) => b.passages - a.passages || a.skillId.localeCompare(b.skillId)),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
