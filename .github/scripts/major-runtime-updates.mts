// Prints the runtime dependencies whose major version this branch changes, compared with
// the target branch BASE_REF, separated by spaces. Prints an empty line when there are
// none. Run inside the repository, on the branch.

import { readFileSync } from 'node:fs';
import { baseRefOf, git } from './git.mts';
import { majorRuntimeUpdates, parseManifest } from './release-rules.mts';

try {
  const baseRef = baseRefOf(process.env);
  const base = parseManifest(
    git(process.cwd(), ['show', `${baseRef}:package.json`]),
  );
  const head = parseManifest(readFileSync('package.json', 'utf8'));
  console.log(majorRuntimeUpdates(base, head).join(' '));
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(`major-runtime-updates: ${caught.message}`);
  process.exitCode = 1;
}
