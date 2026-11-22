import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { config } from '@comeunity/shared';
import { DEFAULT_DB_PATH, openDb } from '../db';
import { getEmbedder } from '../llm';
import { ingestSource, loadSkills } from './ingest';

// `npm run lake:import -- <folder>` adds every markdown file in a folder to the core
// curriculum (the generic lake), through the same store-and-tag pipeline as a capture.
// Each file starts with front-matter: `title:` and, optionally, `skill:` (a skill id).
// A file whose title is already in the core curriculum is skipped, so a run that stops
// part-way can simply be run again. Imported material is marked for admin review.
// Paths are read from where the command was run (npm moves into the server folder).
const here = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);
if (!process.argv[2]) throw new Error('Usage: npm run lake:import -- <folder of .md files>');
const folder = here(process.argv[2]);
const db = openDb(process.argv[3] ? here(process.argv[3]) : DEFAULT_DB_PATH);
const skills = loadSkills(db);
const skillIds = new Set(skills.map(s => s.id));
const embedder = getEmbedder();
const exists = db.prepare('SELECT 1 FROM sources WHERE user_id = ? AND lake = ? AND title = ?');

const files = readdirSync(folder).filter(f => f.endsWith('.md')).sort();
console.log(`Importing ${files.length} documents into the core curriculum with ${embedder.model}`);
// Documents are imported a few at a time (`lake.importParallel`); each one's tagging
// already runs its own requests in parallel, so more would hit the provider's rate limit.
let added = 0;
let next = 0;
async function worker() {
  while (next < files.length) {
    const i = next++;
    const file = files[i];
    const match = readFileSync(join(folder, file), 'utf8').match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/);
    if (!match) throw new Error(`${file}: missing front-matter`);
    const meta = Object.fromEntries(match[1].split('\n').map(line => {
      const at = line.indexOf(':');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }));
    if (!meta.title) throw new Error(`${file}: no title`);
    if (exists.get(config.users.lakeUserId, 'generic', meta.title)) continue;
    const started = Date.now();
    await ingestSource(db, {
      userId: config.users.lakeUserId, lake: 'generic', type: 'doc', title: meta.title, text: match[2].trim(),
      primarySkill: skillIds.has(meta.skill) ? meta.skill : null,
      reviewStatus: 'needs_review', createdBy: 'ai', capturedAt: new Date().toISOString(),
    }, { embedder, skills });
    added++;
    console.log(`${added} added (file ${i + 1}/${files.length})  ${((Date.now() - started) / 1000).toFixed(0)}s  ${meta.title}`);
  }
}
await Promise.all(Array.from({ length: config.lake.importParallel }, worker));
console.log(`Added ${added}; ${files.length - added} were already there.`);
db.close();
