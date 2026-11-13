import { openDb } from '../db';
import { ensureAdmin, ensureProfessor } from '../auth';
import { reembed } from '../lake/reembed';
import { isSeeded, resetToDemo, seedAll, seedProfessorLake, wipe } from './seed';

// `npm run seed` is idempotent: it does nothing if the database is already seeded.
// `npm run seed:reset` empties the database and seeds it again, with everything
// AI-drafted back in needs_review. `npm run demo:reset` does the same and then
// approves the bank and primers, which is where the demo script starts.
// Both resets work in place, so a running server does not need a restart.
// `npm run reembed` embeds stored passages again after the embedding model changes, keeping all data.
// `npm run seed:admin` creates the admin and professor sign-ins from .env, or updates their passwords.
const db = openDb();
if (process.argv.includes('--admin')) {
  if (isSeeded(db) && await seedProfessorLake(db)) console.log('Added the professor lake.');
  console.log(`Admin sign-in: ${ensureAdmin(db)}`);
} else if (process.argv.includes('--reembed')) {
  const { model, updated, total } = await reembed(db);
  console.log(`Embedded ${updated} of ${total} passages with ${model}.`);
} else if (process.argv.includes('--demo')) {
  console.log(await resetToDemo(db));
  console.log('Demo state: clock at day 0, question bank and primers approved.');
} else if (process.argv.includes('--reset')) {
  wipe(db);
  console.log(await seedAll(db));
} else if (isSeeded(db)) {
  if (await seedProfessorLake(db)) console.log('Added the professor lake.');
  console.log('Already seeded. Use `npm run seed:reset` to rebuild from scratch.');
} else {
  console.log(await seedAll(db));
}
if (!process.argv.includes('--admin')) console.log(`Admin sign-in: ${ensureAdmin(db)}`);
console.log(`Professor sign-in: ${ensureProfessor(db)}`);
db.close();
