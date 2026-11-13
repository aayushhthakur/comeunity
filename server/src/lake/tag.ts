import { chatJSON, llmConfigured, tokenize } from '../llm';
import { config } from '@comeunity/shared';

export interface SkillRef {
  id: string;
  name: string;
  description: string;
  keywords: string[];
}

export type Tags = Record<string, number>;

export const LOCAL_TAGGER = 'local-keyword-v1';
export const LIVE_TAGGER = 'gemini-v1';

export function activeTagger(): string {
  return llmConfigured() ? LIVE_TAGGER : LOCAL_TAGGER;
}

// Offline tagger: keyword hits against each skill's vocabulary, saturating at 1.
// A primer's declared skill acts as a floor, because the author knows its subject.
export function localTag(text: string, skills: SkillRef[], declaredSkill?: string): Tags {
  const tokens = tokenize(text);
  const joined = ` ${tokens.join(' ')} `;
  const tags: Tags = {};
  for (const skill of skills) {
    let hits = 0;
    for (const keyword of skill.keywords) {
      const needle = ` ${tokenize(keyword).join(' ')} `;
      hits += joined.split(needle).length - 1;
    }
    const relevance = Math.min(1, hits * 0.15);
    tags[skill.id] = Math.round(relevance * 100) / 100;
  }
  if (declaredSkill) tags[declaredSkill] = Math.max(tags[declaredSkill] ?? 0, 0.8);
  return Object.fromEntries(Object.entries(tags).filter(([, r]) => r > 0));
}

const SYSTEM = `You tag study material for MBA placement preparation against a fixed skills map.
For the passage given, return a JSON object mapping skill id to a relevance score from 0 to 1.
1 means the passage directly teaches the skill; 0.6 means it is meaningfully useful; below 0.3 means only a passing mention.
Include only skills scoring 0.3 or higher. Use only the skill ids given. Return JSON only.`;

export async function liveTag(text: string, skills: SkillRef[]): Promise<Tags> {
  const map = skills.map(s => `${s.id}: ${s.name}. ${s.description}`).join('\n');
  const raw = await chatJSON<Tags>({ system: SYSTEM, user: `Skills:\n${map}\n\nPassage:\n${text}` });
  const ids = new Set(skills.map(s => s.id));
  const tags: Tags = {};
  for (const [id, value] of Object.entries(raw)) {
    const relevance = Number(value);
    if (ids.has(id) && relevance >= 0 && relevance <= 1) tags[id] = relevance;
  }
  return tags;
}

// A bad reply from the tagging model must not lose the material being added: try again,
// then fall back to the keyword tagger for that passage.
export async function tagChunk(text: string, skills: SkillRef[], declaredSkill?: string, live = liveTag): Promise<Tags> {
  if (!llmConfigured()) return localTag(text, skills, declaredSkill);
  for (let attempt = 1; attempt <= config.tagging.liveAttempts; attempt++) {
    try {
      return await live(text, skills);
    } catch (err) {
      console.error(`Tagging attempt ${attempt} failed: ${(err as Error).message}`);
    }
  }
  return localTag(text, skills, declaredSkill);
}
