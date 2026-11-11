import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { chatJSON, llmConfigured } from '../llm';
import { loadStudent } from '../student';
import { matchCardToSources } from './match';

interface SkillRow { id: string; name: string; description: string }
export interface CardDraft { skillId: string; title: string; storyPoints: number; sizedBy: 'ai' | 'default' }

const SYSTEM = `You plan a student's study sprint. For each skill you are given, write one sprint card:
a short title (under ${config.sprint.maxTitleChars} characters, starting with the skill name and a colon) and a
story-point size from ${config.sprint.storyPoints.join(', ')}. Bigger means more practice is needed to prove the skill.
Return JSON: {"cards":[{"skillId":"...","title":"...","storyPoints":3}]}. One card per skill, no others.`;

const fallback = (skill: SkillRow): CardDraft => ({
  skillId: skill.id, title: `${skill.name}: the fundamentals`, storyPoints: config.sprint.defaultStoryPoints, sizedBy: 'default',
});

// Titles and sizes come from the LLM when it is available. Anything missing or
// out of range falls back to the default, so the board never depends on a key.
export async function draftCards(goalTitle: string, skills: SkillRow[], chat: typeof chatJSON | null): Promise<CardDraft[]> {
  let drafted: { skillId?: unknown; title?: unknown; storyPoints?: unknown }[] = [];
  if (chat && skills.length) {
    try {
      const res = await chat<{ cards?: typeof drafted }>({
        system: SYSTEM,
        user: JSON.stringify({ goal: goalTitle, skills: skills.map(({ id, name, description }) => ({ skillId: id, name, description })) }),
      });
      if (Array.isArray(res.cards)) drafted = res.cards;
    } catch (err) {
      console.warn('Goal breakdown fell back to defaults:', (err as Error).message);
    }
  }
  return skills.map(skill => {
    const draft = drafted.find(d => d?.skillId === skill.id);
    const title = typeof draft?.title === 'string' ? draft.title.trim().slice(0, config.sprint.maxTitleChars) : '';
    const points = Number(draft?.storyPoints);
    if (!title || !(config.sprint.storyPoints as readonly number[]).includes(points)) return fallback(skill);
    return { skillId: skill.id, title, storyPoints: points, sizedBy: 'ai' };
  });
}

// Goal to cards: every skill the goal covers that has no card yet gets one, in the backlog.
export async function breakDownGoal(db: DB, userId: number, chat: typeof chatJSON | null = llmConfigured() ? chatJSON : null) {
  const goal = loadStudent(db, userId)?.goal;
  if (!goal) return { error: 'Set a goal in onboarding first.' as const };

  const covered = new Set<string>(
    (db.prepare('SELECT skill_ids FROM sprint_cards WHERE user_id = ?').all(userId) as { skill_ids: string }[])
      .flatMap(c => JSON.parse(c.skill_ids)));
  const skills = (db.prepare('SELECT id, name, description FROM skills ORDER BY name').all() as SkillRow[])
    .filter(s => goal.skillIds.includes(s.id) && !covered.has(s.id));

  const drafts = await draftCards(goal.title, skills, chat);
  const insert = db.prepare(`INSERT INTO sprint_cards (user_id, title, skill_ids, story_points, status) VALUES (?, ?, ?, ?, 'backlog')`);
  const created = drafts.map(d => {
    const id = Number(insert.run(userId, d.title, JSON.stringify([d.skillId]), d.storyPoints).lastInsertRowid);
    matchCardToSources(db, userId, id);
    return { id, ...d };
  });
  return { goal: goal.title, created };
}
