import type { DB } from './db';

export interface StudentProfile {
  id: number;
  name: string;
  interests: string[];
  goal: { type: 'course' | 'exam' | 'role'; title: string; skillIds: string[] } | null;
}

export function loadStudent(db: DB, userId: number): StudentProfile | null {
  const user = db.prepare(`SELECT id, name FROM users WHERE id = ? AND owner_type = 'student'`).get(userId) as { id: number; name: string } | undefined;
  if (!user) return null;
  const skillIds = (table: string) =>
    (db.prepare(`SELECT skill_id AS id FROM ${table} WHERE user_id = ? ORDER BY skill_id`).all(userId) as { id: string }[]).map(s => s.id);
  const goal = db.prepare('SELECT type, title FROM student_goals WHERE user_id = ?').get(userId) as Pick<NonNullable<StudentProfile['goal']>, 'type' | 'title'> | undefined;
  return {
    ...user,
    interests: skillIds('student_interests'),
    goal: goal ? { ...goal, skillIds: skillIds('student_goal_skills') } : null,
  };
}

export type ProfileInput = Pick<StudentProfile, 'interests' | 'goal'>;

const GOAL_TYPES = ['course', 'exam', 'role'];
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === 'string');

// Interests are required and a goal is optional. Both must come from the skills map.
export function validateProfile(body: any, knownSkills: string[]): { profile: ProfileInput } | { error: string } {
  const known = new Set(knownSkills);
  const { interests, goal = null } = body ?? {};
  if (!isStrings(interests) || !interests.length) return { error: 'Choose at least one interest.' };
  if (!interests.every(s => known.has(s))) return { error: 'Interests must come from the skills map.' };
  if (goal === null) return { profile: { interests: [...new Set(interests)], goal: null } };

  if (!GOAL_TYPES.includes(goal.type)) return { error: 'A goal must be a course, an exam or a role.' };
  const title = typeof goal.title === 'string' ? goal.title.trim() : '';
  if (!title) return { error: 'Give your goal a name.' };
  if (!isStrings(goal.skillIds) || !goal.skillIds.length) return { error: 'Choose the skills your goal covers.' };
  if (!goal.skillIds.every((s: string) => known.has(s))) return { error: 'Goal skills must come from the skills map.' };
  return { profile: { interests: [...new Set(interests)], goal: { type: goal.type, title, skillIds: [...new Set<string>(goal.skillIds)] } } };
}

export function saveProfile(db: DB, userId: number, { interests, goal }: ProfileInput) {
  db.transaction(() => {
    db.prepare('DELETE FROM student_interests WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM student_goals WHERE user_id = ?').run(userId);
    const interest = db.prepare('INSERT INTO student_interests (user_id, skill_id) VALUES (?, ?)');
    for (const skill of interests) interest.run(userId, skill);
    if (!goal) return;
    db.prepare('INSERT INTO student_goals (user_id, type, title) VALUES (?, ?, ?)').run(userId, goal.type, goal.title);
    const goalSkill = db.prepare('INSERT INTO student_goal_skills (user_id, skill_id) VALUES (?, ?)');
    for (const skill of goal.skillIds) goalSkill.run(userId, skill);
  })();
}
