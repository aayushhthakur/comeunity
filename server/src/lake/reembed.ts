import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder, isRefusal, passageInput, refusedBy, type Embedder } from '../llm';
import { backupEmbedder } from './backup';
import { toBlob } from './vector';

// Vectors from different models are not comparable, so after the embedding model
// changes (a key added, removed or swapped) every stored passage is embedded again
// by the current one. It works in place: sources, tags and progress are untouched.
export async function reembed(db: DB, embedder: Embedder = getEmbedder()): Promise<{ model: string; updated: number; total: number; refused: number }> {
  const total = (db.prepare('SELECT COUNT(*) AS n FROM chunks').get() as { n: number }).n;
  const refused = refusedBy(embedder.model);
  const stale = db.prepare(`SELECT c.id, c.text, s.title FROM chunks c JOIN sources s ON s.id = c.source_id
    WHERE c.embed_model NOT IN (?, ?) ORDER BY c.id`).all(embedder.model, refused) as { id: number; text: string; title: string }[];
  if (!stale.length) return { model: embedder.model, updated: 0, total, refused: 0 };
  const inputs = stale.map(c => passageInput(embedder, c.title, c.text));
  // Embed everything first, so a failed call leaves the lake on one model.
  let vectors: (number[] | null)[];
  try {
    vectors = await embedder.embed(inputs);
  } catch (err) {
    if (!isRefusal(err)) throw err;
    // The provider refused a passage: send each alone, and mark the ones it refuses so
    // they are not retried and don't keep the whole lake off the main model.
    vectors = [];
    for (const input of inputs) {
      try {
        vectors.push((await embedder.embed([input]))[0]);
      } catch (one) {
        if (!isRefusal(one)) throw one;
        vectors.push(null);
      }
    }
  }
  const update = db.prepare('UPDATE chunks SET embedding = ?, embed_model = ? WHERE id = ?');
  const mark = db.prepare('UPDATE chunks SET embed_model = ? WHERE id = ?');
  db.transaction(() => stale.forEach((c, i) => {
    const vector = vectors[i];
    if (vector) update.run(toBlob(vector), embedder.model, c.id);
    else mark.run(refused, c.id);
  }))();
  const marked = vectors.filter(v => !v).length;
  return { model: embedder.model, updated: stale.length - marked, total, refused: marked };
}

// Passages stored with offline vectors during an embedding outage are embedded again
// once the model answers. Until then the lake is searched by shared words. Runs every
// `llm.catchUpMinutes` while the server is up; a try that fails waits for the next one.
// Also gives every passage the backup model's fingerprint if it lacks one: passages
// stored before the backup existed, or while it could not load. The first run is at once.
export function catchUpEmbeddings(db: DB, everyMs = config.llm.catchUpMinutes * 60_000) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const backup = backupEmbedder();
      if (backup) {
        const { updated } = await fillBackup(db, backup).catch(() => ({ updated: 0 }));
        if (updated) console.log(`Gave ${updated} passages a backup fingerprint (${backup.model}).`);
      }
      const embedder = getEmbedder();
      if (embedder.live) {
        const { updated, refused } = await reembed(db, embedder).catch(() => ({ updated: 0, refused: 0 }));
        if (updated) console.log(`Embedded ${updated} passages that were stored during an embedding outage.`);
        if (refused) console.log(`${embedder.model} refused ${refused} passages; they are left out of its searches.`);
      }
    } finally {
      running = false;
    }
  };
  run();
  return setInterval(run, everyMs);
}

// Backup fingerprints for the passages that lack the current backup model's.
export async function fillBackup(db: DB, backup: Embedder): Promise<{ updated: number }> {
  const missing = db.prepare(`SELECT c.id, c.text, s.title FROM chunks c JOIN sources s ON s.id = c.source_id
    WHERE c.backup_model IS NOT ? ORDER BY c.id`).all(backup.model) as { id: number; text: string; title: string }[];
  if (!missing.length) return { updated: 0 };
  const vectors = await backup.embed(missing.map(c => passageInput(backup, c.title, c.text)));
  const update = db.prepare('UPDATE chunks SET backup_embedding = ?, backup_model = ? WHERE id = ?');
  db.transaction(() => missing.forEach((c, i) => update.run(toBlob(vectors[i]), backup.model, c.id)))();
  return { updated: missing.length };
}

// After a material is renamed, its passages are embedded again with the new title, by the
// backup model and the main one. Runs in the background; until the main model is done,
// search uses the backup, and a failure waits for the catch-up.
export function retitled(db: DB, sourceId: number) {
  db.prepare(`UPDATE chunks SET embed_model = 'retitled', backup_model = NULL WHERE source_id = ?`).run(sourceId);
  const backup = backupEmbedder();
  if (backup) fillBackup(db, backup).catch(() => {});
  reembed(db, getEmbedder()).catch(() => {});
}
