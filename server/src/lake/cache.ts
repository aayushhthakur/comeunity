import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Tags } from './tag';

// Embeddings and tags keyed by content hash, committed to the repo. A fresh clone
// seeds with no key, and the LLM is called only for content that changed.

export interface CacheEntry {
  embedding: string; // base64 of a Float32Array
  embedModel: string;
  tags: Tags;
  tagger: string;
}

export type LakeCache = Record<string, CacheEntry>;

export function contentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export function loadCache(path: string): LakeCache {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

export function saveCache(path: string, cache: LakeCache) {
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path, `${JSON.stringify(sorted, null, 1)}\n`);
}
