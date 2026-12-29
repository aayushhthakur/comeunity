import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { chatJSON, chatModel, llmConfigured } from '../llm';
import { caseLines, isCase, isInterviewerGuide } from './cases';
import { INDUSTRIES, PROBLEMS, industriesIn, isIndustry, isProblem, problemsIn, widen } from './topics';

export interface Labels { industries: string[]; problems: string[] }

// What a document says about itself, for all its passages and without a model: a case's
// INDUSTRY and TYPE lines, and the skill a document was written for. `by` is null while the
// model still has something to add, which a case with both an industry and a problem doesn't need.
export function ownLabels({ title, body, primarySkill }: { title: string; body: string; primarySkill: string | null }): Labels & { by: string | null } {
  const lines = isCase(title) ? caseLines(body) : { type: '', industry: '' };
  const industries = industriesIn(lines.industry);
  const problems = problemsIn(lines.type);
  const by = industries.length && problems.length ? 'case' : null;
  return { industries, problems: [...new Set([...problems, ...(isProblem(primarySkill) ? [primarySkill] : [])])], by };
}

// Adds labels to a passage. `by` marks it as looked at; null leaves it waiting for the model.
export function saveLabels(db: DB, chunkId: number, { industries, problems }: Labels, by: string | null) {
  const add = db.prepare(`INSERT OR IGNORE INTO chunk_labels (user_id, chunk_id, kind, label) SELECT user_id, id, ?, ? FROM chunks WHERE id = ?`);
  for (const id of industries) add.run('industry', id, chunkId);
  for (const id of problems) add.run('problem', id, chunkId);
  if (by) db.prepare('UPDATE chunks SET labelled_by = ? WHERE id = ?').run(by, chunkId);
}

// Gives passages stored before labels existed what their documents say about themselves.
// Nothing is sent anywhere, so the server does it on every start; a second time adds nothing.
export function labelFromDocuments(db: DB): number {
  const sources = db.prepare(`SELECT id, title, body, primary_skill AS primarySkill FROM sources s
    WHERE EXISTS (SELECT 1 FROM chunks c WHERE c.source_id = s.id AND c.labelled_by IS NULL)`).all() as { id: number; title: string; body: string; primarySkill: string | null }[];
  const chunksOf = db.prepare('SELECT id FROM chunks WHERE source_id = ? AND labelled_by IS NULL').pluck();
  let done = 0;
  db.transaction(() => {
    for (const source of sources) {
      const labels = ownLabels(source);
      if (!labels.industries.length && !labels.problems.length) continue;
      for (const id of chunksOf.all(source.id) as number[]) {
        saveLabels(db, id, labels, labels.by);
        if (labels.by) done++;
      }
    }
  })();
  return done;
}

interface Waiting { id: number; title: string; section: string | null; text: string }

const SYSTEM = `You label passages of study material on business so they can be found later.
For each numbered passage give:
- "industries": the industries of the businesses the passage is about, most specific first. A company named in it, or in its document's title, counts. Empty when it is about business in general.
- "problems": the business problems the passage explains or works on, not ones it only mentions. Empty when none fits.
Use only the ids listed, at most ${config.labels.maxEach} of each. An empty list is better than a guess.
Return a JSON object whose keys are the passage numbers: {"1": {"industries": ["packaged-food"], "problems": ["profitability"]}, "2": {"industries": [], "problems": []}}`;

// A passage the reply leaves out, or gives in another shape, comes back as null and stays unlabelled.
export async function liveLabel(passages: Waiting[]): Promise<(Labels | null)[]> {
  const industries = INDUSTRIES.map(i => `${i.id}: ${i.name}${i.parent ? ` (inside ${i.parent})` : ''}`).join('\n');
  const problems = PROBLEMS.map(p => `${p.id}: ${p.name}`).join('\n');
  const raw = await chatJSON<Record<string, { industries?: unknown; problems?: unknown }>>({
    system: SYSTEM,
    steady: true,
    user: `Industries:\n${industries}\n\nProblems:\n${problems}\n\n${passages.map((p, i) =>
      `Passage ${i + 1}, from "${[p.title, p.section].filter(Boolean).join(' > ')}":\n${p.text}`).join('\n\n')}`,
  });
  return passages.map((_p, i) => {
    const found = raw?.[String(i + 1)];
    if (!found || !Array.isArray(found.industries) || !Array.isArray(found.problems)) return null;
    const named = [...new Set(found.industries.filter(isIndustry))];
    return {
      // Packaged food is inside food, so the wider one adds nothing.
      industries: named.filter(id => !named.some(other => other !== id && widen(other).includes(id))).slice(0, config.labels.maxEach),
      problems: [...new Set(found.problems.filter(isProblem))].slice(0, config.labels.maxEach),
    };
  });
}

// Labels the passages the model has not looked at yet, of one document or of them all, and
// saves each batch, so a run that stops loses nothing. Documents in the waiting area have no
// passages. Interviewer guides are left out: they are on running an interview, not on business.
export async function labelPassages(
  db: DB, { sourceId, onBatch, live = liveLabel }: { sourceId?: number; onBatch?: (done: number, total: number) => void; live?: typeof liveLabel } = {},
): Promise<{ labelled: number; waiting: number; stopped: string | null }> {
  const waiting = (db.prepare(`
    SELECT c.id, s.title, c.section, c.text FROM chunks c JOIN sources s ON s.id = c.source_id
    WHERE c.labelled_by IS NULL AND s.held = 0 AND s.review_status != 'rejected' AND (@sourceId IS NULL OR s.id = @sourceId)
    ORDER BY c.source_id, c.ord`).all({ sourceId: sourceId ?? null }) as Waiting[]).filter(p => !isInterviewerGuide(p.title));
  let labelled = 0;
  let failures = 0;
  let stopped: string | null = null;
  for (let at = 0; at < waiting.length && !stopped; at += config.labels.batchSize) {
    const batch = waiting.slice(at, at + config.labels.batchSize);
    try {
      const labels = await live(batch);
      failures = 0;
      db.transaction(() => batch.forEach((p, i) => {
        const found = labels[i];
        if (!found) return;
        saveLabels(db, p.id, found, chatModel() ?? 'model');
        labelled++;
      }))();
    } catch (err) {
      const why = (err as Error).message;
      // "Too many requests" has already been tried again a few times by then: more would
      // only keep the key refused, for Ask too.
      if (++failures >= config.labels.failuresInARow || /\b429\b/.test(why)) stopped = why;
    }
    onBatch?.(Math.min(at + batch.length, waiting.length), waiting.length);
  }
  return { labelled, waiting: waiting.length - labelled, stopped };
}

// New material is labelled after it is saved, one document at a time. If the model can't be
// reached the passages stay unlabelled, for `npm run label` to pick up.
let queue: Promise<unknown> = Promise.resolve();
export function labelInBackground(db: DB, sourceId: number) {
  if (!llmConfigured()) return;
  queue = queue.then(() => labelPassages(db, { sourceId })).then(({ waiting, stopped }) => {
    if (waiting) console.error(`${waiting} passages of source ${sourceId} have no labels yet${stopped ? `: ${stopped}` : '.'}`);
  }).catch(err => console.error(`Labelling source ${sourceId} failed: ${(err as Error).message}`));
}

export interface LabelCount { lake: string; passages: number; industry: number; problem: number; both: number; waiting: number }

// How much of each lake can be found by label, and how much the model has still to look at.
export function labelCounts(db: DB): LabelCount[] {
  const has = (kind: string) => `EXISTS (SELECT 1 FROM chunk_labels l WHERE l.chunk_id = c.id AND l.kind = '${kind}')`;
  return db.prepare(`
    SELECT lake, COUNT(*) AS passages, SUM(industry) AS industry, SUM(problem) AS problem, SUM(industry AND problem) AS both, SUM(waiting) AS waiting
    FROM (SELECT c.lake, ${has('industry')} AS industry, ${has('problem')} AS problem, c.labelled_by IS NULL AND s.title NOT LIKE 'Case interviewer:%' AS waiting
      FROM chunks c JOIN sources s ON s.id = c.source_id)
    GROUP BY lake ORDER BY lake`).all() as LabelCount[];
}
