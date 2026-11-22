import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder, type Embedder } from '../llm';
import { ingestSource, loadSkills, type IngestInput } from '../lake/ingest';

// The exam's own course pack: made-up class material and a student library, written for
// the exam and kept apart from the demo content. Added on top of the seed, so the exam
// tests how Ask uses any professor's material and a rich library, not one lecture.
export const PACK_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../eval/pack');

export interface PackDoc { file: string; title: string; lake: 'professor' | 'personal'; type: IngestInput['type']; text: string }

export function coursePack(): PackDoc[] {
  return readdirSync(PACK_DIR).filter(f => f.endsWith('.md')).sort().map(file => {
    const match = readFileSync(join(PACK_DIR, file), 'utf8').match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/);
    if (!match) throw new Error(`${file}: missing front-matter`);
    const meta = Object.fromEntries(match[1].split('\n').map(line => {
      const at = line.indexOf(':');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }));
    if (meta.lake !== 'professor' && meta.lake !== 'personal') throw new Error(`${file}: lake must be professor or personal`);
    return { file, title: meta.title, lake: meta.lake, type: meta.type as IngestInput['type'], text: match[2].trim() };
  });
}

// Professor documents go to the demo professor, library items to the demo student.
export async function loadCoursePack(db: DB, deps: { embedder?: Embedder; backup?: Embedder | null } = {}) {
  const embedder = deps.embedder ?? getEmbedder();
  const skills = loadSkills(db);
  const capturedAt = new Date().toISOString();
  for (const doc of coursePack()) {
    const professor = doc.lake === 'professor';
    await ingestSource(db, {
      userId: professor ? config.users.demoProfessorId : config.users.demoUserId, lake: doc.lake, type: doc.type,
      title: doc.title, text: doc.text, reviewStatus: professor ? 'needs_review' : 'approved',
      createdBy: professor ? 'ai' : 'student', capturedAt,
    }, { embedder, skills, backup: deps.backup });
  }
}
