import { describe, expect, it } from 'vitest';
import { contextOf, readable, sectionsOf, splitDocument } from '../src/lake/chunk';

// Two headings, so the text is cut by structure.
const notes = (text: string) => `# Before\n\n${long('before', 9)}\n\n# Notes\n\n${text}`;
const inNotes = (text: string, size?: number, overlap?: number) => splitDocument(notes(text), size, overlap).filter(p => p.section === 'Notes');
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

  it('starts every passage at the start of a sentence, in a section with no line breaks', () => {
    for (const p of inNotes(long('one long section', 200), 500, 100)) expect(p.text).toMatch(/^(# Notes )?Sentence \d+ is/);
  });

  it('repeats whole sentences as overlap, and loses none', () => {
    const passages = inNotes(long('overlap', 60), 400, 80);
    for (let i = 1; i < passages.length; i++) expect(passages[i].place!.start).toBeLessThan(passages[i - 1].place!.end);
    for (let i = 0; i < 60; i++) expect(passages.some(p => p.text.includes(`Sentence ${i} is about overlap.`))).toBe(true);
  });

  it('keeps a table whole, with its line breaks', () => {
    const table = ['| Option | Cost |', '|---|---|', ...Array.from({ length: 30 }, (_, i) => `| Option ${i} | ${i * 10} |`)].join('\n');
    const passages = inNotes(`${long('costs')}\n\n${table}\n\n${long('after')}`, 400, 80);
    const holding = passages.filter(p => p.text.includes('| Option 0 |'));
    expect(holding).toHaveLength(1);
    expect(holding[0].text).toContain('| Option 29 | 290 |');
    expect(holding[0].text).toContain('\n');
  });

  it('gives positions that read back as the passage', () => {
    const body = `Intro line.\n\n## Part one\n${long('one')}\n\n## Part two\n${long('traps')}`;
    for (const p of splitDocument(body, 300, 60)) {
      const { start, end, sectionStart, sectionEnd } = p.place!;
      expect(readable(body.slice(start, end))).toBe(p.text);
      expect(sectionStart).toBeLessThanOrEqual(start);
      expect(sectionEnd).toBeGreaterThanOrEqual(end);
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

describe('a document without headings', () => {
  it('is cut into even blocks with no section, whatever labels it has', () => {
    const script = `FACTS:\n${long('facts')}\nGOOD ANSWER (debrief only):\n${long('the answer')}`;
    const passages = splitDocument(script);
    expect(passages.length).toBeGreaterThan(2);
    expect(passages.every(p => p.section === null && p.place === null && p.text.length <= 800)).toBe(true);
    expect(passages.some(p => p.text.includes('facts') && p.text.includes('GOOD ANSWER'))).toBe(true);
  });
});

describe('faults found on real notes', () => {
  it('does not take a table\'s first row for a heading', () => {
    const sections = splitDocument(notes(`# Topic | Marks\n\n${long('topics', 9)}\n\n# After\n\n${long('after', 9)}`)).map(p => p.section);
    expect(new Set(sections)).toEqual(new Set(['Before', 'Notes', 'After']));
  });

  it('keeps an exhibit\'s first row with its table', () => {
    const exhibit = ['  Q3 [exhibit]    | Item | Client |', ...Array.from({ length: 20 }, (_, i) => `                  | Row ${i} | ${i} |`)].join('\n');
    const holding = inNotes(`${long('first')}\n${exhibit}\n${long('after')}`, 400, 0).filter(p => /Q3|Row \d/.test(p.text));
    expect(holding).toHaveLength(1);
  });

  it('never stores a heading alone', () => {
    const table = Array.from({ length: 40 }, (_, i) => `| Row ${i} | ${'x'.repeat(20)} |`).join('\n');
    for (const p of splitDocument(`# Notes\n\n${long('notes')}\n\n## Terms\n${table}`)) expect(p.text.length).toBeGreaterThan(100);
  });

  it('names both parts when a short section joins the next', () => {
    const body = `# Case\n\n## Dead ends\nNone.\n\n## Good answer\n${long('it', 9)}\n\n## Notes\n${long('notes', 9)}`;
    expect(splitDocument(body)[0].section).toBe('Case › Dead ends / Good answer');
  });
});

describe('contextOf', () => {
  it('returns a short section whole', () => {
    const body = `# A\n${long('a', 9)}\n# B\n${long('b', 9)}`;
    const p = splitDocument(body, 60, 0).at(-1)!;
    const c = contextOf(body, p.place!, 1000);
    expect(readable(body.slice(c.start, c.end))).toBe(readable(`# B\n${long('b', 9)}`));
  });

  it('returns whole sentences around a passage in a long section, within the limit', () => {
    const body = notes(long('one topic', 300));
    const p = splitDocument(body, 400, 80)[10];
    const c = contextOf(body, p.place!, 1200);
    const text = readable(body.slice(c.start, c.end));
    expect(text).toContain(p.text);
    expect(text.length).toBeGreaterThan(900);
    expect(text.length).toBeLessThanOrEqual(1200);
    expect(text).toMatch(/^Sentence \d+ .*\.$/);
  });
});
