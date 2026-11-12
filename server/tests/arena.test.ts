import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { config } from '@comeunity/shared';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db';
import { localEmbedder } from '../src/llm';
import { draftQuestions, offlineDrafts, selfCheck, structurallySound, withinTolerance, type Chat, type Draft } from '../src/arena/generate';
import { offlineRubricScore } from '../src/arena/score';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { seedAll } from '../src/seed/seed';

const DEMO = config.users.demoUserId;
const OTHER = 1001;

const PASSAGE = {
  title: 'Entry notes',
  skillName: 'Market entry',
  skillKeywords: ['barriers to entry', 'entry mode', 'incumbent'],
  text: `Should a company enter a new market? Start with the barriers to entry, because high barriers protect the incumbent and raise the cost of entry.
Then choose the entry mode: a joint venture shares risk, an acquisition buys speed, and a greenfield build keeps control.
Always ask how the incumbent will respond, because a price war can erase the margin the entry plan assumed.
Localisation matters too, since a product that ignores local distribution rarely reaches enough customers.`,
};

const mcq = (correct: number): Draft => ({
  format: 'mcq', prompt: 'Which entry mode buys speed?', options: ['Joint venture', 'Acquisition', 'Greenfield', 'Licensing'],
  answerKey: { correct, explanation: 'An acquisition buys speed.' }, difficulty: 2, storyPoints: 1,
});
const numeric = (value: number): Draft => ({
  format: 'numeric', prompt: 'Price 100, cost 70. Contribution?', answerKey: { value, unit: '', explanation: '100 - 70' }, difficulty: 2, storyPoints: 1,
});

describe('writing questions from a passage', () => {
  it('writes a gap question and an explain question without the LLM', () => {
    const drafts = offlineDrafts(PASSAGE);
    const quick = drafts.filter(d => d.format === 'mcq');
    expect(quick).toHaveLength(config.arena.quickPerChunk);
    for (const q of quick) {
      expect(q.prompt).toContain('____');
      expect(q.options).toHaveLength(4);
      expect(PASSAGE.text.toLowerCase()).toContain(q.options![q.answerKey.correct as number]);
      expect(structurallySound(q)).toBe(true);
    }
    const open = drafts.find(d => d.format === 'open')!;
    expect(open.rubric!.length).toBeGreaterThanOrEqual(2);
    expect(open.rubric!.every(point => PASSAGE.text.replace(/\s+/g, ' ').includes(point))).toBe(true);
  });

  it('rejects a question that does not hold together', () => {
    expect(structurallySound({ ...mcq(1), options: ['A', 'A', 'B', 'C'] })).toBe(false);
    expect(structurallySound({ ...mcq(7) })).toBe(false);
    expect(structurallySound(numeric(Number.NaN))).toBe(false);
  });

  it('keeps only questions whose key survives the blind check', async () => {
    const chat = (async () => ({
      checks: [
        { index: 0, answerIndex: 1, value: null, grounded: true },   // agrees with the key
        { index: 1, answerIndex: 1, value: null, grounded: true },   // key says 2: discarded
        { index: 2, answerIndex: null, value: 30, grounded: true },  // arithmetic agrees
        { index: 3, answerIndex: null, value: 30, grounded: true },  // key says 40: discarded
        { index: 4, answerIndex: 1, value: null, grounded: false },  // not supported by the passage
      ],
    })) as unknown as Chat;
    const kept = await selfCheck([mcq(1), mcq(2), numeric(30), numeric(40), mcq(1)], PASSAGE.text, chat);
    expect(kept.map(d => d.answerKey.correct ?? d.answerKey.value)).toEqual([1, 30]);
  });

  it('uses LLM questions that pass, and the offline writer when the LLM fails', async () => {
    const good = (async ({ system }: { system: string }) => system.startsWith('You write')
      ? {
          quick: [{ type: 'tf', prompt: 'A joint venture shares risk.', answerIndex: 0, explanation: 'The passage says so.', difficulty: 1 }],
          explain: { prompt: 'Why ask about the incumbent?', rubric: ['Incumbent may respond', 'A price war erases margin'], modelAnswer: 'Because…' },
        }
      : { checks: [{ index: 0, answerIndex: 0, grounded: true }, { index: 1, grounded: true }] }) as unknown as Chat;
    const fromLlm = await draftQuestions(PASSAGE, good);
    expect(fromLlm.map(d => d.answerKey.generator)).toEqual(['gemini', 'gemini']);
    expect(fromLlm[0].options).toEqual(['True', 'False']);

    const broken = (async () => { throw new Error('quota'); }) as unknown as Chat;
    const fallback = await draftQuestions(PASSAGE, broken);
    expect(fallback.length).toBeGreaterThan(0);
    expect(fallback.every(d => d.answerKey.generator === 'offline')).toBe(true);
  });
});

describe('scoring helpers', () => {
  it('accepts a number within the configured tolerance', () => {
    expect(withinTolerance({ value: 200 }, 200 * (1 + config.scoring.numericTolerance))).toBe(true);
    expect(withinTolerance({ value: 200 }, 200 * (1 + config.scoring.numericTolerance) + 1)).toBe(false);
    expect(withinTolerance({ value: 0, tolerance_abs: 0.5 }, 0.4)).toBe(true);
    expect(withinTolerance({ value: 0 }, 0.4)).toBe(false);
  });

  it('scores an open answer offline by rubric points covered', () => {
    const rubric = ['Barriers to entry protect the incumbent', 'A price war can erase the margin'];
    expect(offlineRubricScore(rubric, 'High barriers to entry protect the incumbent firm.').score).toBe(0.5);
    expect(offlineRubricScore(rubric, 'I like sourdough.').score).toBe(0);
  });
});

describe('arena API', () => {
  let db: DB;
  let server: Server;
  let base: string;

  const request = (method: string, path: string, body?: unknown) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async r => ({ status: r.status, body: await r.json() as any }));
  const today = async () => (await request('GET', '/api/arena/today')).body;
  const answer = (questionId: number, value: unknown) => request('POST', '/api/arena/answer', { questionId, answer: value });
  const key = (id: number) => JSON.parse((db.prepare('SELECT answer_key FROM questions WHERE id = ?').get(id) as any).answer_key);
  const totalXp = () => (db.prepare('SELECT COALESCE(SUM(amount), 0) AS n FROM xp_ledger WHERE user_id = ?').get(DEMO) as any).n as number;
  const cardStatuses = () => JSON.stringify(db.prepare('SELECT id, status FROM sprint_cards WHERE user_id = ? ORDER BY id').all(DEMO));

  beforeAll(async () => {
    db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null });
    server = createApp(db, { openAccess: true }).listen(0);
    base = `http://localhost:${(server.address() as { port: number }).port}`;
  });

  afterAll(() => {
    server.close();
    db.close();
  });

  it('asks nothing from the bank until it is approved', async () => {
    const set = await today();
    expect(set.mix.approvedBank).toBe(0);
    expect(set.items.length).toBeGreaterThan(0);
    expect(set.items.every((i: any) => i.part === 'personal' && i.question.layer === 'personal')).toBe(true);

    const unapproved = (db.prepare(`SELECT id FROM questions WHERE layer = 'generic' LIMIT 1`).get() as any).id;
    expect((await answer(unapproved, 0)).status).toBe(404);
  });

  it('fills the set to the configured mix once the bank is approved', async () => {
    await request('POST', '/api/admin/questions/bulk-approve');
    const set = await today();
    expect(set.items).toHaveLength(config.arena.dailySetSize);
    const expectedPersonal = Math.round(config.arena.dailySetSize * set.mix.personalShare);
    // The first call ran before approval, so it could hold more personal questions than the share.
    expect(set.mix.counts.personal).toBeGreaterThanOrEqual(expectedPersonal);
    expect(set.mix.counts.gap).toBeGreaterThan(0);
    expect(set.mix.counts.generic).toBeGreaterThan(0);
    expect(set.mix.personalShare).toBeCloseTo(0.2 + 0.3 * (set.mix.taggedChunks / config.mix.fullGraphChunks));

    // Gap questions belong to cards with no captured content; personal ones name their passage.
    const linked = new Set((db.prepare('SELECT DISTINCT card_id AS id FROM card_content_links').all() as any[]).map(r => r.id));
    for (const item of set.items) {
      if (item.part === 'gap') expect(linked.has(item.card.id)).toBe(false);
      if (item.part === 'personal') expect(item.question.source.chunkId).toBeGreaterThan(0);
      for (const secret of ['answer_key', 'answerKey', 'rubric']) expect(item.question).not.toHaveProperty(secret);
    }
    expect((await today()).items.map((i: any) => i.question.id)).toEqual(set.items.map((i: any) => i.question.id));
  });

  it('builds the set at the mix share when the bank is approved from the start', async () => {
    db.prepare('DELETE FROM daily_sets').run();
    const set = await today();
    expect(set.mix.counts.personal).toBe(Math.round(config.arena.dailySetSize * set.mix.personalShare));
    expect(set.items).toHaveLength(config.arena.dailySetSize);
  });

  it('scores a multiple-choice answer exactly, pays XP once and moves the rating', async () => {
    const set = await today();
    const paid = (id: number) => Boolean(db.prepare('SELECT 1 FROM attempts WHERE question_id = ? AND user_id = ? AND xp_awarded > 0').get(id, DEMO));
    const item = set.items.find((i: any) => i.question.format === 'mcq' && i.part !== 'personal' && !paid(i.question.id));
    const { correct } = key(item.question.id);
    const before = { xp: totalXp(), cards: cardStatuses() };

    const wrong = await answer(item.question.id, (correct + 1) % item.question.options.length);
    expect(wrong.status).toBe(201);
    expect(wrong.body).toMatchObject({ correct: false, score: 0, xpAwarded: 0, gradedBy: 'exact', reveal: { correctIndex: correct } });
    expect(wrong.body.skillRating.after).toBeLessThan(wrong.body.skillRating.before);

    const right = await answer(item.question.id, correct);
    expect(right.body.correct).toBe(true);
    expect(right.body.xpAwarded).toBeGreaterThan(0);
    expect(totalXp()).toBe(before.xp + right.body.xpAwarded);
    expect(right.body.xp.xp).toBe(totalXp());
    expect(right.body.skillRating.after).toBeGreaterThan(right.body.skillRating.before);

    const again = await answer(item.question.id, correct);
    expect(again.body).toMatchObject({ correct: true, xpAwarded: 0, alreadyPaid: true });
    expect(totalXp()).toBe(before.xp + right.body.xpAwarded);

    // The attempt counts towards the card the question was set for. A card only moves
    // when the answer reports a change.
    const stored = db.prepare('SELECT card_id FROM attempts WHERE question_id = ? AND user_id = ? ORDER BY id DESC').get(item.question.id, DEMO) as any;
    expect(stored.card_id).toBe(item.card.id);
    expect(right.body.card.mastery.answered).toBeGreaterThan(0);
    expect(cardStatuses() === before.cards).toBe([wrong, right, again].every(r => r.body.cardChange === null));
    expect((await today()).items.find((i: any) => i.question.id === item.question.id).attempt.correct).toBe(1);
  });

  it('scores a numeric answer within tolerance', async () => {
    const q = db.prepare(`SELECT id, answer_key FROM questions WHERE format = 'numeric' AND layer = 'generic' AND answer_key NOT LIKE '%tolerance_abs%' AND json_extract(answer_key, '$.value') > 10 LIMIT 1`).get() as any;
    const { value } = JSON.parse(q.answer_key);
    expect((await answer(q.id, String(value * 1.04))).body).toMatchObject({ correct: true, gradedBy: 'tolerance' });
    expect((await answer(q.id, value * 1.2)).body).toMatchObject({ correct: false, reveal: { value } });
    expect((await answer(q.id, 'lots')).status).toBe(400);
  });

  it('grades an open answer against the rubric and cites a passage', async () => {
    const bank = db.prepare(`SELECT id, rubric FROM questions WHERE format = 'open' AND layer = 'generic' LIMIT 1`).get() as any;
    const rubric = JSON.parse(bank.rubric) as string[];
    const full = await answer(bank.id, rubric.join(' '));
    expect(full.body).toMatchObject({ score: 1, correct: true, gradedBy: 'offline' });
    expect(full.body.feedback).toMatch(/offline/);
    expect(full.body.citation.sourceTitle).toBeTruthy();
    expect((await answer(bank.id, 'No idea.')).body).toMatchObject({ score: 0, correct: false, xpAwarded: 0 });
    expect((await answer(bank.id, '  ')).status).toBe(400);

    // A question written from a capture cites that exact passage.
    const personal = db.prepare(`SELECT id, source_chunk_id FROM questions WHERE format = 'open' AND layer = 'personal' AND user_id = ? LIMIT 1`).get(DEMO) as any;
    const graded = await answer(personal.id, 'Growth comes from adjacent products.');
    expect(graded.body.citation.chunkId).toBe(personal.source_chunk_id);
  });

  it('runs a capture passage by passage and writes each test once', async () => {
    const all = (await request('GET', '/api/arena/runs')).body.runs as any[];
    // The professor's lecture is tested too, but its passages are not shown.
    const lecture = all.find(r => r.lake === 'professor');
    expect(lecture.sections.every((s: any) => s.opening === '')).toBe(true);
    const runs = all.filter(r => r.lake === 'personal');
    expect(runs).toHaveLength(1);
    const [section] = runs[0].sections;
    const first = await request('POST', `/api/arena/runs/sections/${section.chunkId}`);
    const second = await request('POST', `/api/arena/runs/sections/${section.chunkId}`);
    expect(first.status).toBe(200);
    expect(first.body.items.length).toBeGreaterThan(0);
    expect(second.body.items.map((i: any) => i.question.id)).toEqual(first.body.items.map((i: any) => i.question.id));

    for (const { question } of first.body.items.filter((i: any) => i.question.format === 'mcq')) await answer(question.id, key(question.id).correct);
    const open = first.body.items.find((i: any) => i.question.format === 'open');
    const rubric = JSON.parse((db.prepare('SELECT rubric FROM questions WHERE id = ?').get(open.question.id) as any).rubric) as string[];
    await answer(open.question.id, rubric.join(' '));
    const after = (await request('GET', '/api/arena/runs')).body.runs.find((r: any) => r.lake === 'personal').sections[0];
    expect(after).toMatchObject({ answered: first.body.items.length, passed: true });
  });

  it('keeps AI-written questions personal and out of the shared bank', async () => {
    const rows = db.prepare(`SELECT layer, review_status, created_by, user_id, source_chunk_id FROM questions WHERE layer = 'personal'`).all() as any[];
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r).toMatchObject({ review_status: 'needs_review', created_by: 'ai', user_id: DEMO });
    expect(rows.every(r => r.source_chunk_id !== null)).toBe(true);
    const admin = (await request('GET', '/api/admin/questions')).body.questions as any[];
    expect(admin).toHaveLength(60);
  });

  it("never serves another student's passages or questions", async () => {
    const sourceId = await ingestSource(db, {
      userId: OTHER, lake: 'personal', type: 'article', url: null, title: 'Other notes', text: PASSAGE.text,
      reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
    }, { embedder: localEmbedder, skills: loadSkills(db) });
    const chunk = db.prepare('SELECT id FROM chunks WHERE source_id = ?').get(sourceId) as any;
    expect((await request('POST', `/api/arena/runs/sections/${chunk.id}`)).status).toBe(404);
    db.prepare(`INSERT INTO questions (user_id, skill_id, case_type, difficulty, story_points, format, prompt, options, answer_key, layer, source_chunk_id, review_status, created_by)
      VALUES (?, 'market-entry', 'market-entry', 1, 1, 'mcq', 'Theirs', '["a","b"]', '{"correct":0}', 'personal', ?, 'needs_review', 'ai')`).run(OTHER, chunk.id);
    const theirs = (db.prepare(`SELECT id FROM questions WHERE prompt = 'Theirs'`).get() as any).id;
    expect((await answer(theirs, 0)).status).toBe(404);
  });
});
