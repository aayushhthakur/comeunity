import { config } from '@comeunity/shared';

export interface XpInput {
  correct: boolean;
  storyPoints: number;
  difficulty: number;
  isWeakSkill: boolean;
}

// XP = story_points x 10 x difficulty_multiplier x weakness_multiplier.
// Awarded only for correct answers.
export function xpForAnswer({ correct, storyPoints, difficulty, isWeakSkill }: XpInput): number {
  if (!correct) return 0;
  const difficultyMultiplier = config.xp.difficultyMultiplier[difficulty] ?? 1;
  const weakness = isWeakSkill ? config.xp.weakMultiplier : config.xp.normalMultiplier;
  return Math.round(storyPoints * config.xp.pointsBase * difficultyMultiplier * weakness);
}

// The student's bottom third of skills by rating. Ties break by skill id so the
// result is stable.
export function weakSkills(ratings: Record<string, number>): Set<string> {
  const ranked = Object.entries(ratings).sort(([a, ra], [b, rb]) => ra - rb || a.localeCompare(b));
  const count = Math.ceil(ranked.length * config.xp.weakFraction);
  return new Set(ranked.slice(0, count).map(([id]) => id));
}

export function levelForXp(xp: number) {
  const thresholds = config.xp.levelThresholds;
  let index = 0;
  for (let i = 0; i < thresholds.length; i++) if (xp >= thresholds[i]) index = i;
  return { level: index + 1, xp, nextLevelAt: thresholds[index + 1] ?? null };
}
