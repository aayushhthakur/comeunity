import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { COPY_OF_READABLE } from '../lake/copy';
import { questionStartRating } from '../engine/elo';
import { chatJSON, llmConfigured, tokenize } from '../llm';
import type { QuestionRow } from './questions';

// The chunk test, adapted from the Arise app: every captured passage becomes a
// short test of quick questions plus one explain-it question, written the first
// time the passage is needed and stored as the student's personal questions.

export type Chat = typeof chatJSON;

export interface Draft {
  format: 'mcq' | 'numeric' | 'open';
  prompt: string;
  options?: string[];
  answerKey: Record<string, unknown>;
  rubric?: string[];
  difficulty: number;
  storyPoints: number;
}

interface Passage { text: string; title: string; skillName: string; skillKeywords: string[] }

const { arena } = config;

// ---------- offline writer ----------

// Words too general to be worth a gap in a sentence.
const DULL = new Set(`about above actually after again against almost already always another around because become before being below
between company could different during either every first however little might often other people rarely really should since
something still their there these thing those through under until usually where whether which while without would`.split(/\s+/));

const fnv = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

// Whole sentences only: a passage cut mid-sentence starts with a fragment, which is dropped.
export const sentencesOf = (text: string) =>
  text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length >= 40 && s.length <= 320 && /^["'(]?[A-Z0-9]/.test(s));

// Candidate gap words: longer words ranked by how often the passage uses them,
// with the skill's own vocabulary first.
function keyTerms(text: string, skillKeywords: string[]): string[] {
  const counts = new Map<string, number>();
  for (const word of text.toLowerCase().match(/[a-z][a-z-]{5,}/g) ?? []) {
    if (!DULL.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const vocabulary = new Set(skillKeywords.flatMap(k => k.toLowerCase().split(/\s+/)));
  const weight = (w: string) => (counts.get(w) ?? 0) + (vocabulary.has(w) ? 2 : 0);
  return [...counts.keys()].sort((a, b) => weight(b) - weight(a) || b.length - a.length || a.localeCompare(b));
}

const wordPattern = (word: string) => new RegExp(`\\b${word}\\b`, 'gi');

// Without the LLM a passage still gets a test: sentences with one key word
// removed, and an explain question whose rubric is the passage's own sentences.
export function offlineDrafts(passage: Passage): Draft[] {
  const sentences = sentencesOf(passage.text);
  const terms = keyTerms(passage.text, passage.skillKeywords);
  const drafts: Draft[] = [];
  const usedSentences = new Set<string>();

  for (const term of terms) {
    if (drafts.length >= arena.quickPerChunk) break;
    // The prompt names the source, so a word from its title would give the gap away.
    if (wordPattern(term).test(passage.title)) continue;
    const sentence = sentences.find(s => !usedSentences.has(s) && wordPattern(term).test(s));
    if (!sentence) continue;
    const distractors = terms.filter(t => t !== term && !wordPattern(t).test(sentence) && !t.includes(term) && !term.includes(t)).slice(0, 3);
    if (distractors.length < 3) continue;
    usedSentences.add(sentence);
    const options = [term, ...distractors].sort((a, b) => fnv(a + sentence) - fnv(b + sentence));
    drafts.push({
      format: 'mcq',
      prompt: `From "${passage.title}": which word completes the sentence? "${sentence.replace(wordPattern(term), '____')}"`,
      options,
      answerKey: { correct: options.indexOf(term), explanation: `The passage says: "${sentence}"`, generator: 'offline' },
      difficulty: arena.offlineQuickDifficulty,
      storyPoints: arena.quickStoryPoints,
    });
  }

  if (sentences.length >= 2) {
    const opening = sentences[0].split(' ').slice(0, 9).join(' ');
    // The rubric is the opening sentence plus the two that use the most key words.
    const top = new Set(terms.slice(0, 8));
    const density = (s: string) => tokenize(s).filter(t => top.has(t)).length;
    const rubric = [sentences[0], ...sentences.slice(1).sort((a, b) => density(b) - density(a)).slice(0, 2)];
    drafts.push({
      format: 'open',
      prompt: `From "${passage.title}": in your own words, what is the main argument of the passage that begins "${opening}…"? Give the reasoning, not only the conclusion.`,
      rubric,
      answerKey: { model_answer: sentences.slice(0, 3).join(' '), generator: 'offline' },
      difficulty: arena.explainDifficulty,
      storyPoints: arena.explainStoryPoints,
    });
  }
  return drafts;
}

// ---------- LLM writer ----------

const WRITE_SYSTEM = `You write practice questions for a study app from one passage a student captured.
The skill being practised is given. Return JSON:
{"quick":[{"type":"mcq"|"tf"|"numeric","prompt":"...","options":["..."],"answerIndex":0,"value":0,"unit":"...","explanation":"...","difficulty":2}],
 "explain":{"prompt":"...","rubric":["..."],"modelAnswer":"..."}}
Rules:
- quick: exactly ${arena.quickPerChunk} questions.
- "mcq": exactly 4 options, answerIndex is the 0-based correct option, distractors plausible.
- "tf": options exactly ["True","False"], answerIndex 0 or 1.
- "numeric": only when the passage gives the figures needed; value is the single correct number, unit its unit. No options.
- Test the passage's real ideas, not trivia such as names, dates or formatting. Every answer must be supported by the passage.
- explanation: one or two sentences on why the answer is right, grounded in the passage.
- difficulty: 1 (recall) to 5 (hard application).
- explain: one short-answer question asking the student to explain or apply the passage's most important idea in their own
  words. rubric lists 2 to 4 points a good answer must include. modelAnswer is 2 to 4 sentences.`;

const CHECK_SYSTEM = `You check practice questions against the passage they were written from. You are not shown the answer key.
For each question, answer it yourself from the passage alone and redo any arithmetic step by step.
Return JSON {"checks":[{"index":0,"answerIndex":null,"value":null,"grounded":true}]} with one entry per question:
- answerIndex: your 0-based choice for a question with options, else null.
- value: your number for a numeric question, else null.
- grounded: false if the passage does not support one clear answer, or, for a rubric question, if the rubric asks for
  points the passage does not make.`;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const clampDifficulty = (value: unknown) => Math.min(5, Math.max(1, Math.round(Number(value)) || 2));

function sanitizeQuick(raw: any): Draft | null {
  const prompt = text(raw?.prompt);
  const explanation = text(raw?.explanation);
  if (!prompt || !explanation) return null;
  const base = { prompt, difficulty: clampDifficulty(raw.difficulty), storyPoints: arena.quickStoryPoints };
  if (raw.type === 'numeric') {
    const value = Number(raw.value);
    if (raw.value === null || raw.value === undefined || !Number.isFinite(value)) return null;
    return { ...base, format: 'numeric', answerKey: { value, unit: text(raw.unit), explanation, generator: 'gemini' } };
  }
  const options = raw.type === 'tf' ? ['True', 'False'] : Array.isArray(raw.options) ? raw.options.map(text) : [];
  const correct = Number(raw.answerIndex);
  if (raw.type !== 'tf' && raw.type !== 'mcq') return null;
  if (raw.type === 'mcq' && options.length !== 4) return null;
  if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) return null;
  return { ...base, format: 'mcq', options, answerKey: { correct, explanation, generator: 'gemini' } };
}

function sanitizeExplain(raw: any): Draft | null {
  const prompt = text(raw?.prompt);
  const rubric = Array.isArray(raw?.rubric) ? raw.rubric.map(text).filter(Boolean).slice(0, 4) : [];
  if (!prompt || rubric.length < 2) return null;
  return {
    format: 'open', prompt, rubric, answerKey: { model_answer: text(raw.modelAnswer), generator: 'gemini' },
    difficulty: arena.explainDifficulty, storyPoints: arena.explainStoryPoints,
  };
}

// A question must hold together before anything else looks at it.
export function structurallySound(draft: Draft): boolean {
  if (!draft.prompt) return false;
  if (draft.format === 'mcq') {
    const options = draft.options ?? [];
    const correct = draft.answerKey.correct as number;
    return options.length >= 2 && options.every(Boolean) && new Set(options.map(o => o.toLowerCase())).size === options.length
      && Number.isInteger(correct) && correct >= 0 && correct < options.length;
  }
  if (draft.format === 'numeric') return Number.isFinite(draft.answerKey.value as number);
  return (draft.rubric ?? []).length >= 2;
}

export function withinTolerance(key: { value: number; tolerance_abs?: number }, value: number): boolean {
  const allowed = key.tolerance_abs ?? Math.abs(key.value) * config.scoring.numericTolerance;
  return Math.abs(value - key.value) <= allowed + 1e-9;
}

// The quality guard: a second pass answers each question blind and redoes the
// arithmetic. A question is kept only if that answer agrees with its key. If the
// check itself fails, nothing is kept, because nothing was verified.
export async function selfCheck(drafts: Draft[], passageText: string, chat: Chat): Promise<Draft[]> {
  const sound = drafts.filter(structurallySound);
  if (!sound.length) return [];
  const res = await chat<{ checks?: { index?: number; answerIndex?: number | null; value?: number | null; grounded?: boolean }[] }>({
    system: CHECK_SYSTEM,
    user: JSON.stringify({
      passage: passageText,
      questions: sound.map((d, index) => ({ index, prompt: d.prompt, ...(d.options ? { options: d.options } : {}), ...(d.rubric ? { rubric: d.rubric } : {}) })),
    }),
  });
  const checks = Array.isArray(res.checks) ? res.checks : [];
  return sound.filter((draft, index) => {
    const check = checks.find(c => c?.index === index);
    if (!check || check.grounded !== true) return false;
    if (draft.format === 'mcq') return check.answerIndex === draft.answerKey.correct;
    if (draft.format === 'numeric') return typeof check.value === 'number' && withinTolerance(draft.answerKey as { value: number }, check.value);
    return true;
  });
}

async function llmDrafts(passage: Passage, chat: Chat): Promise<Draft[]> {
  const res = await chat<{ quick?: unknown[]; explain?: unknown }>({
    system: WRITE_SYSTEM,
    user: JSON.stringify({ skill: passage.skillName, source: passage.title, passage: passage.text }),
  });
  const quick = (Array.isArray(res.quick) ? res.quick : []).map(sanitizeQuick).filter((d): d is Draft => d !== null).slice(0, arena.quickPerChunk);
  const explain = sanitizeExplain(res.explain);
  return selfCheck([...quick, ...(explain ? [explain] : [])], passage.text, chat);
}

// Questions come from the LLM when it is available and pass the guard. Otherwise
// the offline writer is used, so the arena never depends on a key.
export async function draftQuestions(passage: Passage, chat: Chat | null): Promise<Draft[]> {
  if (chat) {
    try {
      const drafts = await llmDrafts(passage, chat);
      if (drafts.length) return drafts;
    } catch (err) {
      console.warn('Question writing fell back to the offline writer:', (err as Error).message);
    }
  }
  return offlineDrafts(passage).filter(structurallySound);
}

// ---------- storage ----------

// Passages a student can be tested on: their own and their professor's, long enough,
// and aligned to a skill. The passage's strongest skill is the one its questions count towards.
export function testableChunks(db: DB, userId: number, sourceId?: number) {
  return db.prepare(`
    SELECT c.id AS chunkId, c.source_id AS sourceId, c.lake, c.ord, c.text, s.title, s.captured_at AS capturedAt,
           (SELECT t.skill_id FROM chunk_skill_tags t WHERE t.chunk_id = c.id ORDER BY t.relevance DESC, t.skill_id LIMIT 1) AS skillId
    FROM chunks c JOIN sources s ON s.id = c.source_id
    WHERE ((c.user_id = @userId AND c.lake = 'personal' AND NOT ${COPY_OF_READABLE}) OR (c.lake = 'professor' AND s.review_status != 'rejected'))
      AND length(c.text) >= @minChars
      AND (@sourceId IS NULL OR c.source_id = @sourceId)
      AND EXISTS (SELECT 1 FROM chunk_skill_tags t WHERE t.chunk_id = c.id AND t.relevance >= @threshold)
    ORDER BY s.captured_at DESC, s.id DESC, c.ord`).all({
    userId, sourceId: sourceId ?? null, minChars: arena.minChunkChars, threshold: config.lake.alignmentThreshold,
  }) as { chunkId: number; sourceId: number; lake: 'personal' | 'professor'; ord: number; text: string; title: string; capturedAt: string; skillId: string }[];
}

export function chunkQuestions(db: DB, userId: number, chunkId: number) {
  return db.prepare(`SELECT * FROM questions WHERE user_id = ? AND layer = 'personal' AND source_chunk_id = ? ORDER BY id`).all(userId, chunkId) as QuestionRow[];
}

const inFlight = new Map<string, Promise<QuestionRow[]>>();

// Writes a passage's questions once. They are the student's own: layer personal,
// marked needs_review and created by AI, so they never appear in the shared bank.
export function ensureChunkQuestions(db: DB, userId: number, chunkId: number, chat: Chat | null = llmConfigured() ? chatJSON : null): Promise<QuestionRow[]> {
  const existing = chunkQuestions(db, userId, chunkId);
  if (existing.length) return Promise.resolve(existing);
  const key = `${userId}:${chunkId}`;
  const running = inFlight.get(key);
  if (running) return running;

  const work = (async () => {
    const chunk = testableChunks(db, userId).find(c => c.chunkId === chunkId);
    if (!chunk) return [];
    const skill = db.prepare('SELECT name, keywords FROM skills WHERE id = ?').get(chunk.skillId) as { name: string; keywords: string };
    const drafts = await draftQuestions({ text: chunk.text, title: chunk.title, skillName: skill.name, skillKeywords: JSON.parse(skill.keywords) }, chat);
    const insert = db.prepare(`
      INSERT INTO questions (user_id, skill_id, case_type, difficulty, story_points, format, prompt, options, answer_key, rubric, layer, source_chunk_id, review_status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'personal', ?, 'needs_review', 'ai')`);
    const rating = db.prepare('INSERT INTO question_ratings (user_id, question_id, rating) VALUES (?, ?, ?)');
    db.transaction(() => {
      for (const d of drafts) {
        const { lastInsertRowid } = insert.run(userId, chunk.skillId, chunk.skillId, d.difficulty, d.storyPoints, d.format, d.prompt,
          d.options ? JSON.stringify(d.options) : null, JSON.stringify(d.answerKey), d.rubric ? JSON.stringify(d.rubric) : null, chunkId);
        rating.run(userId, lastInsertRowid, questionStartRating(d.difficulty));
      }
    })();
    return chunkQuestions(db, userId, chunkId);
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, work);
  return work;
}
