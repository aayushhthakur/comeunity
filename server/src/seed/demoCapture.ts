import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '@comeunity/shared';
import { SEED_DIR } from './content';

// Stand-in for the extension click in the demo script, for when the video has no
// captions or there is no network. It sends an original, AI-drafted transcript to
// the running API through the same capture endpoint the extension uses.
const text = readFileSync(join(SEED_DIR, 'demo-capture-market-entry.md'), 'utf8').trim();
const res = await fetch(`http://localhost:${config.server.port}/api/capture`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: config.demo.captureUrl, title: config.demo.captureTitle, type: 'youtube', text }),
}).catch(() => null);
if (!res) {
  console.error('The API is not running. Start it with `npm run dev` first.');
  process.exit(1);
}
const body = await res.json() as { error?: string; duplicate?: boolean; cards?: { title: string; moved: boolean }[] };
if (!res.ok) {
  console.error(body.error ?? `Capture failed (${res.status}).`);
  process.exit(1);
}
console.log(body.duplicate ? 'Already captured.' : 'Captured.');
for (const card of body.cards ?? []) console.log(`${card.moved ? 'Moved to Ready to verify' : 'Linked'}: ${card.title}`);
