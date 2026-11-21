import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder, type Embedder } from '../llm';
import { toBlob } from './vector';

// Vectors from different models are not comparable, so after the embedding model
// changes (a key added, removed or swapped) every stored passage is embedded again
// by the current one. It works in place: sources, tags and progress are untouched.
export async function reembed(db: DB, embedder: Embedder = getEmbedder()): Promise<{ model: string; updated: number; total: number }> {
  const total = (db.prepare('SELECT COUNT(*) AS n FROM chunks').get() as { n: number }).n;
  const stale = db.prepare('SELECT id, text FROM chunks WHERE embed_model <> ? ORDER BY id').all(embedder.model) as { id: number; text: string }[];
  if (stale.length) {
    // Embed everything first, so a failed call leaves the lake on one model.
    const vectors = await embedder.embed(stale.map(c => c.text));
    const update = db.prepare('UPDATE chunks SET embedding = ?, embed_model = ? WHERE id = ?');
    db.transaction(() => stale.forEach((c, i) => update.run(toBlob(vectors[i]), embedder.model, c.id)))();
  }
  return { model: embedder.model, updated: stale.length, total };
}

// Passages stored with offline vectors during an embedding outage are embedded again
// once the model answers. Until then the lake is searched by shared words. Runs every
// `llm.catchUpMinutes` while the server is up; a try that fails waits for the next one.
export function catchUpEmbeddings(db: DB, everyMs = config.llm.catchUpMinutes * 60_000) {
  let running = false;
  const run = async () => {
    const embedder = getEmbedder();
    if (running || !embedder.live) return;
    running = true;
    try {
      const { updated } = await reembed(db, embedder);
      if (updated) console.log(`Embedded ${updated} passages that were stored during an embedding outage.`);
    } catch {
      // Still down. The next run tries again.
    } finally {
      running = false;
    }
  };
  return setInterval(run, everyMs);
}
