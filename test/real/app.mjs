// Loads the built package with import, through the "import" entry of its exports, and runs
// scenario.cjs with both the default and the named export.
//
//   node test/real/app.mjs <folder of the built asc package>
//
// Prints "import ok" when every check passed. The process then ends by itself, though a
// value is still in memory: the timers of ASC do not keep it running.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scenario } from './scenario.cjs';

const folder = resolve(process.argv[2]);
const manifest = JSON.parse(
  await readFile(resolve(folder, 'package.json'), 'utf8'),
);
const entry = resolve(folder, manifest.exports['.'].import.default);
const loaded = await import(pathToFileURL(entry).href);

if (loaded.default !== loaded.ASC) {
  throw new Error('The default export is not ASC.');
}
await scenario(loaded.ASC);
console.log('import ok');
