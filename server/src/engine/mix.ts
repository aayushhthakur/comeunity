import { config } from '@comeunity/shared';

// Personal share = start + (end - start) x min(1, taggedChunks / fullGraphChunks).
export function personalShare(taggedChunks: number): number {
  const { personalShareStart: start, personalShareEnd: end, fullGraphChunks } = config.mix;
  return start + (end - start) * Math.min(1, Math.max(0, taggedChunks) / fullGraphChunks);
}

export function splitDailySet(total: number, taggedChunks: number) {
  const personal = Math.round(total * personalShare(taggedChunks));
  return { generic: total - personal, personal };
}
