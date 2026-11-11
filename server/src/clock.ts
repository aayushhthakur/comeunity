import type { DB } from './db';

const DAY_MS = 86_400_000;

// All engine time flows through here so "simulate next day" can move it.
export function dayOffset(db: DB, userId: number): number {
  const row = db.prepare('SELECT day_offset FROM app_clock WHERE user_id = ?').get(userId) as { day_offset: number } | undefined;
  return row?.day_offset ?? 0;
}

export function now(db: DB, userId: number, realNow: number = Date.now()): Date {
  return new Date(realNow + dayOffset(db, userId) * DAY_MS);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}
