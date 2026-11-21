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
Several numbered passages are given. Return a JSON object whose keys are the passage numbers ("1", "2", ...), each mapping skill id to a relevance score from 0 to 1.
1 means the passage directly teaches the skill; 0.6 means it is meaningfully useful; below 0.3 means only a passing mention.
Include only skills scoring 0.3 or higher. Use only the skill ids given. Return JSON only.`;

// Tags for several passages from one request, in order. A passage the reply leaves
// out comes back as null.
export async function liveTag(texts: string[], skills: SkillRef[]): Promise<(Tags | null)[]> {
  const map = skills.map(s => `${s.id}: ${s.name}. ${s.description}`).join('\n');
  const raw = await chatJSON<Record<string, Tags>>({
    system: SYSTEM,
    user: `Skills:\n${map}\n\n${texts.map((text, i) => `Passage ${i + 1}:\n${text}`).join('\n\n')}`,
  });
  const ids = new Set(skills.map(s => s.id));
  return texts.map((_text, i) => {
    const found = raw?.[String(i + 1)];
    if (!found || typeof found !== 'object') return null;
    const tags: Tags = {};
    for (const [id, value] of Object.entries(found)) {
      const relevance = Number(value);
      if (ids.has(id) && relevance >= 0 && relevance <= 1) tags[id] = relevance;
    }
    return tags;
  });
}

// Tags every passage of a source. The model takes `tagging.batchSize` passages per
// request, `tagging.parallel` requests at a time, which is several times quicker than one
// passage per request. A bad reply must not lose the material being added: a batch is
// tried again, and a passage still without tags gets the keyword tagger's.
// `onTagged` reports how many passages have tags so far.
export async function tagChunks(
  texts: string[], skills: SkillRef[], declaredSkill?: string,
  onTagged?: (done: number) => void, live = liveTag,
): Promise<Tags[]> {
  const local = (text: string) => localTag(text, skills, declaredSkill);
  if (!llmConfigured()) {
    onTagged?.(texts.length);
    return texts.map(local);
  }
  const results: Tags[] = new Array(texts.length);
  const starts = Array.from({ length: Math.ceil(texts.length / config.tagging.batchSize) }, (_, b) => b * config.tagging.batchSize);
  let done = 0;
  const work = async () => {
    for (let start = starts.shift(); start !== undefined; start = starts.shift()) {
      const batch = texts.slice(start, start + config.tagging.batchSize);
      let tagged: (Tags | null)[] = [];
      for (let attempt = 1; attempt <= config.tagging.liveAttempts && !tagged.length; attempt++) {
        try {
          tagged = await live(batch, skills);
        } catch (err) {
          console.error(`Tagging attempt ${attempt} failed: ${(err as Error).message}`);
        }
      }
      batch.forEach((text, i) => { results[start + i] = tagged[i] ?? local(text); });
      done += batch.length;
      onTagged?.(done);
    }
  };
  await Promise.all(Array.from({ length: config.tagging.parallel }, work));
  return results;
}
