import type { DB } from '../db';

// The source record: where a document came from, and why it may be used.
export const PERMISSIONS = ['own', 'granted', 'open'] as const;
export interface SourceRecord {
  url: string | null; author: string | null; permission: (typeof PERMISSIONS)[number] | null;
  permissionNote: string | null; reviewBy: string | null;
}
const COLUMN: Record<keyof SourceRecord, string> = {
  url: 'url', author: 'author', permission: 'permission', permissionNote: 'permission_note', reviewBy: 'review_by',
};

// SQL that is true for a source `s` that answers may use. Every read a student can reach
// goes through this, so a document in the waiting area can't leak out of one of them.
export const IN_USE = `(s.review_status != 'rejected' AND s.held = 0)`;

const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);

// Reads the fields that are present. An empty one clears the field; an absent one is left alone.
export function readRecord(input: Record<string, unknown>): { record: Partial<SourceRecord> } | { error: string } {
  const record: Record<string, string | null> = {};
  for (const key of Object.keys(COLUMN)) {
    if (input[key] === undefined) continue;
    if (input[key] !== null && typeof input[key] !== 'string') return { error: `${key} must be text` };
    record[key] = (input[key] as string | null)?.trim() || null;
    if ((record[key]?.length ?? 0) > 2000) return { error: `${key} is too long` };
  }
  if (record.url && !/^https?:\/\/\S+$/i.test(record.url)) return { error: 'The link must start with http:// or https://.' };
  if (record.permission && !(PERMISSIONS as readonly string[]).includes(record.permission)) return { error: `permission must be one of ${PERMISSIONS.join(', ')}` };
  if (record.reviewBy && !isDay(record.reviewBy)) return { error: 'The review-by date must be a real date, written YYYY-MM-DD.' };
  return { record: record as Partial<SourceRecord> };
}

export function saveRecord(db: DB, ids: number[], record: Partial<SourceRecord>) {
  const keys = Object.keys(record) as (keyof SourceRecord)[];
  if (!keys.length) return;
  const update = db.prepare(`UPDATE sources SET ${keys.map(k => `${COLUMN[k]} = @${k}`).join(', ')} WHERE id = @id`);
  db.transaction(() => { for (const id of ids) update.run({ ...record, id }); })();
}

// What still has to be recorded before a document can be approved.
export function missingFrom(r: Pick<SourceRecord, 'author' | 'permission' | 'permissionNote'>): string[] {
  return [
    ...(r.author ? [] : ['who wrote it']),
    ...(r.permission ? [] : ['why we may use it']),
    ...(r.permission && r.permission !== 'own' && !r.permissionNote ? [r.permission === 'open' ? 'which licence' : 'who gave permission'] : []),
  ];
}
