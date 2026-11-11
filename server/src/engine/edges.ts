import { config } from '@comeunity/shared';

// v1 personal edges: two skills are linked when both are tagged at or above the
// alignment threshold in the same source. Weight = co-occurrence count, normalised
// by the student's largest count. Input maps each source to skill -> best relevance.
export function personalEdges(sources: Record<string, number>[]) {
  const counts = new Map<string, number>();
  for (const tags of sources) {
    const aligned = Object.entries(tags)
      .filter(([, relevance]) => relevance >= config.lake.alignmentThreshold)
      .map(([skill]) => skill)
      .sort();
    for (let i = 0; i < aligned.length; i++) {
      for (let j = i + 1; j < aligned.length; j++) {
        const key = `${aligned[i]}|${aligned[j]}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  const max = Math.max(0, ...counts.values());
  return [...counts].map(([key, count]) => {
    const [from, to] = key.split('|');
    return { from, to, count, weight: count / max };
  });
}
