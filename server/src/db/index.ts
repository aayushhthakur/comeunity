import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type DB = Database.Database;

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(here, 'migrations');
export const DEFAULT_DB_PATH = join(here, '../../data/comeunity.db');

export function migrate(db: DB) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(db.prepare('SELECT name FROM schema_migrations').all().map((r: any) => r.name));
  const pending = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql') && !applied.has(f)).sort();
  if (!pending.length) return;
  // A migration that rebuilds a table drops the old one. With foreign keys on, that
  // would cascade into the tables that point at it, so they are off while migrating.
  const foreignKeys = db.pragma('foreign_keys', { simple: true });
  db.pragma('foreign_keys = OFF');
  for (const name of pending) {
    db.transaction(() => {
      db.exec(readFileSync(join(MIGRATIONS, name), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, new Date().toISOString());
    })();
  }
  const broken = db.pragma('foreign_key_check') as unknown[];
  if (broken.length) throw new Error(`A migration left ${broken.length} rows pointing at a row that no longer exists.`);
  db.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
}

export function openDb(path: string = DEFAULT_DB_PATH): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}
