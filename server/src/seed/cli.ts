import { openDb } from '../db';
import { ensureAdmin } from '../auth';
import { isSeeded, resetToDemo, seedAll, wipe } from './seed';

// `npm run seed` is idempotent: it does nothing if the database is already seeded.
// `npm run seed:reset` empties the database and seeds it again, with everything
// AI-drafted back in needs_review. `npm run demo:reset` does the same and then
// approves the bank and primers, which is where the demo script starts.
// Both resets work in place, so a running server does not need a restart.
// `npm run seed:admin` creates the admin sign-in from .env, or updates its password.
const db = openDb();
if (process.argv.includes('--admin')) {
  console.log(`Admin sign-in: ${ensureAdmin(db)}`);
} else if (process.argv.includes('--demo')) {
  console.log(await resetToDemo(db));
  console.log('Demo state: clock at day 0, question bank and primers approved.');
} else if (process.argv.includes('--reset')) {
  wipe(db);
  console.log(await seedAll(db));
} else if (isSeeded(db)) {
  console.log('Already seeded. Use `npm run seed:reset` to rebuild from scratch.');
} else {
  console.log(await seedAll(db));
}
if (!process.argv.includes('--admin')) console.log(`Admin sign-in: ${ensureAdmin(db)}`);
db.close();
