import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { localEmbedder } from '../llm';
import { ingestSource, loadSkills } from './ingest';
import { missingFrom, readRecord } from './record';

// Adds every markdown file in a folder to the core curriculum's waiting area. Each file
// starts with front-matter: `title:`, and optionally `skill:` (a skill id) and the source
// record: `url:`, `author:`, `permission:` (own, granted or open), `permission_note:` and
// `review_by:` (YYYY-MM-DD). Only the text is stored: a document is tagged, embedded and
// seen by Ask once the admin approves it. Every file is read before any is stored, so a
// mistake in one adds none. A title already in the core curriculum is skipped, so a
// folder can be imported again.
export async function importFolder(db: DB, folder: string) {
  const skills = loadSkills(db);
  const skillIds = new Set(skills.map(s => s.id));
  const files = readdirSync(folder).filter(f => f.endsWith('.md')).sort();
  const documents = files.map(file => {
    const match = readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/);
    if (!match) throw new Error(`${file}: missing front-matter`);
    const meta: Record<string, string> = Object.fromEntries(match[1].split('\n').map(line => {
      const at = line.indexOf(':');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }));
    if (!meta.title) throw new Error(`${file}: no title`);
    const read = readRecord({ url: meta.url, author: meta.author, permission: meta.permission, permissionNote: meta.permission_note, reviewBy: meta.review_by });
    if ('error' in read) throw new Error(`${file}: ${read.error}`);
    return { title: meta.title, text: match[2].trim(), skill: skillIds.has(meta.skill) ? meta.skill : null, record: read.record };
  });

  const exists = db.prepare('SELECT 1 FROM sources WHERE user_id = ? AND lake = ? AND title = ?');
  const added: string[] = [];
  const skipped: string[] = [];
  let incomplete = 0;
  for (const { title, text, skill, record } of documents) {
    if (exists.get(config.users.lakeUserId, 'generic', title)) { skipped.push(title); continue; }
    await ingestSource(db, {
      userId: config.users.lakeUserId, lake: 'generic', type: 'doc', title, text, primarySkill: skill,
      reviewStatus: 'needs_review', createdBy: 'ai', capturedAt: new Date().toISOString(), held: true, ...record,
    }, { embedder: localEmbedder, skills });
    added.push(title);
    if (missingFrom({ author: null, permission: null, permissionNote: null, ...record }).length) incomplete++;
  }
  return { added, skipped, incomplete };
}
