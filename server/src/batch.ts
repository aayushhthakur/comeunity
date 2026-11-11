import { config } from '@comeunity/shared';
import type { DB } from './db';
import { skillRatings } from './arena/score';
import { expectedScore, questionStartRating } from './engine/elo';

const median = (sorted: number[]) => {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// Readiness across every student, for the placement team. Readiness on a skill is
// the score the adaptive rating model expects from that student on a reference
// question, the same measure the student's own graph uses.
export function batchReadiness(db: DB) {
  const { readyScore, binWidth, atRiskSkills } = config.batch;
  const reference = questionStartRating(config.graph.referenceDifficulty);
  const skills = db.prepare('SELECT id, name FROM skills ORDER BY name').all() as { id: string; name: string }[];
  const users = db.prepare(`SELECT id, name, is_synthetic AS synthetic FROM users WHERE owner_type = 'student' ORDER BY id`).all() as { id: number; name: string; synthetic: number }[];
  const bins = Math.round(1 / binWidth);

  const students = users.map(u => {
    const ratings = skillRatings(db, u.id);
    const readiness = Object.fromEntries(skills.map(s => [s.id, expectedScore(ratings[s.id], reference)]));
    const below = skills.filter(s => readiness[s.id] < readyScore);
    const weakest = skills.reduce((a, b) => (readiness[b.id] < readiness[a.id] ? b : a));
    return {
      userId: u.id, name: u.name, synthetic: Boolean(u.synthetic), readiness,
      average: skills.reduce((sum, s) => sum + readiness[s.id], 0) / skills.length,
      belowCount: below.length, below: below.map(s => s.id), weakestSkill: weakest.id,
    };
  });

  const perSkill = skills.map(s => {
    const scores = students.map(st => st.readiness[s.id]).sort((a, b) => a - b);
    const distribution = Array.from({ length: bins }, () => 0);
    for (const score of scores) distribution[Math.min(bins - 1, Math.floor(score / binWidth))]++;
    return {
      skillId: s.id, name: s.name, median: median(scores), min: scores[0], max: scores[scores.length - 1],
      distribution, ready: scores.filter(x => x >= readyScore).length, below: scores.filter(x => x < readyScore).length,
    };
  }).sort((a, b) => a.median - b.median);

  return {
    students: students.length,
    synthetic: students.filter(s => s.synthetic).length,
    readyScore, binWidth, atRiskSkills,
    referenceDifficulty: config.graph.referenceDifficulty,
    skills: perSkill,
    atRisk: students.filter(s => s.belowCount >= atRiskSkills).sort((a, b) => b.belowCount - a.belowCount || a.average - b.average)
      .map(({ readiness, ...s }) => s),
  };
}
