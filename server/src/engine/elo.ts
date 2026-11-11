import { config } from '@comeunity/shared';

// Adaptive rating model, Elo-style: the student has a rating per skill, each
// question has a difficulty rating, and both move after every answer. This is
// not reinforcement learning: there is no policy, reward signal or training.

export function expectedScore(studentRating: number, questionRating: number): number {
  return 1 / (1 + 10 ** ((questionRating - studentRating) / 400));
}

// score is 0..1. A student who beats the expectation goes up and the question
// goes down; the reverse when they fall short.
export function updateRatings(studentRating: number, questionRating: number, score: number) {
  const expected = expectedScore(studentRating, questionRating);
  return {
    student: studentRating + config.rating.studentK * (score - expected),
    question: questionRating + config.rating.questionK * (expected - score),
  };
}

export function questionStartRating(difficulty: number): number {
  return config.rating.difficultyBase + (difficulty - 3) * config.rating.difficultyStep;
}
