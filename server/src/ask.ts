import { config } from '@comeunity/shared';
import type { DB } from './db';
import { sentencesOf, type Chat } from './arena/generate';
import { now } from './clock';
import { chatJSON, chatModel, getEmbedder, llmConfigured, localEmbedder, tokenize, type Embedder } from './llm';
import { retrieve, type RetrievalHit } from './lake/retrieve';
import { matchCitedSources } from './sprint/match';

export interface Citation {
  n: number; sourceId: number; title: string; lake: RetrievalHit['lake']; quote: string;
  // The passage the answer drew on, so the student can read more than the one quoted line.
  passage?: string;
  // Whose material it is (the professor's name, for the professor lake) and where the original is, if it has a link.
  owner?: string | null;
  url?: string | null;
}
export interface AskResult {
  id: number; question: string; answer: string; answeredBy: 'gemini' | 'offline' | 'none';
  citations: Citation[]; cards: { cardId: number; title: string; moved: boolean }[]; askedAt: string;
}

const clip = (text: string) => (text.length > config.ask.quoteChars ? `${text.slice(0, config.ask.quoteChars).trimEnd()}…` : text);
const NOTHING = 'Nothing in the core curriculum, your professor\'s material or your own notes covers that yet. Try other words, or capture something on it.';

// Words that say nothing about what a question is about.
const FILLER = new Set(`about above after again all also any been before being below between both but can could did do does doing down each few
get give had he her here him his how i if into just know like make many me more most much my need no not now only one other our out over should
so some such tell than their them then there these they thing those through too under up use very want we what when where which while who whom
why would`.split(/\s+/));
const stem = (word: string) => word.replace(/(ing|ies|ed|es|e|y)$/, '');
const terms = (text: string) => new Set(tokenize(text).filter(w => w.length > 2 && !FILLER.has(w)).map(stem));

// Without the LLM the answer is extractive: the sentences that share the most
// words with the question, one per source. A sentence sharing too few is not used,
// so a question the lakes do not cover gets no answer and moves no card.
export function offlineAnswer(question: string, hits: RetrievalHit[]) {
  const asked = terms(question);
  const needed = Math.min(config.ask.offlineMinShared, asked.size);
  const ranked = hits
    .flatMap(hit => sentencesOf(hit.text).map(sentence => ({ hit, sentence, shared: [...terms(sentence)].filter(w => asked.has(w)).length })))
    .filter(c => needed > 0 && c.shared >= needed)
    .sort((a, b) => b.shared - a.shared || b.hit.score - a.hit.score || a.hit.chunkId - b.hit.chunkId);
  const picked: typeof ranked = [];
  for (const candidate of ranked) {
    if (picked.length >= config.ask.offlineCitations) break;
    // A weaker sentence than the best one found only pads the answer.
    if (candidate.shared < ranked[0].shared - 1) break;
    if (!picked.some(p => p.hit.sourceId === candidate.hit.sourceId)) picked.push(candidate);
  }
  return {
    answer: picked.map((p, i) => `${p.sentence} [${i + 1}]`).join(' '),
    cited: picked.map(p => ({ hit: p.hit, quote: p.sentence })),
  };
}

// A citation in an answer: [2], or several at once, [2, 3].
const MARKER = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

const RUN = /\[\d+(?:\s*,\s*\d+)*\](?:\s*\[\d+(?:\s*,\s*\d+)*\])*/g;

const ORIGIN: Record<RetrievalHit['lake'], string> = { generic: 'core curriculum', professor: "professor's course material", personal: "student's own notes" };

// Logged with every answer. Change it whenever the prompt changes, so the evaluation
// runs and the logs show which prompt an answer came from.
export const PROMPT_VERSION = 'ask-v1';

export function askPrompt(question: string, hits: RetrievalHit[]) {
  return {
    system: `You answer an MBA student's question using only the numbered passages given. Write 2 to 5 plain sentences.
After each claim, put the number of the passage it came from in square brackets, like [2]. A claim from two passages gets both, like [2][3]. Each passage is marked with where it is from. When a passage from the professor's course material bears on the question, say what it adds and cite it, alongside the other passages. If the passages do not answer the question, return an empty answer.
Return JSON: { "answer": string, "citations": [{ "passage": number, "quote": string }] }. Each quote is one short sentence copied exactly from that passage.`,
    user: `Question: ${question}\n\n${hits.map((h, i) => `[${i + 1}] (${ORIGIN[h.lake]}) ${h.text}`).join('\n\n')}`,
  };
}

async function llmAnswer(question: string, hits: RetrievalHit[], chat: Chat) {
  const out = await chat<{ answer?: string; citations?: { passage?: number; quote?: string }[] }>({ ...askPrompt(question, hits), fast: true });
  const answer = typeof out.answer === 'string' ? out.answer.trim() : '';
  const quotes = new Map((out.citations ?? []).map(c => [Number(c.passage), typeof c.quote === 'string' ? c.quote.trim() : '']));
  // Every passage the answer points at is listed, whether or not the model also listed it:
  // first the numbers in the answer, in order, then any the model listed without using.
  const used = [...answer.matchAll(MARKER)].flatMap(m => m[1].split(',').map(Number));
  // Passage numbers are renumbered in the order the answer cites them, one per source.
  const cited: { hit: RetrievalHit; quote: string }[] = [];
  const renumber = new Map<number, number>();
  for (const passage of [...used, ...quotes.keys()]) {
    const hit = hits[passage - 1];
    if (!hit || renumber.has(passage)) continue;
    const same = cited.findIndex(x => x.hit.sourceId === hit.sourceId);
    if (same >= 0) { renumber.set(passage, same + 1); continue; }
    // A quote the passage does not contain is replaced by the passage's opening.
    const quote = quotes.get(passage);
    cited.push({ hit, quote: quote && hit.text.includes(quote) ? quote : (sentencesOf(hit.text)[0] ?? hit.text) });
    renumber.set(passage, cited.length);
  }
  // Markers that sit together become one, so two passages of one source read [1], not [1][1].
  const merged = answer.replace(RUN, run => {
    const kept = [...new Set((run.match(/\d+/g) ?? []).map(n => renumber.get(Number(n))).filter((n): n is number => n !== undefined))].sort((x, y) => x - y);
    return kept.length ? `[${kept.join(', ')}]` : '';
  });
  return { answer: merged.replace(/\s+([.,;])/g, '$1').trim(), cited };
}

// The only way a student reaches the generic and professor lakes: ask, and get an
// answer that names its sources and quotes a line of each. What the answer cites
// counts as consumed, and can move a sprint card to Ready to verify.
export async function ask(
  db: DB, userId: number, question: string,
  deps: { embedder?: Embedder; chat?: Chat | null } = {},
): Promise<AskResult> {
  const embedder = deps.embedder ?? getEmbedder();
  const chat = deps.chat === undefined ? (llmConfigured() ? chatJSON : null) : deps.chat;
  const started = Date.now();
  const search = (by: Embedder) => retrieve(db, {
    userId, owners: ['system', 'professor', 'student'], query: question, embedder: by,
    limit: chat ? config.ask.passages : config.ask.offlineCandidates,
  });
  // When the embedding model cannot be reached, passages are matched to the question
  // by the words they share instead, so the student still gets an answer.
  const notes: string[] = [];
  let searchedWith = embedder;
  let found: RetrievalHit[];
  try {
    found = await search(embedder);
  } catch (err) {
    if (!embedder.live) throw err;
    notes.push(`Searched by shared words: ${(err as Error).message}`);
    searchedWith = localEmbedder;
    found = await search(localEmbedder);
  }
  // The offline embedder matches shared words, not meaning, so its score is no floor.
  const hits = searchedWith.live ? found.filter(h => h.score >= config.ask.minScore) : found;
  const retrieved = Date.now();

  let answeredBy: AskResult['answeredBy'] = 'none';
  let result = { answer: '', cited: [] as { hit: RetrievalHit; quote: string }[] };
  const prompted = hits.length && chat;
  if (prompted) {
    try {
      result = await llmAnswer(question, hits, chat);
      if (result.answer && result.cited.length) answeredBy = 'gemini';
      else notes.push(result.answer ? 'The answer cited no passage.' : 'The model returned an empty answer.');
    } catch (err) {
      // Fall through to the offline answer.
      notes.push((err as Error).message);
    }
  }
  const answered = Date.now();
  if (hits.length && answeredBy === 'none') {
    result = offlineAnswer(question, hits);
    if (result.cited.length) answeredBy = 'offline';
  }
  if (answeredBy === 'none') result = { answer: NOTHING, cited: [] };

  const citations: Citation[] = result.cited.map((c, i) => ({ n: i + 1, sourceId: c.hit.sourceId, title: c.hit.sourceTitle, lake: c.hit.lake, quote: clip(c.quote), passage: c.hit.text }));
  const askedAt = now(db, userId).toISOString();
  const sourceIds = [...new Set(citations.map(c => c.sourceId))];
  const cardTitle = db.prepare('SELECT title FROM sprint_cards WHERE id = ?');

  return db.transaction(() => {
    const read = db.prepare('INSERT OR REPLACE INTO source_reads (user_id, source_id, read_at) VALUES (?, ?, ?)');
    for (const id of sourceIds) read.run(userId, id, askedAt);
    const cards = matchCitedSources(db, userId, sourceIds)
      .map(m => ({ cardId: m.cardId, moved: m.moved, title: (cardTitle.get(m.cardId) as { title: string }).title }));
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO asks (user_id, question, answer, citations, cards, answered_by, asked_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(userId, question, result.answer, JSON.stringify(citations), JSON.stringify(cards), answeredBy, askedAt);
    const sent = new Set(hits.map(h => h.chunkId));
    const cited = new Set(result.cited.map(c => c.hit.chunkId));
    const prompt = prompted ? askPrompt(question, hits) : null;
    db.prepare(`
      INSERT INTO ask_contexts (ask_id, user_id, prompt_version, chat_model, embed_model, passages, prompt_chars, retrieve_ms, answer_ms, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(lastInsertRowid, userId, PROMPT_VERSION, prompt ? chatModel(true) : null, searchedWith.model,
        JSON.stringify(found.map(h => ({ chunkId: h.chunkId, sourceId: h.sourceId, lake: h.lake, score: Math.round(h.score * 1000) / 1000, sent: sent.has(h.chunkId), cited: cited.has(h.chunkId) }))),
        prompt ? prompt.system.length + prompt.user.length : 0, retrieved - started, answered - retrieved, notes.join(' · ') || null);
    return { id: Number(lastInsertRowid), question, answer: result.answer, answeredBy, citations: withOrigin(db, citations), cards, askedAt };
  })();
}

// Whose each cited source is and where its original lives. Looked up when an answer is
// read, not stored with it, so a link added to a source later still shows.
function withOrigin(db: DB, citations: Citation[]): Citation[] {
  const origin = db.prepare(`
    SELECT s.url, CASE WHEN s.lake = 'professor' THEN u.name END AS owner
    FROM sources s JOIN users u ON u.id = s.user_id WHERE s.id = ?`);
  return citations.map(c => {
    const found = origin.get(c.sourceId) as { url: string | null; owner: string | null } | undefined;
    return { ...c, owner: found?.owner ?? null, url: found?.url && /^https?:\/\//i.test(found.url) ? found.url : null };
  });
}

export function askHistory(db: DB, userId: number): AskResult[] {
  return (db.prepare(`
    SELECT id, question, answer, citations, cards, answered_by AS answeredBy, asked_at AS askedAt
    FROM asks WHERE user_id = ? ORDER BY asked_at DESC, id DESC LIMIT ?`).all(userId, config.ask.historyLimit) as any[])
    .map(r => ({ ...r, citations: withOrigin(db, JSON.parse(r.citations)), cards: JSON.parse(r.cards) }));
}
