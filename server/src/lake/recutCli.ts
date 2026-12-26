import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_DB_PATH, openDb } from '../db';
import { recutAll } from './recut';

// `npm run recut` cuts every stored document again with the current splitter. It first
// saves a copy of the database beside it. `npm run recut -- <copy.db>` works on another
// file, to try a change without touching the app's own data. Nothing is sent to NVIDIA or
// Gemini: run `npm run reembed` afterwards, or start the app, for the main model's vectors.
const given = process.argv[2];
const path = given ? resolve(process.env.INIT_CWD ?? process.cwd(), given) : DEFAULT_DB_PATH;
if (!existsSync(path)) throw new Error(`No database at ${path}`);
const db = openDb(path);
db.pragma('wal_checkpoint(TRUNCATE)');
if (!given) {
  const saved = `${path.replace(/\.db$/, '')}-before-recut-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  copyFileSync(path, saved);
  console.log(`Saved a copy at ${saved}`);
}
const { sources, before, after } = await recutAll(db, undefined, (done, total) => {
  if (done % 25 === 0 || done === total) console.log(`${done}/${total} documents`);
});
console.log(`Cut ${sources} documents again: ${before} passages before, ${after} now.`);
db.close();
