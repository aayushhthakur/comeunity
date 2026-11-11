import { describe, it, expect } from 'vitest';
import { seedEdges, seedPrimers, seedQuestions, seedSkills } from '../src/seed/content';
import { contentHash, loadCache } from '../src/lake/cache';
import { chunkText } from '../src/lake/chunk';
import { CACHE_PATH } from '../src/seed/content';

describe('seed content', () => {
  const skills = new Set(seedSkills().map(s => s.id));
  const questions = seedQuestions();

  it('has the nine consulting skills', () => {
    expect(skills.size).toBe(9);
  });

  it('only links skills that exist', () => {
    for (const e of seedEdges()) {
      expect(skills.has(e.from), e.from).toBe(true);
      expect(skills.has(e.to), e.to).toBe(true);
    }
  });

  it('has 60 well-formed questions, all marked for review', () => {
    expect(questions).toHaveLength(60);
    for (const q of questions) {
      expect(skills.has(q.skill), q.slug).toBe(true);
      expect(q.difficulty, q.slug).toBeGreaterThanOrEqual(1);
      expect(q.difficulty, q.slug).toBeLessThanOrEqual(5);
      expect(q.review_status).toBe('needs_review');
      expect(q.created_by).toBe('ai');
      const key = q.answer_key as any;
      if (q.format === 'mcq') {
        expect(q.options!.length, q.slug).toBeGreaterThanOrEqual(2);
        expect(q.options![key.correct], q.slug).toBeDefined();
      }
      if (q.format === 'numeric') expect(typeof key.value, q.slug).toBe('number');
      if (q.format === 'open') expect(q.rubric!.length, q.slug).toBeGreaterThanOrEqual(3);
    }
  });

  it('spreads questions across every difficulty and format', () => {
    expect(new Set(questions.map(q => q.difficulty)).size).toBe(5);
    expect(new Set(questions.map(q => q.format))).toEqual(new Set(['mcq', 'numeric', 'open']));
  });

  it('has about 25 primers, each marked for review', () => {
    const primers = seedPrimers();
    expect(primers).toHaveLength(25);
    for (const p of primers) {
      expect(skills.has(p.skill), p.slug).toBe(true);
      expect(p.review_status).toBe('needs_review');
      expect(p.body.length, p.slug).toBeGreaterThan(500);
    }
  });

  it('has every primer passage in the committed cache, so a fresh clone needs no key', () => {
    const cache = loadCache(CACHE_PATH);
    for (const primer of seedPrimers()) {
      for (const text of chunkText(primer.body)) expect(cache[contentHash(text)], primer.slug).toBeDefined();
    }
  });
});
