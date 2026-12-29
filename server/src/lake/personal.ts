import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { getEmbedder } from '../llm';
import { matchSourceToCards } from '../sprint/match';
import { refreshPersonalEdges } from './edges';
import { ingestSource, loadSkills, sourceAlignment, type IngestProgress } from './ingest';
import { labelInBackground } from './label';
import { summariseInBackground } from './summary';

export const CAPTURE_TYPES = ['youtube', 'article', 'pdf', 'doc', 'slides'] as const;
export type CaptureType = (typeof CAPTURE_TYPES)[number];

export interface PersonalInput {
  title: string;
  type: CaptureType;
  text: string;
  url?: string | null;
  // Part of a page, or a file: stored once per text, not once per URL.
  excerpt?: boolean;
}

// Why this text can't be stored, or null if it can.
export function textProblem(text: string): { status: number; error: string } | null {
  if (text.length < config.capture.minChars) {
    return { status: 400, error: `That is too short to be useful. Send at least ${config.capture.minChars} characters.` };
  }
  if (text.length > config.capture.maxChars) {
    return { status: 413, error: `That is too long. The limit is ${config.capture.maxChars.toLocaleString('en-US')} characters.` };
  }
  return null;
}

// The one way into a student's personal lake, for the extension and for uploads:
// store, tag, refresh the student's own edges and link the source to their cards.
export async function addToPersonalLake(db: DB, userId: number, input: PersonalInput, onProgress?: (progress: IngestProgress) => void) {
  const url = input.url ?? null;
  const skills = loadSkills(db);
  const cardTitle = db.prepare('SELECT title FROM sprint_cards WHERE id = ?');
  const respond = (sourceId: number, duplicate: boolean, matched: { cardId: number; moved: boolean }[] = []) => ({
    status: duplicate ? 200 : 201,
    body: {
      duplicate,
      // Cards this capture was linked to. Moved means it went to Ready to verify.
      cards: matched.map(m => ({ id: m.cardId, moved: m.moved, title: (cardTitle.get(m.cardId) as { title: string }).title })),
      source: { id: sourceId, title: input.title, type: input.type, url, ...sourceAlignment(db, sourceId) },
      skills: skills.map(({ id, name }) => ({ id, name })),
    },
  });

  // A whole page is stored once per URL. An excerpt or a file is stored once per text.
  const existing = (url && !input.excerpt
    ? db.prepare(`SELECT id FROM sources WHERE user_id = ? AND lake = 'personal' AND url = ?`).get(userId, url)
    : input.excerpt && db.prepare(`SELECT id FROM sources WHERE user_id = ? AND lake = 'personal' AND url IS ? AND body = ?`).get(userId, url, input.text)
  ) as { id: number } | undefined;
  if (existing) return respond(existing.id, true);

  const sourceId = await ingestSource(db, {
    userId, lake: 'personal', type: input.type, url, title: input.title, text: input.text,
    reviewStatus: 'approved', createdBy: 'student', capturedAt: new Date().toISOString(),
  }, { embedder: getEmbedder(), skills, onProgress });
  refreshPersonalEdges(db, userId);
  // The feed's article is written in the background, so the capture itself returns at once.
  summariseInBackground(db, userId, [sourceId]);
  labelInBackground(db, sourceId);
  return respond(sourceId, false, matchSourceToCards(db, userId, sourceId));
}
