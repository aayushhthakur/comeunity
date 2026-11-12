import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SEED_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../seed');
export const CACHE_PATH = join(SEED_DIR, 'embeddings.cache.json');

const readJson = (name: string) => JSON.parse(readFileSync(join(SEED_DIR, name), 'utf8'));

export interface SeedSkill { id: string; name: string; domain: string; description: string; keywords: string[] }
export interface SeedEdge { from: string; to: string; weight: number }
export interface SeedQuestion {
  slug: string; skill: string; case_type: string; difficulty: number; story_points: number;
  format: 'mcq' | 'numeric' | 'open'; prompt: string; options?: string[]; answer_key: unknown;
  rubric?: string[]; review_status: 'needs_review'; created_by: 'ai';
}
export interface SeedPrimer {
  slug: string; title: string; skill: string; difficulty: number;
  review_status: 'needs_review'; created_by: 'ai'; body: string;
}

export const seedSkills = (): SeedSkill[] => readJson('skills.json');
export const seedEdges = (): SeedEdge[] => readJson('edges.json');
export const seedQuestions = (): SeedQuestion[] => readJson('questions.json');
export const demoPersonalText = () => readFileSync(join(SEED_DIR, 'demo-personal-source.md'), 'utf8').trim();
export const demoProfessorText = () => readFileSync(join(SEED_DIR, 'demo-professor-lecture.md'), 'utf8').trim();

export function seedPrimers(): SeedPrimer[] {
  const dir = join(SEED_DIR, 'primers');
  return readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(file => {
    const raw = readFileSync(join(dir, file), 'utf8');
    const match = raw.match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/);
    if (!match) throw new Error(`${file}: missing front-matter`);
    const meta = Object.fromEntries(match[1].split('\n').map(line => {
      const at = line.indexOf(':');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }));
    return {
      slug: file.replace(/\.md$/, ''),
      title: meta.title,
      skill: meta.skill,
      difficulty: Number(meta.difficulty),
      review_status: meta.review_status as 'needs_review',
      created_by: meta.created_by as 'ai',
      body: match[2].trim(),
    };
  });
}
