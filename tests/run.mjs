import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

// Run everything in a single process. `node --test` spawns one child per file,
// which is not available in every environment; importing each test file keeps
// the same assertions and reports without the extra processes.
const here = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(here).filter((name) => name.endsWith('.test.mjs')).sort();

for (const file of files) {
  await import(pathToFileURL(path.join(here, file)).href);
}
