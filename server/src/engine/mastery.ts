import { config } from '@comeunity/shared';

export interface CardAttempt {
  questionId: number;
  difficulty: number;
  score: number;      // 0..1
  answeredAt: string; // ISO
}

// Questions required on a card scale with its story points. A value between two
// mapped sizes uses the next size up; above the largest uses the largest.
export function requiredQuestions(storyPoints: number): number {
  const map = config.mastery.requiredQuestionsByPoints;
  const sizes = Object.keys(map).map(Number).sort((a, b) => a - b);
  const size = sizes.find(s => s >= storyPoints) ?? sizes[sizes.length - 1];
  return map[size];
}

// A card is Done when the student scores at or above the bar across the card's
// questions, including at least one hard question. Reading never counts. Only
// the latest attempt per question counts, so a retried question replaces its score.
export function evaluateMastery(attempts: CardAttempt[], storyPoints: number) {
  const latest = new Map<number, CardAttempt>();
  for (const a of attempts) {
    const seen = latest.get(a.questionId);
    if (!seen || a.answeredAt > seen.answeredAt) latest.set(a.questionId, a);
  }
  const counted = [...latest.values()];
  const required = requiredQuestions(storyPoints);
  const average = counted.length ? counted.reduce((sum, a) => sum + a.score, 0) / counted.length : 0;
  const hasHardQuestion = counted.some(a => a.difficulty >= config.mastery.hardDifficulty);
  return {
    answered: counted.length,
    required,
    average,
    hasHardQuestion,
    met: counted.length >= required && average >= config.mastery.minAverageScore && hasHardQuestion,
  };
}
