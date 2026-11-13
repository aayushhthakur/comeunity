import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { chatText, llmConfigured } from '../llm';
import { illustrate } from './image';

type Chat = typeof chatText;

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

// How long the article for a source should be: a share of the source's length,
// held between the shortest and longest article the feed shows.
export function summaryWords(sourceWords: number) {
  const { summaryMinWords, summaryMaxWords, summaryRatio } = config.feed;
  return Math.min(summaryMaxWords, Math.max(summaryMinWords, Math.round(sourceWords * summaryRatio)));
}

// A source that is already about article length is read as it is.
export const needsSummary = (body: string) => wordCount(body) > config.feed.summarySkipWords;

export const storedSummary = (db: DB, sourceId: number) =>
  (db.prepare('SELECT summary FROM source_summaries WHERE source_id = ?').get(sourceId) as { summary: string } | undefined)?.summary ?? null;

// The source in `count` consecutive parts of about equal length, each ending at a sentence end.
export function partsOf(body: string, count: number): string[] {
  const size = Math.ceil(body.length / count);
  const parts: string[] = [];
  let start = 0;
  while (start < body.length && parts.length < count) {
    let end = parts.length === count - 1 ? body.length : Math.min(body.length, start + size);
    const stop = body.slice(end).search(/[.!?\n]\s/);
    if (end < body.length) end = stop >= 0 && stop < size / 4 ? end + stop + 1 : end;
    parts.push(body.slice(start, end).trim());
    start = end;
  }
  return parts.filter(Boolean);
}

// Cuts a paragraph that ran long back to its last whole sentence inside the limit.
function trimmed(paragraph: string) {
  const all = paragraph.split(/\s+/);
  if (all.length <= config.feed.summaryParagraphMaxWords) return paragraph;
  const cut = all.slice(0, config.feed.summaryParagraphMaxWords).join(' ');
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > 0 ? cut.slice(0, end + 1) : `${cut}…`;
}

async function write(title: string, body: string, chat: Chat) {
  const source = body.slice(0, config.feed.summarySourceChars);
  const count = Math.round(summaryWords(wordCount(source)) / config.feed.summaryParagraphWords);
  const parts = partsOf(source, count);
  const paragraphs: string[] = [];
  const ask = Math.round(config.feed.summaryParagraphWords * config.feed.summaryParagraphAsk);
  // One paragraph at a time: asked for several at once, the free LLM endpoints stall.
  for (const [i, part] of parts.entries()) {
    const out = await chat({
      fast: true,
      system: `You are writing an article from a source an MBA student saved (a video transcript, an article or a document), so they can read the article in its place. The article has ${parts.length} paragraphs, one for each part of the source, and other writers have the other parts. You write paragraph ${i + 1} from part ${i + 1}.
Write one paragraph of 6 or 7 full sentences, between ${ask - 15} and ${ask + 15} words. Say what matters most in this part and keep the names, figures and examples that carry it. Correct obvious transcription slips in names.
Use only what the source says. Do not add facts, opinions or advice of your own. Do not mention the source, the transcript, the narrator, the part or the article itself.${i > 0 ? ' Do not open by introducing the subject again: the paragraphs before yours have done that.' : ''}
Reply with the paragraph only, in plain prose: no title, no heading, no bullet points, no markdown.`,
      user: `Title: ${title}\n\nPart ${i + 1} of ${parts.length} of the source:\n${part}`,
    });
    const paragraph = trimmed(out.replace(/\s*\n\s*/g, ' ').trim());
    if (paragraph) paragraphs.push(paragraph);
  }
  return paragraphs.join('\n\n');
}

// One request per source at a time: opening a capture while its article is
// still being written waits for that one instead of asking for a second.
const writing = new Map<number, Promise<string | null>>();

// The article for one of a student's captures, written on first need and kept.
// Null when there is none to show: the source is short, no LLM is set, or the
// LLM failed or wrote too little. The caller then shows the source's own text.
export function summarise(db: DB, userId: number, sourceId: number, chat: Chat = chatText, live = llmConfigured()): Promise<string | null> {
  const stored = storedSummary(db, sourceId);
  if (stored) return Promise.resolve(stored);
  const source = db.prepare(`SELECT title, body FROM sources WHERE id = ? AND user_id = ? AND lake = 'personal'`).get(sourceId, userId) as { title: string; body: string } | undefined;
  if (!source || !live || !needsSummary(source.body)) return Promise.resolve(null);
  const running = writing.get(sourceId);
  if (running) return running;

  const job = write(source.title, source.body, chat)
    .then(summary => {
      if (wordCount(summary) < config.feed.summaryMinWords * config.feed.summaryAcceptShare) return null;
      db.prepare('INSERT OR REPLACE INTO source_summaries (source_id, user_id, summary, written_by, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(sourceId, userId, summary, 'llm', new Date().toISOString());
      return summary;
    })
    .catch(err => { console.error(`Summary for source ${sourceId} failed: ${err instanceof Error ? err.message : err}`); return null; })
    .finally(() => writing.delete(sourceId));
  writing.set(sourceId, job);
  return job;
}

// Articles still to be written and lead photos still to be found, one at a time: the free LLM endpoints are slow
// and limit how often they can be called. A source is queued once per server run;
// opening it asks again.
let queue: Promise<unknown> = Promise.resolve();
const queued = new Set<number>();
export function summariseInBackground(db: DB, userId: number, sourceIds: number[]) {
  for (const id of sourceIds) {
    if (queued.has(id)) continue;
    queued.add(id);
    // The photo follows the article, so its search phrase can come from the article.
    queue = queue.then(() => summarise(db, userId, id)).then(() => illustrate(db, userId, id)).catch(() => null);
  }
}
