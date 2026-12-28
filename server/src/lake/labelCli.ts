import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_DB_PATH, openDb } from '../db';
import { llmConfigured } from '../llm';
import { labelCounts, labelFromDocuments, labelPassages } from './label';

// `npm run label` labels stored passages with their industries and business problems.
// Cases are done from their own lines, on this machine. The rest is sent to the writing
// model, about one request for six passages; it can be stopped and run again.
// `-- --offline` does only the first part. `-- <copy.db>` works on another file.
const args = process.argv.slice(2);
const given = args.find(a => !a.startsWith('--'));
const path = given ? resolve(process.env.INIT_CWD ?? process.cwd(), given) : DEFAULT_DB_PATH;
if (!existsSync(path)) throw new Error(`No database at ${path}`);
const db = openDb(path);
console.log(`Labelled ${labelFromDocuments(db)} passages from their own documents.`);
if (args.includes('--offline')) console.log('Nothing was sent out.');
else if (!llmConfigured()) console.log('No LLM key is set, so the rest stays unlabelled.');
else {
  const { labelled, waiting, stopped } = await labelPassages(db, { onBatch: (done, total) => console.log(`${done}/${total}`) });
  console.log(`The model labelled ${labelled} passages; ${waiting} are left.`);
  if (stopped) console.log(`Stopped early: ${stopped}\nRun it again later to carry on.`);
}
console.table(labelCounts(db));
db.close();
