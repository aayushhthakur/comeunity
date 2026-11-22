import { ask } from '../ask';
import type { DB } from '../db';
import type { Chat } from '../arena/generate';
import type { Embedder } from '../llm';

// One question set for Ask, with what a good answer must cite and say. The cases
// live in eval/ask-cases.json; `npm run eval:ask` runs them against a fresh seed.
export interface EvalCase {
  id: string;
  category: string;
  // Asked in order; the last one is scored.
  turns: string[];
  expect: {
    // Sources (a primer's slug, or another source's title) the answer must cite.
    sources?: string[];
    // Sources it may also cite without counting against precision.
    also?: string[];
    // Each group passes when the answer contains any one of its phrases.
    mentions?: string[][];
    // The lakes do not cover the question, so the right answer is none.
    notCovered?: boolean;
  };
}

export interface Observed { answer: string; answeredBy: string; sent: string[]; cited: string[] }

export interface Scores {
  // Share of the expected sources that were sent to the model.
  retrievalRecall: number | null;
  // Share of the expected sources the answer cited.
  citationRecall: number | null;
  // Share of the cited sources that were expected or allowed.
  citationPrecision: number | null;
  // Share of the mention groups the answer satisfied.
  mentions: number | null;
  passed: boolean;
}

export interface CaseResult extends Observed, Scores {
  id: string; category: string; question: string;
  missedMentions: string[][]; error: string | null; promptChars: number; ms: number;
  // The embedder the search used: the local one when the live model could not be reached.
  searchedWith: string;
}

const share = (part: number, whole: number) => (whole ? part / whole : null);

export function scoreCase(c: EvalCase, seen: Observed): Scores & { missedMentions: string[][] } {
  if (c.expect.notCovered) {
    return { retrievalRecall: null, citationRecall: null, citationPrecision: null, mentions: null, missedMentions: [], passed: seen.answeredBy === 'none' };
  }
  const expected = c.expect.sources ?? [];
  const allowed = new Set([...expected, ...(c.expect.also ?? [])]);
  const text = seen.answer.toLowerCase();
  const groups = c.expect.mentions ?? [];
  const missedMentions = groups.filter(g => !g.some(phrase => text.includes(phrase.toLowerCase())));
  const answered = seen.answeredBy !== 'none';
  const scores = {
    retrievalRecall: share(expected.filter(s => seen.sent.includes(s)).length, expected.length),
    citationRecall: answered ? share(expected.filter(s => seen.cited.includes(s)).length, expected.length) : 0,
    citationPrecision: share(seen.cited.filter(s => allowed.has(s)).length, seen.cited.length),
    mentions: answered ? share(groups.length - missedMentions.length, groups.length) : 0,
  };
  const passed = answered && (scores.citationRecall ?? 1) === 1 && (scores.citationPrecision ?? 1) === 1 && (scores.mentions ?? 1) === 1;
  return { ...scores, missedMentions, passed };
}

// What the cases call a source: a primer by its slug, anything else by its title.
function sourceKeys(db: DB) {
  const rows = db.prepare('SELECT id, COALESCE(slug, title) AS key FROM sources').all() as { id: number; key: string }[];
  const byId = new Map(rows.map(r => [r.id, r.key]));
  return (ids: number[]) => [...new Set(ids.map(id => byId.get(id) ?? `source ${id}`))];
}

export async function runCase(db: DB, userId: number, c: EvalCase, deps: { embedder?: Embedder; chat?: Chat | null } = {}, memory = true): Promise<CaseResult> {
  let last = null as Awaited<ReturnType<typeof ask>> | null;
  // Each case starts a new topic, so it is not read as a follow-up to the case before it.
  // Without memory, every turn is a new topic.
  for (const [i, turn] of c.turns.entries()) last = await ask(db, userId, turn, { ...deps, newTopic: i === 0 || !memory });
  const result = last!;
  const log = db.prepare('SELECT passages, prompt_chars AS promptChars, retrieve_ms + answer_ms AS ms, error, embed_model AS searchedWith FROM ask_contexts WHERE ask_id = ?')
    .get(result.id) as { passages: string; promptChars: number; ms: number; error: string | null; searchedWith: string };
  const keys = sourceKeys(db);
  const passages = JSON.parse(log.passages) as { sourceId: number; sent: boolean }[];
  const seen: Observed = {
    answer: result.answer, answeredBy: result.answeredBy,
    sent: keys(passages.filter(p => p.sent).map(p => p.sourceId)),
    cited: keys(result.citations.map(cite => cite.sourceId)),
  };
  return { id: c.id, category: c.category, question: c.turns.at(-1)!, ...seen, ...scoreCase(c, seen), error: log.error, promptChars: log.promptChars, ms: log.ms, searchedWith: log.searchedWith };
}

export const METRICS = ['retrievalRecall', 'citationRecall', 'citationPrecision', 'mentions'] as const;
export interface Summary { group: string; cases: number; passed: number; retrievalRecall: number | null; citationRecall: number | null; citationPrecision: number | null; mentions: number | null }

// The mean of each score per category, then across all cases. A score a case does
// not have (no expected sources, nothing cited) is left out of its mean.
export function summarise(results: CaseResult[]): Summary[] {
  const groups = [...new Set(results.map(r => r.category)), 'all'];
  return groups.map(group => {
    const rows = results.filter(r => group === 'all' || r.category === group);
    const mean = (key: typeof METRICS[number]) => {
      const values = rows.map(r => r[key]).filter((v): v is number => v !== null);
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    };
    return {
      group, cases: rows.length, passed: rows.filter(r => r.passed).length,
      retrievalRecall: mean('retrievalRecall'), citationRecall: mean('citationRecall'),
      citationPrecision: mean('citationPrecision'), mentions: mean('mentions'),
    };
  });
}
