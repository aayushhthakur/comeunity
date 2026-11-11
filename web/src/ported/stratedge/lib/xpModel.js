// One XP formula, all four Brain Games. Delete per-game BASE_XP / multiplier
// constants in favor of this — reasoning quality, difficulty-weighted.

export const BASE_XP = { Easy: 100, Medium: 175, Hard: 300 }; // ×5 session-XP boost

// Streak bonus is small and capped — it must never make Easy-grinding rational.
export function streakBonus(streak) {
  return 1 + Math.min(streak, 5) * 0.06; // 1.00 → 1.30
}

/**
 * @param difficulty  the ITEM's own difficulty, never the picker's selection
 * @param quality     0..1, game-specific, majority weight on reasoning
 * @param streak      consecutive qualifying items this session
 */
export function itemXP(difficulty, quality, streak) {
  const base = BASE_XP[difficulty] ?? BASE_XP.Medium;
  return Math.round(base * Math.max(0, Math.min(1, quality)) * streakBonus(streak));
}
