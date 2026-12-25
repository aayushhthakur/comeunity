import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { config } from '@comeunity/shared';
import { pickPassages } from '../ask';
import { openDb } from '../db';
import { getEmbedder, localEmbedder } from '../llm';
import { backupEmbedder } from '../lake/backup';
import { retrieve, type RetrievalHit } from '../lake/retrieve';

// `npm run eval:search -- --db <file> --cases <file>` tests search alone on a real
// database: does what is sent to the writer hold the facts that answer each question? It
// reads a temporary copy, uses only the backup model on this machine and calls no AI, so
// the AI step that splits a question into searches is not tested: a case lists its searches.
// --live searches with the main model instead, which sends it the questions (never the
// documents): the database must already hold its vectors, and the key must be set.
// --per-source 3,6 and --context 0,1600 try every combination of those settings.
// Cases stay out of the repo when they quote someone's own material.
export interface SearchCase {
  id: string;
  group: string;
  user: number;
  searches: string[];
  // Every one must be met: all its facts (regular expressions) appear in what is sent from
  // one of its sources, by source id.
  needs: { sources: number[]; facts: string[] }[];
}

const { values } = parseArgs({ options: {
  db: { type: 'string' }, cases: { type: 'string' }, 'per-source': { type: 'string' }, context: { type: 'string' }, verbose: { type: 'boolean' }, live: { type: 'boolean' },
} });
if (!values.db || !values.cases) throw new Error('Usage: npm run eval:search -- --db <file> --cases <file> [--per-source 3,6] [--context 0,1600] [--live] [--verbose]');
const from = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);
const numbers = (list: string | undefined, fallback: number) => (list ? list.split(',').map(Number) : [fallback]);
const cases = JSON.parse(readFileSync(from(values.cases), 'utf8')) as SearchCase[];
const backup = backupEmbedder();
if (!backup) throw new Error('This test needs the backup model: unset BACKUP_EMBEDDINGS.');
const main = getEmbedder();
if (values.live && !main.live) throw new Error('--live needs NVIDIA_API_KEY or GEMINI_API_KEY.');
const searchBy = values.live ? main : backup;
const floor = values.live ? config.ask.minScore : config.ask.backupMinScore;

const folder = mkdtempSync(join(tmpdir(), 'eval-search-'));
try {
  for (const end of ['', '-wal']) {
    try { copyFileSync(from(values.db) + end, join(folder, `copy.db${end}`)); } catch (err) { if (!end) throw err; }
  }
  const db = openDb(join(folder, 'copy.db'));
  const groups = [...new Set(cases.map(c => c.group))];
  for (const contextChars of numbers(values.context, config.ask.contextChars)) {
    const lists: RetrievalHit[][][] = [];
    for (const c of cases) {
      lists.push(await Promise.all(c.searches.map(query => retrieve(db, {
        userId: c.user, owners: ['system', 'professor', 'student'], query, embedder: values.live ? main : localEmbedder, backup, contextChars,
        limit: config.ask.passages * config.ask.candidatesPerSlot,
      }))));
    }
    const other = lists.flat(2).find(h => h.scoredBy !== searchBy.model);
    if (other) throw new Error(`A search used ${other.scoredBy}, not ${searchBy.model}: some passages lack its vectors, or it could not be reached.`);
    for (const perSource of numbers(values['per-source'], config.ask.maxPerSource)) {
      let chars = 0;
      const results = cases.map((c, i) => {
        const sent = pickPassages(lists[i].map(l => l.filter(h => h.score >= floor)), config.ask.passages, perSource);
        const textOf = (h: (typeof sent)[number]) => (h.context ?? h.text).replace(/\s+/g, ' ');
        chars += sent.reduce((n, h) => n + textOf(h).length, 0);
        const found = c.needs.map(need => {
          const texts = sent.filter(h => need.sources.includes(h.sourceId)).map(textOf);
          return { document: texts.length > 0, facts: need.facts.every(f => texts.some(t => new RegExp(f, 'u').test(t))) };
        });
        return { c, sent, document: found.every(f => f.document), facts: found.every(f => f.facts) };
      });
      console.log(`\n${searchBy.model}, context ${contextChars}, ${perSource} per document: ${Math.round(chars / cases.length)} characters sent per question`);
      for (const group of groups) {
        const of = results.filter(r => r.c.group === group);
        const missed = of.filter(r => !r.facts).map(r => r.c.id).join(', ');
        console.log(`  ${group}: right document ${of.filter(r => r.document).length}/${of.length}, facts sent ${of.filter(r => r.facts).length}/${of.length}${missed && `, missed ${missed}`}`);
      }
      if (values.verbose) for (const r of results.filter(x => !x.facts)) {
        console.log(`    ${r.c.id}: ${r.sent.map(h => `[${h.sourceId}] ${h.section ?? '-'} ${h.score.toFixed(2)}`).join(' | ')}`);
      }
    }
  }
  db.close();
} finally {
  rmSync(folder, { recursive: true, force: true });
}
