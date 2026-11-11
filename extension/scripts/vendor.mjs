// Copies the page-reading libraries into the extension, which loads unpacked and
// has no build step. Runs on `npm install`; extension/vendor is not committed.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const vendor = join(dirname(fileURLToPath(import.meta.url)), '../vendor');
mkdirSync(vendor, { recursive: true });

for (const file of [
  '@mozilla/readability/Readability.js',
  'pdfjs-dist/build/pdf.min.mjs',
  'pdfjs-dist/build/pdf.worker.min.mjs',
]) {
  copyFileSync(require.resolve(file), join(vendor, basename(file)));
}
