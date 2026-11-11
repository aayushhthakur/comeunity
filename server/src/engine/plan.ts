import { config } from '@comeunity/shared';

// The plan leans towards the student's lowest-rated skills. Weight runs from 1
// for the best-rated skill to 1 + weakBoost for the lowest; equal ratings weigh the same.
export function skillWeights(ratings: Record<string, number>): Record<string, number> {
  const values = Object.values(ratings);
  const max = Math.max(...values);
  const spread = max - Math.min(...values);
  return Object.fromEntries(Object.entries(ratings).map(([id, rating]) =>
    [id, 1 + (spread > 0 ? config.plan.weakBoost * (max - rating) / spread : 0)]));
}

// Shares `total` whole slots in proportion to the weights (largest remainder).
export function allocate(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map(w => (w / sum) * total);
  const slots = exact.map(Math.floor);
  const byRemainder = exact.map((x, i) => ({ i, rest: x - slots[i] })).sort((a, b) => b.rest - a.rest || weights[b.i] - weights[a.i] || a.i - b.i);
  const left = total - slots.reduce((a, b) => a + b, 0);
  for (let k = 0; k < left; k++) slots[byRemainder[k].i]++;
  return slots;
}
