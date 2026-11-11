import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { now } from '../clock';
import { isRetestDue } from '../engine/retest';
import { breakDownGoal } from '../sprint/breakdown';
import { matchCardToSources } from '../sprint/match';
import { cardMastery } from '../sprint/progress';

export const CARD_STATES = ['backlog', 'this_sprint', 'in_progress', 'ready_to_verify', 'done'] as const;

export function loadBoard(db: DB, userId: number) {
  const cards = db.prepare(`
    SELECT id, title, skill_ids, story_points AS storyPoints, status, next_retest_at AS nextRetestAt, reopened_at AS reopenedAt
    FROM sprint_cards WHERE user_id = ? ORDER BY id`).all(userId) as any[];
  const links = db.prepare(`
    SELECT l.source_id AS sourceId, s.title, s.type, s.url, l.skill_id AS skillId, l.relevance
    FROM card_content_links l JOIN sources s ON s.id = l.source_id
    WHERE l.card_id = ? ORDER BY l.relevance DESC, l.source_id`);
  const at = now(db, userId);
  return cards.map(({ skill_ids, reopenedAt, ...card }) => {
    const { answered, required, average, hasHardQuestion } = cardMastery(db, card.id, card.storyPoints, reopenedAt);
    return {
      ...card, skillIds: JSON.parse(skill_ids) as string[], links: links.all(card.id),
      retestDue: card.status === 'done' && isRetestDue(card.nextRetestAt, at),
      mastery: { answered, required, average, hasHardQuestion },
    };
  });
}

export function sprintRoutes(db: DB) {
  const router = Router();
  const board = (userId: number) => ({
    cards: loadBoard(db, userId),
    states: CARD_STATES,
    skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(),
    storyPoints: config.sprint.storyPoints,
    alignmentThreshold: config.lake.alignmentThreshold,
    masteryBar: config.mastery.minAverageScore,
  });

  router.get('/', (_req, res) => res.json(board(studentId(res))));

  // A student can plan and start a card. They can't finish one: Done takes a passed
  // test, and Ready to verify takes captured content on the card's skill.
  router.patch('/cards/:id', (req, res) => {
    const userId = studentId(res);
    const card = db.prepare('SELECT id, status FROM sprint_cards WHERE id = ? AND user_id = ?').get(Number(req.params.id), userId) as { id: number; status: string } | undefined;
    if (!card) return res.status(404).json({ error: 'No such card.' });
    const status = req.body?.status;
    if (!CARD_STATES.includes(status)) return res.status(400).json({ error: `status must be one of ${CARD_STATES.join(', ')}` });
    if (status === card.status) return res.json(board(userId));
    if (status === 'done') return res.status(409).json({ error: 'Only a passed test moves a card to Done.' });
    if (card.status === 'done') return res.status(409).json({ error: 'A finished card only reopens if a re-test is failed.' });
    if (status === 'ready_to_verify') {
      const linked = db.prepare('SELECT 1 FROM card_content_links WHERE card_id = ?').get(card.id);
      if (!linked) return res.status(409).json({ error: 'A card is ready to verify once you capture something aligned to its skill.' });
    }
    db.prepare('UPDATE sprint_cards SET status = ? WHERE id = ?').run(status, card.id);
    res.json(board(userId));
  });

  router.post('/cards', (req, res) => {
    const userId = studentId(res);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const skillId = req.body?.skillId;
    const points = Number(req.body?.storyPoints);
    if (!title || title.length > config.sprint.maxTitleChars) return res.status(400).json({ error: `Give the card a title of up to ${config.sprint.maxTitleChars} characters.` });
    if (!db.prepare('SELECT 1 FROM skills WHERE id = ?').get(skillId)) return res.status(400).json({ error: 'Choose a skill from the skills map.' });
    if (!(config.sprint.storyPoints as readonly number[]).includes(points)) return res.status(400).json({ error: `Story points must be one of ${config.sprint.storyPoints.join(', ')}.` });
    const { lastInsertRowid } = db.prepare(`INSERT INTO sprint_cards (user_id, title, skill_ids, story_points, status) VALUES (?, ?, ?, ?, 'backlog')`)
      .run(userId, title, JSON.stringify([skillId]), points);
    matchCardToSources(db, userId, Number(lastInsertRowid));
    res.status(201).json(board(userId));
  });

  // Goal to cards: adds a backlog card for each goal skill that has none.
  router.post('/breakdown', async (_req, res, next) => {
    const userId = studentId(res);
    try {
      const result = await breakDownGoal(db, userId);
      if ('error' in result) return res.status(409).json({ error: result.error });
      res.json({ ...result, ...board(userId) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
