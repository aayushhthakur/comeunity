import { describe, it, expect } from 'vitest';
import { chunkText } from '../src/lake/chunk';
import { cosine, toBlob, fromBlob } from '../src/lake/vector';

describe('chunkText', () => {
  it('returns nothing for empty text', () => {
    expect(chunkText('   ')).toEqual([]);
  });

  it('keeps short text whole', () => {
    expect(chunkText('One short sentence.')).toEqual(['One short sentence.']);
  });

  it('respects the size limit, overlaps, and covers the whole text', () => {
    const sentences = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} talks about market entry barriers.`);
    const chunks = chunkText(sentences.join(' '), 400, 80);
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(400);
    expect(chunks[0].startsWith('Sentence number 0')).toBe(true);
    expect(chunks.at(-1)!.endsWith('Sentence number 59 talks about market entry barriers.')).toBe(true);
    for (const sentence of sentences) expect(chunks.some(c => c.includes(sentence))).toBe(true);
  });

  it('prefers to end on a sentence boundary', () => {
    const text = Array.from({ length: 20 }, () => 'Barriers to entry shape the decision.').join(' ');
    expect(chunkText(text, 200, 40)[0].endsWith('.')).toBe(true);
  });

  it('always terminates on text with no spaces', () => {
    expect(chunkText('x'.repeat(2000), 300, 50).length).toBeGreaterThan(1);
  });
});

describe('vectors', () => {
  it('computes cosine similarity', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([1, 0], [-1, 0])).toBeCloseTo(-1);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });

  it('refuses vectors of different lengths', () => {
    expect(() => cosine([1], [1, 2])).toThrow();
  });

  it('round-trips through a blob', () => {
    expect([...fromBlob(toBlob([0.5, -1, 2]))]).toEqual([0.5, -1, 2]);
  });
});
