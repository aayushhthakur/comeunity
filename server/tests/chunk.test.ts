import { describe, expect, it } from 'vitest';
import { contextOf, readable, sectionsOf, splitDocument } from '../src/lake/chunk';

const long = (topic: string, n = 40) => Array.from({ length: n }, (_, i) => `Sentence ${i} is about ${topic}.`).join(' ');

describe('splitDocument', () => {
  it('never runs a passage across two headings, and names the headings above it', () => {
    const body = `# Growth\n\n${long('growth')}\n\n## Ansoff\n\n${long('ansoff')}\n\n# Pricing\n\n${long('pricing')}`;
    const passages = splitDocument(body, 400, 80);
    expect(new Set(passages.map(p => p.section))).toEqual(new Set(['Growth', 'Growth › Ansoff', 'Pricing']));
    for (const p of passages) {
      expect(['growth', 'ansoff', 'pricing'].filter(t => p.text.includes(`about ${t}`))).toHaveLength(1);
      expect(p.text.length).toBeLessThanOrEqual(400);
    }
  });

  it('starts every passage at the start of a sentence, in text with no line breaks', () => {
    for (const p of splitDocument(long('one long video', 200), 500, 100)) expect(p.text).toMatch(/^Sentence \d+ is/);
  });

  it('repeats whole sentences as overlap, and loses none', () => {
    const body = long('overlap', 60);
    const passages = splitDocument(body, 400, 80);
    for (let i = 1; i < passages.length; i++) expect(passages[i].start).toBeLessThan(passages[i - 1].end);
    for (let i = 0; i < 60; i++) expect(passages.some(p => p.text.includes(`Sentence ${i} is about overlap.`))).toBe(true);
  });

  it('keeps a table whole, with its line breaks', () => {
    const table = ['| Option | Cost |', '|---|---|', ...Array.from({ length: 30 }, (_, i) => `| Option ${i} | ${i * 10} |`)].join('\n');
    const passages = splitDocument(`# Costs\n\n${long('costs')}\n\n${table}\n\n${long('after')}`, 400, 80);
    const holding = passages.filter(p => p.text.includes('| Option 0 |'));
    expect(holding).toHaveLength(1);
    expect(holding[0].text).toContain('| Option 29 | 290 |');
    expect(holding[0].text).toContain('\n');
  });

  it('gives positions that read back as the passage', () => {
    const body = `Intro line.\n\n## Part one\n${long('one')}\n\nTRAPS:\n${long('traps')}`;
    for (const p of splitDocument(body, 300, 60)) {
      expect(readable(body.slice(p.start, p.end))).toBe(p.text);
      expect(p.sectionStart).toBeLessThanOrEqual(p.start);
      expect(p.sectionEnd).toBeGreaterThanOrEqual(p.end);
    }
  });

  it('covers the document without gaps between sections', () => {
    const body = `# A\n\n## B\n\n${long('b', 9)}\n\n# C\nmore`;
    const sections = sectionsOf(body);
    expect(sections.map(s => s.heading)).toEqual(['A › B', 'C']);
    expect(sections[0].start).toBe(0);
    expect(sections[0].end).toBe(sections[1].start);
    expect(sections[1].end).toBe(body.length);
  });
});

describe('casebook scripts', () => {
  const script = ['```', 'CASE-ID:   X-1', 'TYPE:      Profitability', 'SOURCE:    made up', '', 'FACTS:',
    ...Array.from({ length: 12 }, (_, i) => `  F${i} [cost]  Fact number ${i} about the made-up firm and what it pays for things.\n                 UNLOCKS ON: asking about ${i}`),
    'DEAD ENDS:', `  ${long('a wrong turn', 9)}`, 'GOOD ANSWER (debrief only):', `  ${long('the right answer', 9)}`, '```'].join('\n');

  it('keeps the model answer apart from the dead ends, each under its own label', () => {
    const passages = splitDocument(script);
    const answer = passages.filter(p => p.text.includes('the right answer'));
    expect(answer).toHaveLength(1);
    expect(answer[0].section).toBe('GOOD ANSWER');
    expect(answer[0].text).not.toContain('wrong turn');
    expect(passages.find(p => p.text.includes('wrong turn'))!.section).toBe('DEAD ENDS');
  });

  it('joins one-line labels, and leaves out the code fence', () => {
    const passages = splitDocument(script);
    expect(passages[0].text).toContain('CASE-ID: X-1 TYPE: Profitability');
    expect(passages.some(p => p.text.includes('```'))).toBe(false);
    expect(passages.some(p => p.section?.includes('UNLOCKS'))).toBe(false);
  });
});

describe('faults found on real notes', () => {
  it('does not take a table\'s first row for a heading', () => {
    expect(splitDocument(`# Topic | Marks\n\n${long('topics', 9)}`)[0].section).toBeNull();
  });

  it('keeps an exhibit\'s first row with its table', () => {
    const exhibit = ['  Q3 [exhibit]    | Item | Client |', ...Array.from({ length: 20 }, (_, i) => `                  | Row ${i} | ${i} |`)].join('\n');
    const holding = splitDocument(`${long('before')}\n${exhibit}\n${long('after')}`, 400, 0).filter(p => /Q3|Row \d/.test(p.text));
    expect(holding).toHaveLength(1);
  });

  it('never stores a heading alone', () => {
    const table = Array.from({ length: 40 }, (_, i) => `| Row ${i} | ${'x'.repeat(20)} |`).join('\n');
    for (const p of splitDocument(`# Notes\n\n${long('notes')}\n\n## Terms\n${table}`)) expect(p.text.length).toBeGreaterThan(100);
  });

  it('names both parts when a short section joins the next', () => {
    const body = `# Case\n\n## Dead ends\nNone.\n\n## Good answer\n${long('it', 9)}`;
    expect(splitDocument(body)[0].section).toBe('Case › Dead ends / Good answer');
  });
});

describe('contextOf', () => {
  it('returns a short section whole', () => {
    const body = `# A\n${long('a', 9)}\n# B\n${long('b', 9)}`;
    const p = splitDocument(body, 60, 0).at(-1)!;
    const c = contextOf(body, p, 1000);
    expect(readable(body.slice(c.start, c.end))).toBe(readable(`# B\n${long('b', 9)}`));
  });

  it('returns whole sentences around a passage in a long section, within the limit', () => {
    const body = long('video', 300);
    const p = splitDocument(body, 400, 80)[10];
    const c = contextOf(body, p, 1200);
    const text = readable(body.slice(c.start, c.end));
    expect(text).toContain(p.text);
    expect(text.length).toBeGreaterThan(900);
    expect(text.length).toBeLessThanOrEqual(1200);
    expect(text).toMatch(/^Sentence \d+ .*\.$/);
  });
});
