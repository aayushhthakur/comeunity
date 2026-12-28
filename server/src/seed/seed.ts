import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder, type Embedder } from '../llm';
import { loadCache, saveCache, type LakeCache } from '../lake/cache';
import { refreshPersonalEdges } from '../lake/edges';
import { ingestSource, loadSkills } from '../lake/ingest';
import { matchAllSources } from '../sprint/match';
import { questionStartRating, updateRatings } from '../engine/elo';
import { evaluateMastery } from '../engine/mastery';
import { nextRetestAt, applyRetestResult } from '../engine/retest';
import { levelForXp, weakSkills, xpForAnswer } from '../engine/xp';
import { ensureAdmin, ensureProfessor } from '../auth';
import { CACHE_PATH, demoPersonalText, demoProfessorText, seedEdges, seedPrimers, seedQuestions, seedSkills } from './content';

const { lakeUserId: LAKE, demoUserId: DEMO, demoProfessorId: PROFESSOR } = config.users;
const DAY_MS = 86_400_000;
const BATCH_SIZE = 30;
// M&A is left out of interests, so demo step 4 can serve it as a gap.
const DEMO_INTERESTS = ['market-entry', 'pricing', 'growth', 'profitability'];
const CONSULTING_GOAL = { type: 'role', title: 'Consulting role' };

// Small seeded PRNG, so the synthetic history is identical on every clone.
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SeedOptions {
  embedder?: Embedder;
  cachePath?: string | null; // null = no cache file (tests)
  now?: number;
  admin?: boolean; // false = the caller creates the admin sign-in itself
}

export function isSeeded(db: DB): boolean {
  return Boolean(db.prepare('SELECT 1 FROM users WHERE id = ?').get(DEMO));
}

// Whether someone has put documents of their own in the core curriculum. The demo's holds
// only primers, so anything else there is a real library.
export const hasOwnLibrary = (db: DB) => Boolean(db.prepare(`SELECT 1 FROM sources WHERE lake = 'generic' AND type != 'primer' LIMIT 1`).get());
export const OWN_LIBRARY = 'This library holds documents of your own, so it was not reset. A reset is only for the demo: it deletes every document, note and answer.';

// Empties every table in place, so a running server sees the reset without a restart.
export function wipe(db: DB) {
  if (hasOwnLibrary(db)) throw new Error(OWN_LIBRARY);
  const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'`).all() as { name: string }[]).map(t => t.name);
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => { for (const t of tables) db.exec(`DELETE FROM "${t}"`); })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

// The state the demo script starts from: a fresh seed, clock at day 0, and the
// AI-drafted bank and primers approved. That approval stands in for the human
// review a real deployment needs; the Admin screen says so.
// People who signed up keep their sign-in, interests, goal and professors. Everything else
// they did (captures, cards, answers) goes with the rest of the reset.
export async function resetToDemo(db: DB, opts: SeedOptions = {}) {
  const kept = keepAccounts(db);
  wipe(db);
  const result = await seedAll(db, { ...opts, admin: false });
  kept.restore();
  ensureAdmin(db);
  ensureProfessor(db);
  db.prepare(`UPDATE questions SET review_status = 'approved' WHERE layer = 'generic' AND review_status = 'needs_review'`).run();
  db.prepare(`UPDATE sources SET review_status = 'approved' WHERE type = 'primer' AND review_status = 'needs_review'`).run();
  return result;
}

// Tables that make up a signed-up person, in insert order.
const ACCOUNT_TABLES = ['users', 'accounts', 'app_clock', 'student_interests', 'student_goals', 'student_goal_skills', 'sessions', 'professor_subscriptions', 'professor_expertise'];

function keepAccounts(db: DB) {
  const mine = `user_id IN (SELECT user_id FROM accounts WHERE email IS NOT NULL)`;
  const rows = ACCOUNT_TABLES.map(table => ({ table, rows: db.prepare(`SELECT * FROM ${table} WHERE ${mine}`).all() as Record<string, unknown>[] }));
  // Sessions of the seeded demo student survive too, so a reset does not sign the presenter out.
  rows.push({ table: 'sessions', rows: db.prepare('SELECT * FROM sessions WHERE user_id = ?').all(DEMO) as Record<string, unknown>[] });
  return {
    restore: () => db.transaction(() => {
      for (const { table, rows: list } of rows) {
        for (const row of list) {
          const cols = Object.keys(row);
          // The seeded professor is already back, so their users row is skipped.
          db.prepare(`INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(row));
        }
      }
      db.prepare(`UPDATE app_clock SET day_offset = 0`).run();
    })(),
  };
}

export async function seedAll(db: DB, opts: SeedOptions = {}) {
  const embedder = opts.embedder ?? getEmbedder();
  const cachePath = opts.cachePath === undefined ? CACHE_PATH : opts.cachePath;
  const cache: LakeCache | undefined = cachePath ? loadCache(cachePath) : undefined;
  const nowMs = opts.now ?? Date.now();

  seedUsers(db);
  seedSkillMap(db);
  seedProfile(db, DEMO, DEMO_INTERESTS);
  const skills = loadSkills(db);

  // Generic lake: primers go through the same pipeline as captured content.
  const capturedAt = new Date(nowMs).toISOString();
  for (const primer of seedPrimers()) {
    await ingestSource(db, {
      userId: LAKE, lake: 'generic', type: 'primer', slug: primer.slug, title: primer.title, text: primer.body,
      primarySkill: primer.skill, difficulty: primer.difficulty,
      reviewStatus: primer.review_status, createdBy: primer.created_by, capturedAt,
    }, { embedder, skills, cache });
  }
  seedQuestionBank(db);

  // Demo student's personal lake: one source they read but were never tested on,
  // which is what makes "Growth strategy" a hollow node on the graph.
  await ingestSource(db, {
    userId: DEMO, lake: 'personal', type: 'article', url: 'https://example.com/synthetic/growth-for-mature-brands',
    title: 'Growth for mature consumer brands (synthetic)', text: demoPersonalText(),
    reviewStatus: 'approved', createdBy: 'student',
    capturedAt: new Date(nowMs - 3 * DAY_MS).toISOString(),
  }, { embedder, skills, cache });
  refreshPersonalEdges(db, DEMO);

  await seedProfessorLake(db, { embedder, cache, now: nowMs });
  // The demo student arrives subscribed, so the demo's answers can draw on the lecture.
  db.prepare('INSERT OR IGNORE INTO professor_subscriptions (user_id, professor_id, subscribed_at) VALUES (?, ?, ?)').run(DEMO, PROFESSOR, capturedAt);

  seedDemoHistory(db, nowMs);
  // The seeded capture links to its card through the real match stage.
  matchAllSources(db, DEMO);
  seedBatch(db);

  if (cachePath && cache) saveCache(cachePath, cache);
  if (opts.admin !== false) { ensureAdmin(db); ensureProfessor(db); }
  return summary(db);
}

// Professor lake: the seeded professor and one AI-drafted lecture note. Students
// list it once they subscribe; it also reaches them through answers and tests. Safe to run on a
// database seeded before the professor lake existed.
export async function seedProfessorLake(db: DB, opts: { embedder?: Embedder; cache?: LakeCache; now?: number } = {}) {
  if (db.prepare('SELECT 1 FROM users WHERE id = ?').get(PROFESSOR)) return false;
  db.prepare('INSERT INTO users (id, user_id, name, owner_type) VALUES (?, ?, ?, ?)').run(PROFESSOR, PROFESSOR, 'Demo Professor', 'professor');
  await ingestSource(db, {
    userId: PROFESSOR, lake: 'professor', type: 'slides',
    title: 'Lecture 6: Setting a price (synthetic)', text: demoProfessorText(),
    reviewStatus: 'needs_review', createdBy: 'ai',
    capturedAt: new Date((opts.now ?? Date.now()) - 5 * DAY_MS).toISOString(),
  }, { embedder: opts.embedder ?? getEmbedder(), skills: loadSkills(db), cache: opts.cache });
  return true;
}

function seedUsers(db: DB) {
  const insert = db.prepare('INSERT INTO users (id, user_id, name, owner_type) VALUES (?, ?, ?, ?)');
  insert.run(LAKE, LAKE, 'Generic lake', 'system');
  insert.run(DEMO, DEMO, 'Demo Student', 'student');
  db.prepare('INSERT INTO app_clock (user_id, day_offset) VALUES (?, 0)').run(DEMO);
  // The demo student arrives with interests chosen, so onboarding is already done.
  const at = new Date().toISOString();
  db.prepare(`INSERT INTO accounts (user_id, role, onboarded_at, created_at) VALUES (?, 'student', ?, ?)`).run(DEMO, at, at);
}

function seedSkillMap(db: DB) {
  const skill = db.prepare('INSERT INTO skills (id, user_id, name, domain, description, keywords) VALUES (?, ?, ?, ?, ?, ?)');
  for (const s of seedSkills()) skill.run(s.id, LAKE, s.name, s.domain, s.description, JSON.stringify(s.keywords));
  const edge = db.prepare(`INSERT INTO skill_edges (user_id, from_skill, to_skill, weight, origin) VALUES (?, ?, ?, ?, 'shared')`);
  for (const e of seedEdges()) edge.run(LAKE, e.from, e.to, e.weight);
}

// Every seeded student wants a consulting role, which covers the whole skills map.
function seedProfile(db: DB, userId: number, interests: string[]) {
  const interest = db.prepare('INSERT INTO student_interests (user_id, skill_id) VALUES (?, ?)');
  for (const skill of interests) interest.run(userId, skill);
  db.prepare('INSERT INTO student_goals (user_id, type, title) VALUES (?, ?, ?)').run(userId, CONSULTING_GOAL.type, CONSULTING_GOAL.title);
  const goalSkill = db.prepare('INSERT INTO student_goal_skills (user_id, skill_id) VALUES (?, ?)');
  for (const { id } of seedSkills()) goalSkill.run(userId, id);
}

function seedQuestionBank(db: DB) {
  const insert = db.prepare(`
    INSERT INTO questions (user_id, slug, skill_id, case_type, difficulty, story_points, format, prompt, options, answer_key, rubric, layer, review_status, created_by)
    VALUES (@userId, @slug, @skill, @case_type, @difficulty, @story_points, @format, @prompt, @options, @answer, @rubricJson, 'generic', @review_status, @created_by)`);
  const rating = db.prepare('INSERT INTO question_ratings (user_id, question_id, rating) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (const q of seedQuestions()) {
      const { lastInsertRowid } = insert.run({
        ...q, userId: LAKE,
        options: q.options ? JSON.stringify(q.options) : null,
        answer: JSON.stringify(q.answer_key),
        rubricJson: q.rubric ? JSON.stringify(q.rubric) : null,
      });
      rating.run(LAKE, lastInsertRowid, questionStartRating(q.difficulty));
    }
  })();
}

interface BankRow { id: number; difficulty: number; story_points: number; format: string; rating: number }

function seedDemoHistory(db: DB, nowMs: number) {
  const skillIds = (db.prepare('SELECT id FROM skills').all() as { id: string }[]).map(s => s.id);
  const ratings: Record<string, number> = Object.fromEntries(skillIds.map(id => [id, config.rating.startRating]));
  const questionRating = new Map<number, number>();
  const random = prng(20261105);
  const day = (offset: number) => new Date(nowMs + offset * DAY_MS);

  const bank = (skill: string): BankRow[] => db.prepare(`
    SELECT q.id, q.difficulty, q.story_points, q.format, r.rating
    FROM questions q JOIN question_ratings r ON r.question_id = q.id
    WHERE q.skill_id = ? ORDER BY q.difficulty, q.id`).all(skill) as BankRow[];

  const addCard = db.prepare(`
    INSERT INTO sprint_cards (user_id, title, skill_ids, story_points, status, retest_step, next_retest_at)
    VALUES (?, ?, ?, ?, ?, 0, NULL)`);
  const card = (title: string, skill: string, points: number, status: string) =>
    Number(addCard.run(DEMO, title, JSON.stringify([skill]), points, status).lastInsertRowid);

  const pricingCard = card('Pricing: value, elasticity and price wars', 'pricing', 3, 'in_progress');
  const sizingCard = card('Market sizing: speed and sanity checks', 'market-sizing', 2, 'in_progress');
  const profitCard = card('Profitability: root-cause diagnosis', 'profitability', 5, 'in_progress');
  const opsCard = card('Operations: bottlenecks and capacity', 'operations', 3, 'in_progress');
  const fitCard = card('Fit: five polished stories', 'fit', 1, 'in_progress');
  card('Market entry: should we enter?', 'market-entry', 3, 'this_sprint');
  card('M&A: deal rationale and synergies', 'mna', 3, 'this_sprint');
  card('Growth strategy: sources of growth', 'growth', 2, 'backlog');

  const insertAttempt = db.prepare(`
    INSERT INTO attempts (user_id, question_id, card_id, answer, score, correct, xp_awarded, answered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertXp = db.prepare('INSERT INTO xp_ledger (user_id, attempt_id, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)');

  // Every synthetic answer runs through the real XP and rating functions.
  const apply = (q: BankRow, skill: string, cardId: number, score: number, at: Date) => {
    const correct = score >= config.scoring.openCorrectScore;
    const xp = xpForAnswer({ correct, storyPoints: q.story_points, difficulty: q.difficulty, isWeakSkill: weakSkills(ratings).has(skill) });
    const iso = at.toISOString();
    const { lastInsertRowid } = insertAttempt.run(DEMO, q.id, cardId, '[synthetic history]', score, correct ? 1 : 0, xp, iso);
    if (xp > 0) insertXp.run(DEMO, lastInsertRowid, xp, 'correct answer', iso);
    const next = updateRatings(ratings[skill], questionRating.get(q.id) ?? q.rating, score);
    ratings[skill] = next.student;
    questionRating.set(q.id, next.question);
  };

  // Answers are planned per card, then applied in date order, so ratings and the
  // weak-skill set evolve the way they would have in real time.
  const planned: { q: BankRow; skill: string; cardId: number; score: number; at: Date }[] = [];
  const answer = (q: BankRow, skill: string, cardId: number, score: number, at: Date) => {
    planned.push({ q, skill, cardId, score, at });
  };

  // Non-open questions in difficulty order, with the hardest one last, so a
  // mastered card always includes a question of difficulty 4 or higher.
  const closed = (skill: string) => bank(skill).filter(q => q.format !== 'open');

  // Mastered cards: five answers with one miss early on = 80%.
  const masterCard = (skill: string, cardId: number, firstDay: number, lastDay: number) => {
    const qs = closed(skill);
    const picks = [...qs.slice(0, 4), qs[qs.length - 1]];
    picks.forEach((q, i) => {
      const offset = firstDay + Math.round(((lastDay - firstDay) * i) / (picks.length - 1));
      answer(q, skill, cardId, i === 1 ? 0 : 1, day(offset));
    });
    return { unusedQuestion: qs[4] };
  };

  // Cards still being worked on: answers driven by a fixed ability.
  const practise = (skill: string, cardId: number, ability: number, days: number[]) => {
    const qs = bank(skill);
    days.forEach((offset, i) => {
      const q = qs[i % qs.length];
      const score = q.format === 'open' ? Math.round(ability * 10) / 10 : random() < ability ? 1 : 0;
      answer(q, skill, cardId, score, day(offset));
    });
  };

  const sizing = masterCard('market-sizing', sizingCard, -13, -8);
  practise('profitability', profitCard, 0.55, [-12, -11, -10, -9, -7, -5, -4, -3]);
  practise('fit', fitCard, 0.65, [-10, -6]);
  const pricingDoneDay = -2;
  masterCard('pricing', pricingCard, -9, pricingDoneDay);
  practise('operations', opsCard, 0.2, [-13, -11, -9, -8, -6, -4, -3, -2]);

  const sizingDoneDay = -8;
  const retestDay = sizingDoneDay + config.retest.intervalsDays[0];
  answer(sizing.unusedQuestion, 'market-sizing', sizingCard, 1, day(retestDay)); // passes its first re-test
  planned.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const p of planned) apply(p.q, p.skill, p.cardId, p.score, p.at);

  // Card states come from the real rules, never hard-coded.
  const cardAttempts = db.prepare(`
    SELECT a.question_id AS questionId, q.difficulty, a.score, a.answered_at AS answeredAt
    FROM attempts a JOIN questions q ON q.id = a.question_id WHERE a.card_id = ?`);
  const setCard = db.prepare('UPDATE sprint_cards SET status = ?, retest_step = ?, next_retest_at = ? WHERE id = ?');
  const finish = (cardId: number, points: number, doneDay: number) => {
    const result = evaluateMastery(cardAttempts.all(cardId) as any[], points);
    if (!result.met) throw new Error(`Seed bug: card ${cardId} should meet the mastery bar: ${JSON.stringify(result)}`);
    setCard.run('done', 0, nextRetestAt(0, day(doneDay)).toISOString(), cardId);
  };
  finish(pricingCard, 3, pricingDoneDay); // first re-test falls due tomorrow, for the demo
  finish(sizingCard, 2, sizingDoneDay);
  const passed = applyRetestResult(0, 1, day(retestDay));
  setCard.run(passed.status, passed.step, passed.nextRetestAt!.toISOString(), sizingCard);

  for (const [cardId, points] of [[profitCard, 5], [opsCard, 3], [fitCard, 1]] as const) {
    if (evaluateMastery(cardAttempts.all(cardId) as any[], points).met) {
      throw new Error(`Seed bug: card ${cardId} should still be in progress`);
    }
  }

  const rate = db.prepare('INSERT INTO skill_ratings (user_id, skill_id, rating) VALUES (?, ?, ?)');
  for (const [skill, rating] of Object.entries(ratings)) rate.run(DEMO, skill, rating);
  const updateQuestion = db.prepare('UPDATE question_ratings SET rating = ? WHERE question_id = ?');
  for (const [id, rating] of questionRating) updateQuestion.run(rating, id);
}

function seedBatch(db: DB) {
  const random = prng(30);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  // Batch-level strengths differ by skill, so the readiness view has a shape.
  const means: Record<string, number> = {
    'market-sizing': 1320, profitability: 1280, fit: 1300, pricing: 1220, 'market-entry': 1200,
    growth: 1180, 'competitive-dynamics': 1140, operations: 1120, mna: 1040,
  };
  const user = db.prepare(`INSERT INTO users (id, user_id, name, owner_type, is_synthetic) VALUES (?, ?, ?, 'student', 1)`);
  const skillIds = Object.keys(means);
  const rate = db.prepare('INSERT INTO skill_ratings (user_id, skill_id, rating) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (let i = 1; i <= BATCH_SIZE; i++) {
      const id = 1000 + i;
      user.run(id, id, `Synthetic student ${String(i).padStart(2, '0')}`);
      seedProfile(db, id, [0, 1, 2].map(n => skillIds[(i + n) % skillIds.length]));
      const personal = normal() * 60; // some students are stronger across the board
      for (const [skill, mean] of Object.entries(means)) rate.run(id, skill, Math.round(mean + personal + normal() * 90));
    }
  })();
}

function summary(db: DB) {
  const count = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
  const xp = count('SELECT COALESCE(SUM(amount), 0) AS n FROM xp_ledger WHERE user_id = ?', DEMO);
  return {
    skills: count('SELECT COUNT(*) AS n FROM skills'),
    sharedEdges: count(`SELECT COUNT(*) AS n FROM skill_edges WHERE origin = 'shared'`),
    personalEdges: count(`SELECT COUNT(*) AS n FROM skill_edges WHERE origin = 'personal'`),
    primers: count(`SELECT COUNT(*) AS n FROM sources WHERE type = 'primer'`),
    genericChunks: count(`SELECT COUNT(*) AS n FROM chunks WHERE lake = 'generic'`),
    questions: count('SELECT COUNT(*) AS n FROM questions'),
    sprintCards: count('SELECT COUNT(*) AS n FROM sprint_cards WHERE user_id = ?', DEMO),
    attempts: count('SELECT COUNT(*) AS n FROM attempts WHERE user_id = ?', DEMO),
    batchStudents: count(`SELECT COUNT(*) AS n FROM users WHERE is_synthetic = 1`),
    demoLevel: levelForXp(xp),
    embedModel: (db.prepare('SELECT embed_model AS m FROM chunks LIMIT 1').get() as { m: string }).m,
  };
}
