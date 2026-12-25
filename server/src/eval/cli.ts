import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '@comeunity/shared';
import { PROMPT_VERSION } from '../ask';
import { openDb } from '../db';
import { contentHash } from '../lake/cache';
import { reembed } from '../lake/reembed';
import { chatModel, getEmbedder, llmConfigured, type Embedder } from '../llm';
import { backupEmbedder } from '../lake/backup';
import { seedAll } from '../seed/seed';
import { loadCoursePack } from './pack';
import { METRICS, runCase, summarise, type CaseResult, type EvalCase, type Summary } from './ask';

// `npm run eval:ask` answers every case in eval/ask-cases.json against a fresh
// in-memory seed (never the dev database), prints the scores next to the last run
// of the same mode, and saves the run to eval/runs/.
//   --offline       no model: local embeddings and the quoted answer
//   --backup        the main embedding model switched off, so search uses the backup
//                   model on this machine (backup.model); the chat model still writes
//   --no-memory     every question asked as a new topic, to see what follow-up memory adds
//   --only a,b      just these case ids
//   --label "text"  a note saved with the run, such as what changed
const here = dirname(fileURLToPath(import.meta.url));
const EVAL_DIR = join(here, '../../eval');
const RUNS = join(EVAL_DIR, 'runs');
// Live embeddings of the seeded passages, kept between runs (not committed), so a run
// only sends the questions themselves to the embedding model.
const VECTORS = join(RUNS, 'lake-vectors.json');

const args = process.argv.slice(2);
const option = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const offline = args.includes('--offline');
const backupOnly = args.includes('--backup');
const memory = !args.includes('--no-memory');
const only = option('--only')?.split(',');
const label = option('--label') ?? '';

const all = (JSON.parse(readFileSync(join(EVAL_DIR, 'ask-cases.json'), 'utf8')) as { cases: EvalCase[] }).cases;
const cases = only ? all.filter(c => only.includes(c.id)) : all;
if (!cases.length) throw new Error(`No case matches ${only?.join(', ')}`);

// The seed is built offline, so no passage is sent to the model for tagging, which
// Ask does not use. In a live run the passages are then embedded with the live model.
const keys = { NVIDIA_API_KEY: process.env.NVIDIA_API_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY };
delete process.env.NVIDIA_API_KEY;
delete process.env.GEMINI_API_KEY;
const db = openDb(':memory:');
await seedAll(db, { cachePath: null, admin: false });
await loadCoursePack(db);
if (!offline) Object.assign(process.env, Object.fromEntries(Object.entries(keys).filter(([, v]) => v)));
const mode = `${!llmConfigured() ? 'offline' : backupOnly ? 'backup' : 'live'}${memory ? '' : '-no-memory'}`;
// The backup run never needs the main embedding model, so it is not asked to embed the lake.
const switchedOff: Embedder = { model: 'main model switched off', live: true, embed: async () => { throw new Error('switched off by --backup'); } };
if (mode.startsWith('live')) {
  const embedder = getEmbedder();
  // { content hash: { model, vector as base64 } }
  const kept: Record<string, { model: string; vector: string }> = existsSync(VECTORS) ? JSON.parse(readFileSync(VECTORS, 'utf8')) : {};
  const reuse = db.prepare('UPDATE chunks SET embedding = ?, embed_model = ? WHERE id = ?');
  for (const c of db.prepare('SELECT id, content_hash AS hash FROM chunks').all() as { id: number; hash: string }[]) {
    const hit = kept[c.hash];
    if (hit?.model === embedder.model) reuse.run(Buffer.from(hit.vector, 'base64'), embedder.model, c.id);
  }
  const { updated } = await reembed(db, embedder);
  if (updated) {
    for (const c of db.prepare('SELECT content_hash AS hash, embedding FROM chunks').all() as { hash: string; embedding: Buffer }[]) {
      kept[c.hash] = { model: embedder.model, vector: c.embedding.toString('base64') };
    }
    mkdirSync(RUNS, { recursive: true });
    writeFileSync(VECTORS, JSON.stringify(kept));
  }
}

const embedModel = mode.startsWith('backup') ? backupEmbedder()?.model ?? 'no backup model' : getEmbedder().model;
const model = mode.startsWith('offline') ? null : chatModel(true);
console.log(`Ask eval · ${cases.length} cases · ${mode} · prompt ${PROMPT_VERSION} · ${model ?? 'no chat model'} · ${embedModel}\n`);

const results: CaseResult[] = [];
for (const c of cases) {
  // A question that fails outright, such as an embedding timeout, is scored as a failure
  // with nothing retrieved or cited, so one bad call does not end the run.
  const result: CaseResult = await runCase(db, config.users.demoUserId, c, mode.startsWith('backup') ? { embedder: switchedOff } : {}, memory).catch((err: Error) => ({
    id: c.id, category: c.category, question: c.turns.at(-1)!, answer: '', answeredBy: 'error', sent: [], cited: [],
    retrievalRecall: c.expect.notCovered ? null : 0, citationRecall: c.expect.notCovered ? null : 0, citationPrecision: null,
    mentions: c.expect.notCovered ? null : 0, missedMentions: [], passed: false, error: `Ask failed: ${err.message}`, promptChars: 0, ms: 0, searchedWith: '',
  }));
  results.push(result);
  console.log(`${result.passed ? 'pass' : 'FAIL'}  ${c.id.padEnd(20)} ${result.answeredBy.padEnd(8)} ${(result.ms / 1000).toFixed(1)}s`);
}

const pct = (v: number | null) => (v === null ? '   –' : `${Math.round(v * 100)}%`.padStart(4));
const failed = results.filter(r => !r.passed);
if (failed.length) {
  console.log('\nWhat failed');
  for (const r of failed) {
    const c = cases.find(x => x.id === r.id)!;
    const expected = c.expect.sources ?? [];
    const allowed = new Set([...expected, ...(c.expect.also ?? [])]);
    const notes = [
      c.expect.notCovered && r.answeredBy !== 'error' && `answered (${r.answeredBy}) a question the lakes do not cover, citing ${r.cited.join(', ')}`,
      !c.expect.notCovered && r.answeredBy === 'none' && 'gave no answer',
      r.answeredBy === 'error' && 'the question could not be asked',
      ...expected.filter(s => !r.sent.includes(s)).map(s => `not retrieved: ${s}`),
      ...expected.filter(s => r.sent.includes(s) && !r.cited.includes(s)).map(s => `retrieved but not cited: ${s}`),
      ...r.cited.filter(s => !c.expect.notCovered && !allowed.has(s)).map(s => `cited, not expected: ${s}`),
      ...r.missedMentions.map(g => `does not mention ${g.map(p => `"${p}"`).join(' or ')}`),
      r.error && `note: ${r.error}`,
    ].filter(Boolean);
    console.log(`\n  ${r.id} · ${r.question}\n${notes.map(n => `    - ${n}`).join('\n')}`);
    if (r.answer && !c.expect.notCovered) console.log(`    answer: ${r.answer.slice(0, 300)}${r.answer.length > 300 ? '…' : ''}`);
  }
}

const summary = summarise(results);
mkdirSync(RUNS, { recursive: true });
const previous = readdirSync(RUNS).filter(f => /-(live|offline|backup)(-no-memory)?\.json$/.test(f)).sort().reverse()
  .map(f => JSON.parse(readFileSync(join(RUNS, f), 'utf8')) as { mode: string; label: string; at: string; promptVersion: string; summary: Summary[]; cases: string[]; errors?: number })
  // A run where questions could not be asked is no baseline.
  .find(run => run.mode === mode && !run.errors && run.cases.join() === cases.map(c => c.id).join());

const delta = (now: number | null, before: number | null | undefined) =>
  now === null || before === null || before === undefined ? '' : ` (${now >= before ? '+' : ''}${Math.round((now - before) * 100)})`;
console.log(`\n${'category'.padEnd(12)} ${'passed'.padEnd(12)} ${['retrieved', 'cited', 'precision', 'mentions'].map(h => h.padEnd(14)).join('')}`);
for (const row of summary) {
  const before = previous?.summary.find(s => s.group === row.group);
  const passed = `${row.passed}/${row.cases}${before ? ` (${row.passed - before.passed >= 0 ? '+' : ''}${row.passed - before.passed})` : ''}`;
  console.log(`${row.group.padEnd(12)} ${passed.padEnd(12)} ${METRICS.map(m => `${pct(row[m])}${delta(row[m], before?.[m])}`.padEnd(14)).join('')}`);
}
const asked = results.filter(r => r.answeredBy !== 'error');
const avg = (key: 'ms' | 'promptChars') => Math.round(asked.reduce((a, r) => a + r[key], 0) / Math.max(asked.length, 1));
const errors = results.length - asked.length;
const fellBack = asked.filter(r => r.searchedWith !== embedModel).length;
// Questions where a chat call was refused or timed out (busy, rate-limited), so the answer
// may be worse than Ask's best.
const strained = asked.filter(r => r.error && /failed: (429|5\d\d)|timed out|aborted/i.test(r.error)).length;
if (fellBack) console.log(`\n${fellBack} of ${results.length} questions were searched by shared words because ${embedModel} could not be reached, so this run understates Ask.`);
if (strained) console.log(`\n${strained} of ${results.length} questions hit a busy or rate-limited model, so this run understates Ask. Wait a few minutes before running again.`);
if (errors) console.log(`\n${errors} of ${results.length} questions could not be asked, so this run understates Ask. Run it again when the provider is steady.`);
console.log(`\nAverage ${(avg('ms') / 1000).toFixed(1)}s and ${avg('promptChars').toLocaleString('en-US')} prompt characters per question.`);
console.log(previous ? `Compared with ${previous.at}${previous.label ? ` (${previous.label})` : ''}, prompt ${previous.promptVersion}.` : 'No earlier run of this mode and case list to compare with.');

const at = new Date().toISOString();
writeFileSync(join(RUNS, `${at.replace(/[:.]/g, '-')}-${mode}.json`), `${JSON.stringify({
  at, label, mode, errors: errors + fellBack + strained, promptVersion: PROMPT_VERSION, chatModel: model, embedModel, cases: cases.map(c => c.id), summary, results,
}, null, 1)}\n`);
db.close();
