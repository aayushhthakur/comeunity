import { config } from '@comeunity/shared';

// Cuts a document into passages, in one of two ways.
// A document with headings (course notes) is cut at them first, so no passage runs across
// two topics, then inside a long section at the biggest natural break that fits: paragraph,
// line, sentence, space. Its passages know their section, which can be read back later.
// A document without headings (a video, a casebook script, most PDFs) is cut into even,
// overlapping blocks. On a real library, cutting those by structure found fewer answers:
// see "Ask Context/Architecture log.md" before changing it.

export interface Passage {
  text: string;
  // The headings above the passage, outermost first ("Market entry › Barriers"), or null.
  section: string | null;
  // Where the passage and its section start and end in the document's text. Null in a
  // document without headings, whose passages are read as they are.
  place: Place | null;
}
export interface Place { start: number; end: number; sectionStart: number; sectionEnd: number }

interface Span { start: number; end: number }
interface Section extends Span { heading: string | null }
// A section while it is being found: the headings of each part joined into it.
interface Part extends Span { paths: string[][] }

const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*$/;
// A row ends in a bar and has another; an exhibit's first row may follow its name.
const TABLE_ROW = /\|.*\|[ \t]*$/;
const MAX_TITLE = 100;
const MAX_NAMES = 3;

function headingOf(line: string): { level: number; title: string } | null {
  const hash = line.match(HEADING);
  if (!hash) return null;
  const title = hash[2].replace(/[*_`]/g, '').trim();
  // A rule ("### ---") is not a heading, nor is a table's first row ("# Topic | Marks").
  if (!/\p{L}/u.test(title) || title.includes(' | ')) return null;
  return { level: hash[1].length, title: title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE).trimEnd()}…` : title };
}

// The document's sections, in order and without gaps. A heading with nothing under it
// before the next one belongs to the section that follows. A very short section joins the
// next one, and the two share a name, so a wrong turn is never filed as the right answer.
export function sectionsOf(body: string): Section[] {
  const sections: Part[] = [];
  const open: { level: number; title: string }[] = [];
  let current: Part = { start: 0, end: 0, paths: [] };
  let hasText = false;
  for (let at = 0; at < body.length;) {
    const stop = body.indexOf('\n', at);
    const next = stop < 0 ? body.length : stop + 1;
    const line = body.slice(at, stop < 0 ? body.length : stop).trimEnd();
    const heading = headingOf(line);
    if (heading) {
      if (hasText) {
        sections.push({ ...current, end: at });
        current = { start: at, end: at, paths: [] };
        hasText = false;
      }
      while (open.length && open.at(-1)!.level >= heading.level) open.pop();
      open.push(heading);
      current.paths = [open.map(h => h.title)];
    } else if (line) {
      hasText = true;
    }
    at = next;
  }
  sections.push({ ...current, end: body.length });

  const joined: Part[] = [];
  for (const section of sections) {
    const last = joined.at(-1);
    if (last && last.end - last.start < config.lake.minSection) {
      last.end = section.end;
      last.paths.push(...section.paths);
    } else {
      joined.push({ ...section, paths: [...section.paths] });
    }
  }
  return joined.map(({ start, end, paths }) => ({ start, end, heading: nameOf(paths) }));
}

// The headings the parts share, then each part's own: "Notes › Dead ends / Good answer".
function nameOf(paths: string[][]): string | null {
  if (paths.length < 2) return paths[0]?.join(' › ') ?? null;
  let shared = 0;
  while (paths.every(p => p.length > shared + 1 && p[shared] === paths[0][shared])) shared++;
  const own = [...new Set(paths.map(p => p.slice(shared).join(' › ')))];
  const names = own.length > MAX_NAMES ? [own[0], '…', own.at(-1)!] : own;
  return [...paths[0].slice(0, shared), names.join(' / ')].join(' › ');
}

// Ends of paragraphs, lines, sentences and words, from the biggest break to the smallest.
const BREAKS = [/\n[ \t]*\n\s*/g, /\n/g, /[.!?।]["'”’)\]]*\s+/g, /\s+/g];

// Pieces of at most `size` characters that together cover the span, each cut at the
// biggest break that makes it fit. Text with no break at all is cut at `size`.
function pieces(body: string, span: Span, size: number, level = 0): Span[] {
  if (span.end - span.start <= size) return [span];
  if (level === BREAKS.length) {
    const cut: Span[] = [];
    for (let at = span.start; at < span.end; at += size) cut.push({ start: at, end: Math.min(at + size, span.end) });
    return cut;
  }
  const out: Span[] = [];
  let start = span.start;
  const text = body.slice(span.start, span.end);
  for (const found of text.matchAll(BREAKS[level])) {
    const end = span.start + found.index + found[0].length;
    if (end > start) out.push({ start, end });
    start = end;
  }
  if (start < span.end) out.push({ start, end: span.end });
  return out.flatMap(piece => pieces(body, piece, size, level + 1));
}

// A table is kept in one piece while it is no longer than `tableMax`; anything else, and a
// longer table, is cut by pieces().
function blocks(body: string, section: Section, size: number, tableMax: number): Span[] {
  const out: Span[] = [];
  let table: Span | null = null;
  let prose: Span | null = null;
  const close = () => {
    if (prose) out.push(...pieces(body, prose, size));
    if (table) out.push(...(table.end - table.start <= tableMax ? [table] : pieces(body, table, size)));
    prose = table = null;
  };
  for (let at = section.start; at < section.end;) {
    const stop = body.indexOf('\n', at);
    const next = stop < 0 || stop + 1 > section.end ? section.end : stop + 1;
    const row = TABLE_ROW.test(body.slice(at, next).replace(/\n$/, ''));
    if (row ? prose : table) close();
    const into: Span | null = row ? table : prose;
    if (into) into.end = next;
    else if (row) table = { start: at, end: next };
    else prose = { start: at, end: next };
    at = next;
  }
  close();
  return out;
}

// The sentences at the end of a span that fit in `overlap`, as the start of the next passage.
function overlapStart(body: string, span: Span, overlap: number): number {
  const text = body.slice(span.start, span.end);
  let from = span.end;
  for (const found of text.matchAll(/[.!?।]["'”’)\]]*\s+|\n+/g)) {
    const at = span.start + found.index + found[0].length;
    if (at < span.end && span.end - at <= overlap) { from = at; break; }
  }
  return from;
}

// Line breaks matter only in a table; prose reads as one line, as it is quoted.
export const readable = (text: string) => (text.split('\n').some(line => TABLE_ROW.test(line))
  ? text.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()
  : text.replace(/\s+/g, ' ').trim());

// Even blocks of at most `size` characters, each ending at a sentence if one is near and
// repeating the last `overlap` characters of the block before.
function evenChunks(
  text: string,
  size: number,
  overlap: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const stop = clean.lastIndexOf('. ', end);
      if (stop > start + size / 2) end = stop + 1;
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    const next = end - overlap;
    const space = clean.indexOf(' ', next);
    const resume = space > next && space < end ? space + 1 : next;
    start = Math.max(start + 1, resume); // always advance, whatever the overlap
  }
  return chunks;
}

export function splitDocument(
  body: string,
  size: number = config.lake.chunkSize,
  overlap: number = config.lake.chunkOverlap,
): Passage[] {
  const sections = sectionsOf(body);
  if (sections.filter(s => s.heading).length < 2) return evenChunks(body, size, overlap).map(text => ({ text, section: null, place: null }));
  const passages: Passage[] = [];
  for (const section of sections) {
    const spans: Span[] = [];
    let last: Span | null = null;
    for (const piece of blocks(body, section, size, size * config.lake.tableFactor)) {
      if (last && piece.end - last.start <= size) { last.end = piece.end; continue; }
      // The next passage opens with the last sentences of this one, if there is room.
      const from: number = last ? overlapStart(body, last, overlap) : piece.start;
      last = { start: piece.end - from <= size ? from : piece.start, end: piece.end };
      spans.push(last);
    }
    // A scrap left at the end of a section joins the passage before it.
    const tail = spans.at(-1);
    const before = spans.at(-2);
    if (tail && before && readable(body.slice(before.end, tail.end)).length < config.lake.minPassage) {
      before.end = tail.end;
      spans.pop();
    }
    // So does one at its start, such as a heading alone: it joins the passage after it.
    if (spans.length > 1 && readable(body.slice(spans[0].start, spans[0].end)).length < config.lake.minPassage) {
      spans[1].start = spans[0].start;
      spans.shift();
    }
    for (const span of spans) {
      const text = readable(body.slice(span.start, span.end));
      if (text) passages.push({ text, section: section.heading, place: { ...span, sectionStart: section.start, sectionEnd: section.end } });
    }
  }
  return passages;
}

// Only the passages' text.
export const chunkText = (text: string, size?: number, overlap?: number): string[] => splitDocument(text, size, overlap).map(p => p.text);

// A passage's place as the four columns it is stored in.
export const placeOf = ({ place }: Passage) => [place?.start ?? null, place?.end ?? null, place?.sectionStart ?? null, place?.sectionEnd ?? null];

// What the writer reads for a passage: its whole section when that fits in `max`
// characters, else the part of the section around the passage, cut at sentence ends.
export function contextOf(body: string, p: Place, max: number): Span {
  if (p.sectionEnd - p.sectionStart <= max) return { start: p.sectionStart, end: p.sectionEnd };
  let { start, end } = p;
  const parts = sentences(body, p.sectionStart, p.sectionEnd);
  let before = parts.filter(s => s.end <= start).length - 1;
  let after = parts.findIndex(s => s.start >= end);
  for (let grew = true; grew;) {
    grew = false;
    if (after >= 0 && after < parts.length && parts[after].end - start <= max) { end = parts[after++].end; grew = true; }
    if (before >= 0 && end - parts[before].start <= max) { start = parts[before--].start; grew = true; }
  }
  return { start, end };
}

function sentences(body: string, start: number, end: number): Span[] {
  const out: Span[] = [];
  let from = start;
  for (const found of body.slice(start, end).matchAll(/[.!?।]["'”’)\]]*\s+|\n+/g)) {
    const at = start + found.index + found[0].length;
    out.push({ start: from, end: at });
    from = at;
  }
  if (from < end) out.push({ start: from, end });
  return out;
}
