import { config } from '@comeunity/shared';
import type { DB } from '../db';
import type { Embedder } from '../llm';
import { IN_USE } from './record';
import { cosine } from './vector';

// A casebook case is stored as one document of plain "LABEL:" lines. Some blocks are written
// for the person playing the interviewer, and a student never sees those.
const LABELS = [
  'CASE-ID', 'TYPE', 'RIGOUR', 'INDUSTRY', 'FIRM', 'SOURCE', 'OPENING', 'FACTS', 'HIDDEN', 'CRUX TYPE', 'TRAPS', 'QUANT',
  'ASSUME-IF-ASKED', 'DEAD ENDS', 'GOOD ANSWER', 'INTERVIEWER-LED SCRIPT', 'PRESSURE POINTS', 'INTERVIEWER MOVES OBSERVED',
  'TRANSCRIPT PATH', 'SOURCE NOTE', 'DEBRIEF TAKEAWAYS',
] as const;
type Label = (typeof LABELS)[number];
const LINE = new RegExp(`^(${[...LABELS].sort((a, b) => b.length - a.length).join('|')})\\b[^:\\n]*:[ \\t]*(.*)$`);
// The title is the only thing that marks a case.
export const isCase = (title: string) => /^(Casebook CB-|Original practice case)/i.test(title);
// Notes on how to run a mock interview, not on business.
export const isInterviewerGuide = (title: string) => /^Case interviewer:/i.test(title);
// "Casebook CB-A16-015 — Otis Elevators" reads "Otis Elevators".
export const caseName = (title: string) => title.replace(/^Casebook CB-\S+\s*[—–-]\s*/i, '').replace(/^Original practice case\s*\S*\s*/i, '');

function blocks(body: string): Partial<Record<Label, string>> {
  const found: Partial<Record<Label, string[]>> = {};
  let current: Label | null = null;
  for (const line of body.split(/\r?\n/)) {
    const start = line.match(LINE);
    if (start) {
      current = start[1] as Label;
      (found[current] ??= []).push(start[2]);
    } else if (current && !/^\s*```/.test(line)) {
      found[current]!.push(line);
    }
  }
  return Object.fromEntries(Object.entries(found).map(([label, lines]) => [label, lines.join('\n').trim()]));
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text);

// What the case is about and what it teaches: its question, its answer and its lessons,
// without the pages of numbers in between.
export function caseEssence(body: string, max: number): string {
  const b = blocks(body);
  const parts = ([['The question', b.OPENING], ['How it was solved', b['GOOD ANSWER']], ['Lessons', b['DEBRIEF TAKEAWAYS']]] as const)
    .filter((p): p is readonly [typeof p[0], string] => Boolean(p[1]));
  return parts.map(([name, text]) => `${name}: ${cut(text, Math.floor(max / parts.length))}`).join('\n');
}

// A line quoted from a case, without the file's own labels ("OPENING (read verbatim):"). A
// line meant for the interviewer gives way to the first sentence of the case's question.
const LABEL_IN_QUOTE = new RegExp(`^.*\\b(?:${LABELS.join('|')})\\b[^:\\n]*:\\s*`);
export function caseQuote(quote: string, body: string): string {
  const plain = quote.replace(LABEL_IN_QUOTE, '').trim();
  if (plain && !/UNLOCKS|\bHIDDEN\b|DETAIL:|\b([Ii]nterviewer|[Cc]andidate|verbatim)\b|^\W*F\d+\b/.test(plain)) return plain;
  return (blocks(body).OPENING ?? '').replace(/\s+/g, ' ').match(/^.*?[.!?](?=\s|$)/)?.[0] ?? plain;
}

// "Profitability (cost side), FMCG (biscuits)": how close the case is to the student's situation.
export function caseSubject(body: string): string {
  const b = blocks(body);
  return [b.TYPE, b.INDUSTRY].filter(Boolean).map(t => t!.split('\n')[0]).join(', ');
}

// The same two lines, apart. Empty for a document that has none.
export function caseLines(body: string): { type: string; industry: string } {
  const b = blocks(body);
  return { type: b.TYPE?.split('\n')[0] ?? '', industry: b.INDUSTRY?.split('\n')[0] ?? '' };
}

const indent = (line: string) => line.length - line.trimStart().length;

// The facts, split into the ones a student starts with and the ones a candidate has to find.
// Each fact is "F3 [hidden]: …", often followed by an "UNLOCKS ON:" note to the interviewer,
// which can run over several lines, and a "DETAIL:" line with more of the fact.
function readFacts(text = '', hidden = ''): { given: string; found: string } {
  const named = new Set(hidden.match(/\bF\d+\b/g) ?? []);
  const given: string[] = [];
  const found: string[] = [];
  let to = given;
  let noteIndent: number | null = null;
  for (const line of text.split('\n')) {
    const fact = line.match(/^\s*(?:[-*•]\s*)?(F\d+)\b\s*((?:\[[^\]]*\]\s*)*)[:.—–-]?\s*(.*)$/);
    const note = /^\s*(?:[-*•]\s*)?UNLOCKS ON\b/i.test(line);
    const detail = line.match(/^\s*(?:[-*•]\s*)?DETAIL\b[^:]*:\s*(.*)$/i);
    if (fact) {
      noteIndent = null;
      to = /hidden/i.test(fact[2]) || named.has(fact[1]) ? found : given;
      if (fact[3]) to.push(`• ${fact[3].replace(/\s*UNLOCKS ON\b.*$/i, '')}`);
    } else if (note) {
      noteIndent = indent(line);
    } else if (detail) {
      noteIndent = null;
      // "price or volume?" → volume: only what follows the arrow is the fact.
      const said = detail[1].replace(/^\s*["“][^"”]*["”]\s*(?:→|->)\s*/, '');
      if (said && !/\b(interviewer|candidate)\b/i.test(said)) to.push(`  ${said}`);
      // The rest of a line meant for the interviewer goes with it.
      else noteIndent = indent(line);
    } else if (line.trim() && (noteIndent === null || indent(line) < noteIndent)) {
      noteIndent = null;
      if (!/\binterviewer\b/i.test(line)) to.push(line.trimEnd());
    }
  }
  return { given: given.join('\n').trim(), found: found.join('\n').trim() };
}

export interface CaseView { sourceId: number; title: string; subject: string; sections: { name: string; text: string; solution: boolean }[] }

// The case as a student reads it: the solution is marked, so a page for practice can keep it closed.
export function caseView(db: DB, sourceId: number): CaseView | null {
  const source = db.prepare(`SELECT title, body FROM sources s WHERE id = ? AND ${IN_USE}`).get(sourceId) as { title: string; body: string } | undefined;
  if (!source || !isCase(source.title)) return null;
  const b = blocks(source.body);
  const facts = readFacts(b.FACTS, b.HIDDEN);
  const sections = [
    { name: 'The case', text: b.OPENING, solution: false },
    { name: 'The facts', text: facts.given, solution: false },
    { name: 'What the case turned on', text: facts.found, solution: true },
    { name: 'The numbers', text: b.QUANT, solution: true },
    { name: 'A good answer', text: b['GOOD ANSWER'], solution: true },
    { name: 'What to take away', text: b['DEBRIEF TAKEAWAYS'], solution: true },
  ].filter((s): s is CaseView['sections'][number] => Boolean(s.text));
  return sections.length ? { sourceId, title: caseName(source.title), subject: caseSubject(source.body), sections } : null;
}

// Each case's name, type and industry as a vector, kept until the server stops.
const labels = new WeakMap<DB, Map<string, number[]>>();

// The case closest to a business question, or null when none is close enough. The same
// question must get the same case, so the code picks it and not the writer. Passages that
// talk about profit in general look alike whatever the business, so a case is judged by its
// name, type and industry. Always with the model on this machine: ask.caseMinScore means
// nothing for another one.
export async function closestCase(db: DB, wordings: string[], backup: Embedder): Promise<number | null> {
  const rows = (db.prepare(`SELECT id, title, body FROM sources s WHERE lake = 'generic' AND ${IN_USE} ORDER BY id`)
    .all() as { id: number; title: string; body: string }[]).filter(r => isCase(r.title))
    .map(r => ({ id: r.id, label: [caseName(r.title), caseSubject(r.body)].filter(Boolean).join('. ') }));
  if (!rows.length) return null;
  const known = labels.get(db) ?? new Map<string, number[]>();
  labels.set(db, known);
  const fresh = [...new Set(rows.map(r => r.label))].filter(l => !known.has(l));
  if (fresh.length) (await backup.embed(fresh)).forEach((v, i) => known.set(fresh[i], v));
  const asked = await backup.embed(wordings, 'query');
  const best = rows
    .map(r => ({ id: r.id, score: asked.reduce((sum, v) => sum + cosine(v, known.get(r.label)!), 0) / asked.length }))
    .reduce((top, r) => (r.score > top.score ? r : top));
  return best.score >= config.ask.caseMinScore ? best.id : null;
}
