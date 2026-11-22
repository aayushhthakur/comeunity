import Database from 'better-sqlite3';
import { DEFAULT_DB_PATH } from '../db';

// `npm run eval:trace` shows what one answer in the dev database was prepared from:
// every passage retrieval returned, its score, and whether it was sent and cited.
// Pass an ask id, or nothing for the latest. Opens the database read-only.
const db = new Database(DEFAULT_DB_PATH, { readonly: true, fileMustExist: true });
const id = process.argv[2] ? Number(process.argv[2]) : (db.prepare('SELECT MAX(ask_id) AS id FROM ask_contexts').get() as { id: number | null }).id;
const row = id ? db.prepare(`
  SELECT a.id, a.question, a.answer, a.answered_by AS answeredBy, a.asked_at AS askedAt, x.*
  FROM asks a JOIN ask_contexts x ON x.ask_id = a.id WHERE a.id = ?`).get(id) as any : null;
if (!row) {
  console.log(id ? `Ask ${id} has no context logged. Only questions asked after logging began have one.` : 'No question has been logged yet.');
  process.exit(id ? 1 : 0);
}
const title = db.prepare('SELECT title FROM sources WHERE id = ?');
console.log(`Ask ${row.id} · ${row.askedAt}\nQ: ${row.question}\nA (${row.answeredBy}): ${row.answer}\n`);
console.log(`prompt ${row.prompt_version} · ${row.chat_model ?? 'no chat model'} · ${row.embed_model} · ${row.prompt_chars.toLocaleString('en-US')} prompt characters`);
const earlier = JSON.parse(row.earlier ?? '[]') as number[];
if (earlier.length) console.log(`read as a follow-up to ask${earlier.length > 1 ? 's' : ''} ${earlier.join(', ')}`);
if (row.rewritten) console.log(`answered as: ${row.rewritten}`);
if (row.kind) console.log(`kind of question: ${row.kind}`);
if (row.searches && row.searches !== '[]') console.log(`searches: ${(JSON.parse(row.searches) as string[]).map(q => `"${q}"`).join(' · ')}`);
console.log(`retrieval ${row.retrieve_ms} ms · answer ${row.answer_ms} ms${row.error ? `\nmodel error: ${row.error}` : ''}\n`);
console.log('  #  score  lake       sent  cited  source');
(JSON.parse(row.passages) as { sourceId: number; lake: string; score: number; sent: boolean; cited: boolean }[]).forEach((p, i) => {
  const name = (title.get(p.sourceId) as { title: string } | undefined)?.title ?? `source ${p.sourceId} (deleted)`;
  console.log(`${String(i + 1).padStart(3)}  ${p.score.toFixed(3)}  ${p.lake.padEnd(9)}  ${p.sent ? 'yes ' : ' -  '}  ${p.cited ? 'yes  ' : ' -   '}  ${name}`);
});
