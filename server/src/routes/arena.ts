import { Router } from 'express';
import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { studentId } from '../auth';
import { cardForSkill, dailySet, dailySetCard } from '../arena/dailySet';
import { chunkQuestions, ensureChunkQuestions, testableChunks } from '../arena/generate';
import { latestAttempt, loadQuestion, publicQuestion } from '../arena/questions';
import { grade, parseAnswer, recordAttempt, xpSummary } from '../arena/score';
import { chatJSON, llmConfigured } from '../llm';
import { applyAnswerToCard, dueRetests } from '../sprint/progress';
import { loadBoard } from './sprint';

// Generate, evaluate and update. Answers are scored and stored here, with XP and
// the adaptive ratings, and a card that meets its mastery bar moves to Done.
export function arenaRoutes(db: DB) {
  const router = Router();
  const chat = () => (llmConfigured() ? chatJSON : null);

  // A captured source, or a professor's, as a run of passages, each with its own short test.
  // A professor's passage is tested but not shown: only the student's own lake can be read.
  const runs = (userId: number) => {
    const bySource = new Map<number, { sourceId: number; title: string; lake: string; capturedAt: string; sections: any[] }>();
    for (const chunk of testableChunks(db, userId)) {
      const questions = chunkQuestions(db, userId, chunk.chunkId);
      const attempts = questions.map(q => latestAttempt(db, userId, q.id));
      const run = bySource.get(chunk.sourceId) ?? { sourceId: chunk.sourceId, title: chunk.title, lake: chunk.lake, capturedAt: chunk.capturedAt, sections: [] };
      run.sections.push({
        chunkId: chunk.chunkId, number: run.sections.length + 1, skillId: chunk.skillId,
        opening: chunk.lake === 'personal' ? chunk.text.slice(0, config.feed.excerptChars) : '',
        questions: questions.length,
        answered: attempts.filter(Boolean).length,
        // Passed once every question's latest answer is correct.
        passed: questions.length > 0 && attempts.every(a => a?.correct === 1),
      });
      bySource.set(chunk.sourceId, run);
    }
    return [...bySource.values()];
  };

  router.get('/today', async (_req, res, next) => {
    const userId = studentId(res);
    try {
      res.json({ ...(await dailySet(db, userId, chat())), xp: xpSummary(db, userId), llmConfigured: llmConfigured() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/runs', (_req, res) => {
    const userId = studentId(res);
    res.json({ runs: runs(userId), skills: db.prepare('SELECT id, name FROM skills ORDER BY name').all(), xp: xpSummary(db, userId) });
  });

  // Entering a passage writes its questions the first time, then reuses them.
  router.post('/runs/sections/:chunkId', async (req, res, next) => {
    const userId = studentId(res);
    try {
      const chunk = testableChunks(db, userId).find(c => c.chunkId === Number(req.params.chunkId));
      if (!chunk) return res.status(404).json({ error: 'No such passage.' });
      const questions = await ensureChunkQuestions(db, userId, chunk.chunkId, chat());
      if (!questions.length) return res.status(409).json({ error: 'This passage is too thin to write questions from.' });
      res.json({
        sourceId: chunk.sourceId, title: chunk.title, chunkId: chunk.chunkId, skillId: chunk.skillId,
        items: questions.map(q => ({ question: publicQuestion(db, q), attempt: latestAttempt(db, userId, q.id) })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/answer', async (req, res, next) => {
    const userId = studentId(res);
    try {
      const question = loadQuestion(db, userId, Number(req.body?.questionId));
      if (!question) return res.status(404).json({ error: 'No such question.' });
      const parsed = parseAnswer(question, req.body?.answer);
      if ('error' in parsed) return res.status(400).json({ error: parsed.error });

      const graded = await grade(db, userId, question, parsed.value, chat());
      // An answer counts towards the card it was set for, else the open card on its skill.
      const setCard = dailySetCard(db, userId, question.id);
      const cardId = setCard !== undefined ? setCard
        : cardForSkill(db, userId, question.skill_id) ?? dueRetests(db, userId).find(c => c.skillIds.includes(question.skill_id))?.id ?? null;
      const recorded = recordAttempt(db, userId, question, cardId, parsed.value, graded);
      // Update: a met mastery bar moves the card to Done; a due re-test is passed or reopens it.
      const cardChange = cardId === null ? null : applyAnswerToCard(db, userId, cardId, graded.score);
      const card = cardId === null ? null : loadBoard(db, userId).find(c => c.id === cardId) ?? null;
      res.status(201).json({
        questionId: question.id,
        score: graded.score, correct: graded.correct, gradedBy: graded.gradedBy,
        feedback: graded.feedback, citation: graded.citation, reveal: graded.reveal,
        xpAwarded: recorded.xpAwarded, alreadyPaid: recorded.alreadyPaid, skillRating: recorded.skillRating,
        xp: xpSummary(db, userId),
        card: card && { id: card.id, title: card.title, status: card.status, mastery: card.mastery },
        cardChange,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
