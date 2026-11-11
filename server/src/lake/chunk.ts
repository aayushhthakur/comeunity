import { config } from '@comeunity/shared';

// Split text into overlapping passages, preferring sentence boundaries so a
// grounded question can cite a passage that reads whole.
export function chunkText(
  text: string,
  size: number = config.lake.chunkSize,
  overlap: number = config.lake.chunkOverlap,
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
