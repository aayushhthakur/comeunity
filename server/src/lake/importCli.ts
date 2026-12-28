import { resolve } from 'node:path';
import { DEFAULT_DB_PATH, openDb } from '../db';
import { importFolder } from './import';

// `npm run lake:import -- <folder> [database]`. Paths are read from where the command was
// run (npm moves into the server folder).
const here = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);
if (!process.argv[2]) throw new Error('Usage: npm run lake:import -- <folder of .md files>');
const db = openDb(process.argv[3] ? here(process.argv[3]) : DEFAULT_DB_PATH);
const { added, skipped, incomplete } = await importFolder(db, here(process.argv[2]));
for (const title of added) console.log(`waiting for review: ${title}`);
for (const title of skipped) console.log(`already there, skipped: ${title}`);
console.log(`Added ${added.length}; ${skipped.length} were already there.`);
if (added.length) console.log(`Ask can't use the new ones until you approve them at Admin → Documents.${incomplete ? ` ${incomplete} still need a source record first.` : ''}`);
db.close();
