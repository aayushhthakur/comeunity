import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { addDays, now } from '../clock';
import { questionStartRating } from '../engine/elo';
import { personalShare, splitDailySet } from '../engine/mix';
import { allocate, skillWeights } from '../engine/plan';
import { weakSkills } from '../engine/xp';
import { chatJSON, llmConfigured } from '../llm';
import { cardMastery, dueRetests } from '../sprint/progress';
import { chunkQuestions, ensureChunkQuestions, testableChunks, type Chat } from './generate';
import { latestAttempt, publicQuestion, type QuestionRow } from './questions';
import { skillRatings } from './score';

type Part = 'generic' | 'personal' | 'gap' | 'retest';
interface Pick { questionId: number; part: Part; cardId: number | null }
interface Card { id: number; title: string; status: string; skillIds: string[]; linked: boolean; needsHard: boolean; weight: number }
interface BankRow { id: number; skillId: string; difficulty: number; attempted: number; rating: number }
type Ratings = Record<string, number>;

// Cards nearest to being tested come first.
const STATUS_ORDER = ['ready_to_verify', 'in_progress', 'this_sprint', 'backlog'];

export const clockDay = (db: DB, userId: number) => now(db, userId).toISOString().slice(0, 10);

function openCards(db: DB, userId: number, ratings: Ratings): Card[] {
  const weights = skillWeights(ratings);
  const rows = db.prepare(`
    SELECT c.id, c.title, c.status, c.skill_ids, c.story_points, c.reopened_at,
           EXISTS (SELECT 1 FROM card_content_links l WHERE l.card_id = c.id) AS linked
    FROM sprint_cards c WHERE c.user_id = ? AND c.status != 'done' ORDER BY c.id`).all(userId) as any[];
  return rows
    .map(r => {
      const skillIds = JSON.parse(r.skill_ids) as string[];
      return {
        id: r.id, title: r.title, status: r.status, skillIds, linked: Boolean(r.linked),
        // A card cannot meet its bar without a hard question, so one is asked early.
        needsHard: !cardMastery(db, r.id, r.story_points, r.reopened_at).hasHardQuestion,
        weight: Math.max(1, ...skillIds.map(s => weights[s] ?? 1)),
      };
    })
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.id - b.id);
}

// The open card an answer on this skill counts towards, if there is one.
export function cardForSkill(db: DB, userId: number, skillId: string): number | null {
  return openCards(db, userId, skillRatings(db, userId)).find(c => c.skillIds.includes(skillId))?.id ?? null;
}

export function taggedChunkCount(db: DB, userId: number): number {
  return (db.prepare(`
    SELECT COUNT(DISTINCT c.id) AS n FROM chunks c JOIN chunk_skill_tags t ON t.chunk_id = c.id
    WHERE c.user_id = ? AND c.lake = 'personal' AND t.relevance >= ?`).get(userId, config.lake.alignmentThreshold) as { n: number }).n;
}

// Approved bank questions on a skill: ones the student has never answered first,
// then the ones whose rating sits closest to the student's rating on that skill.
function bankFor(db: DB, userId: number, skillId: string | null, exclude: Set<number>, ratings: Ratings): BankRow[] {
  const rows = db.prepare(`
    SELECT q.id, q.skill_id AS skillId, q.difficulty, r.rating,
           EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = @userId AND a.question_id = q.id) AS attempted
    FROM questions q LEFT JOIN question_ratings r ON r.question_id = q.id
    WHERE q.layer = 'generic' AND q.review_status = 'approved' AND (@skillId IS NULL OR q.skill_id = @skillId)`)
    .all({ userId, skillId }) as (Omit<BankRow, 'rating'> & { rating: number | null })[];
  const distance = (q: BankRow) => Math.abs(q.rating - (ratings[q.skillId] ?? config.rating.startRating));
  return rows.filter(r => !exclude.has(r.id))
    .map(r => ({ ...r, rating: r.rating ?? questionStartRating(r.difficulty) }))
    .sort((a, b) => a.attempted - b.attempted || distance(a) - distance(b) || a.id - b.id);
}

// Bank questions for the open cards. Slots are shared by weight, so cards on
// lower-rated skills get more. Slots a card cannot fill go round the others.
// A question for a card with no captured content is a gap question.
function bankPicks(db: DB, userId: number, cards: Card[], target: number, taken: Set<number>, ratings: Ratings): Pick[] {
  const picks: Pick[] = [];
  const hardAsked = new Set<number>();
  const take = (card: Card) => {
    const pool = card.skillIds.flatMap(s => bankFor(db, userId, s, taken, ratings));
    const wantHard = card.needsHard && !hardAsked.has(card.id);
    const next = (wantHard && pool.find(q => q.difficulty >= config.mastery.hardDifficulty)) || pool[0];
    if (!next || picks.length >= target) return false;
    hardAsked.add(card.id);
    taken.add(next.id);
    picks.push({ questionId: next.id, part: card.linked ? 'generic' : 'gap', cardId: card.id });
    return true;
  };

  // Every card gets a question when there is room; the rest follow the weights.
  const base = target >= cards.length ? 1 : 0;
  const slots = allocate(cards.map(c => c.weight), target - base * cards.length).map(n => n + base);
  cards.forEach((card, i) => { for (let n = 0; n < slots[i] && take(card); n++); });
  const weakestFirst = [...cards].sort((a, b) => b.weight - a.weight);
  for (let added = true; picks.length < target && added;) added = weakestFirst.map(take).some(Boolean);
  return picks;
}

// Re-tests for finished cards that have fallen due: the hardest questions on the
// card's skill, ones the student has met before first.
function retestPicks(db: DB, userId: number, at: Date, alreadySet: Set<number | null>, taken: Set<number>, ratings: Ratings): Pick[] {
  return dueRetests(db, userId, at).filter(card => !alreadySet.has(card.id)).flatMap(card => {
    const pool = card.skillIds.flatMap(s => bankFor(db, userId, s, taken, ratings))
      .sort((a, b) => b.difficulty - a.difficulty || b.attempted - a.attempted || a.id - b.id)
      .slice(0, config.plan.retestQuestions);
    for (const q of pool) taken.add(q.id);
    return pool.map((q): Pick => ({ questionId: q.id, part: 'retest', cardId: card.id }));
  });
}

// The personal part: questions written from the student's own captured passages,
// starting with passages on cards that are waiting to be verified.
async function personalPicks(db: DB, userId: number, target: number, cards: Card[], taken: Set<number>, chat: Chat | null, write: boolean): Promise<Pick[]> {
  if (target <= 0) return [];
  const rank = (skillId: string) => {
    const card = cards.find(c => c.skillIds.includes(skillId));
    return card ? STATUS_ORDER.indexOf(card.status) : STATUS_ORDER.length;
  };
  const chunks = testableChunks(db, userId).sort((a, b) => rank(a.skillId) - rank(b.skillId));
  const fresh: Pick[] = [];
  const seen: Pick[] = [];
  for (const chunk of chunks) {
    if (fresh.length >= target) break;
    const questions = write ? await ensureChunkQuestions(db, userId, chunk.chunkId, chat) : chunkQuestions(db, userId, chunk.chunkId);
    for (const q of questions) {
      if (taken.has(q.id)) continue;
      const pick: Pick = { questionId: q.id, part: 'personal', cardId: cards.find(c => c.skillIds.includes(q.skill_id))?.id ?? null };
      (latestAttempt(db, userId, q.id) ? seen : fresh).push(pick);
    }
  }
  const picks = [...fresh, ...seen].slice(0, target);
  for (const p of picks) taken.add(p.questionId);
  return picks;
}

interface Stored { ord: number; questionId: number; part: Part; cardId: number | null }

// Chooses the questions that bring a set up to its size, given what it already
// holds. `write` lets it write questions for passages that have none yet.
async function compose(db: DB, userId: number, stored: Stored[], at: Date, chat: Chat | null, write: boolean): Promise<Pick[]> {
  const size = config.arena.dailySetSize;
  const room = size - stored.length;
  if (room <= 0) return [];

  const have = (part: Part) => stored.filter(s => s.part === part).length;
  const taken = new Set(stored.map(s => s.questionId));
  const ratings = skillRatings(db, userId);
  const cards = openCards(db, userId, ratings);
  const split = splitDailySet(size, taggedChunkCount(db, userId));

  const retests = retestPicks(db, userId, at, new Set(stored.filter(s => s.part === 'retest').map(s => s.cardId)), taken, ratings).slice(0, room);
  const personal = await personalPicks(db, userId, Math.min(split.personal - have('personal'), room - retests.length), cards, taken, chat, write);
  // Slots the personal part could not fill go to the bank.
  const bankSlots = room - retests.length - personal.length;
  const open = bankPicks(db, userId, cards, bankSlots, taken, ratings);
  const generic = open.filter(p => p.part === 'generic');
  const gap = open.filter(p => p.part === 'gap');
  // Still short: any approved question, counted towards the card on its skill.
  const rest = bankFor(db, userId, null, taken, ratings).slice(0, bankSlots - gap.length - generic.length)
    .map((q): Pick => ({ questionId: q.id, part: 'generic', cardId: cards.find(c => c.skillIds.includes(q.skillId))?.id ?? null }));

  // Re-tests lead. The other parts are interleaved so the set does not run as blocks.
  const lanes = [personal, [...generic, ...rest], gap];
  const ordered = [...retests];
  while (lanes.some(l => l.length)) for (const lane of lanes) if (lane.length) ordered.push(lane.shift()!);
  return ordered;
}

// Fills today's set up to its size. Safe to call again: it only adds what is
// missing, so a set started before the bank was approved fills in afterwards.
async function fill(db: DB, userId: number, day: string, chat: Chat | null) {
  const stored = db.prepare('SELECT ord, question_id AS questionId, part, card_id AS cardId FROM daily_sets WHERE user_id = ? AND day = ?').all(userId, day) as Stored[];
  const picks = await compose(db, userId, stored, now(db, userId), chat, true);
  const insert = db.prepare('INSERT OR IGNORE INTO daily_sets (user_id, day, ord, question_id, part, card_id) VALUES (?, ?, ?, ?, ?, ?)');
  const start = stored.reduce((max, s) => Math.max(max, s.ord + 1), 0);
  db.transaction(() => picks.forEach((p, i) => insert.run(userId, day, start + i, p.questionId, p.part, p.cardId)))();
}

// The adjust stage: the set the student would get if tomorrow started now, by
// skill. Lower-rated skills carry more questions and more story points.
export async function nextDayPlan(db: DB, userId: number) {
  const tomorrow = addDays(now(db, userId), 1);
  const picks = await compose(db, userId, [], tomorrow, null, false);
  const ratings = skillRatings(db, userId);
  const weights = skillWeights(ratings);
  const weak = weakSkills(ratings);
  const question = db.prepare('SELECT skill_id AS skillId, story_points AS storyPoints FROM questions WHERE id = ?');
  const bySkill = new Map<string, { questions: number; storyPoints: number; retests: number }>();
  for (const pick of picks) {
    const q = question.get(pick.questionId) as { skillId: string; storyPoints: number };
    const row = bySkill.get(q.skillId) ?? { questions: 0, storyPoints: 0, retests: 0 };
    bySkill.set(q.skillId, { questions: row.questions + 1, storyPoints: row.storyPoints + q.storyPoints, retests: row.retests + (pick.part === 'retest' ? 1 : 0) });
  }
  const skills = (db.prepare('SELECT id, name FROM skills').all() as { id: string; name: string }[])
    .filter(s => bySkill.has(s.id))
    .map(s => ({ skillId: s.id, name: s.name, rating: Math.round(ratings[s.id]), weight: Math.round(weights[s.id] * 100) / 100, weak: weak.has(s.id), ...bySkill.get(s.id)! }))
    .sort((a, b) => a.rating - b.rating || a.name.localeCompare(b.name));
  return {
    day: tomorrow.toISOString().slice(0, 10),
    questions: picks.length,
    skills,
    retests: dueRetests(db, userId, tomorrow).map(c => ({ cardId: c.id, title: c.title, dueAt: c.nextRetestAt })),
  };
}

// Today's set: re-tests that have fallen due, bank questions, questions from the
// student's captures, and gap questions for cards with no captured content.
// Built once per clock day.
export async function dailySet(db: DB, userId: number, chat: Chat | null = llmConfigured() ? chatJSON : null) {
  const day = clockDay(db, userId);
  await fill(db, userId, day, chat);

  const rows = db.prepare(`
    SELECT d.ord, d.part, d.card_id AS cardId, c.title AS cardTitle, c.status AS cardStatus, q.*
    FROM daily_sets d JOIN questions q ON q.id = d.question_id LEFT JOIN sprint_cards c ON c.id = d.card_id
    WHERE d.user_id = ? AND d.day = ? ORDER BY d.ord`).all(userId, day) as (QuestionRow & { ord: number; part: Part; cardId: number | null; cardTitle: string | null; cardStatus: string | null })[];
  const items = rows.map(r => ({
    ord: r.ord, part: r.part,
    card: r.cardId === null ? null : { id: r.cardId, title: r.cardTitle, status: r.cardStatus },
    question: publicQuestion(db, r),
    attempt: latestAttempt(db, userId, r.id, day),
  }));
  const taggedChunks = taggedChunkCount(db, userId);
  const count = (part: Part) => items.filter(i => i.part === part).length;
  return {
    day, items,
    mix: {
      size: config.arena.dailySetSize,
      personalShare: personalShare(taggedChunks),
      taggedChunks,
      fullGraphChunks: config.mix.fullGraphChunks,
      counts: { generic: count('generic'), personal: count('personal'), gap: count('gap'), retest: count('retest') },
      approvedBank: (db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE layer = 'generic' AND review_status = 'approved'`).get() as { n: number }).n,
    },
  };
}

export function dailySetCard(db: DB, userId: number, questionId: number): number | null | undefined {
  const row = db.prepare('SELECT card_id AS cardId FROM daily_sets WHERE user_id = ? AND day = ? AND question_id = ?').get(userId, clockDay(db, userId), questionId) as { cardId: number | null } | undefined;
  return row?.cardId;
}
