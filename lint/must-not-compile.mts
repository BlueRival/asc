// Fails unless each wrong use of the API in test/consumer/misuse is refused by the compiler.
// A line of wrong use ends with the comment "does not compile: <why>". The compiler must
// report an error on each such line and on no other. A comment that switches the type check
// off for one line would do the same, and lint/suppressions.mts refuses those everywhere.
// `npm run typecheck:package` runs this after it has built the package.
// test/lint/must-not-compile.test.mts runs the comparison on small pieces of text.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARK = /\/\/ does not compile: \S/u;

/** The number of each line that says it does not compile. The first line is 1. */
export function markedLines(text: string): readonly number[] {
  return text
    .split('\n')
    .flatMap((line, index) => (MARK.test(line) ? [index + 1] : []));
}

/**
 * The lines of a file that the compiler reports an error on, each once, from the output of
 * `tsc --pretty false`, whose lines read `<path>(<line>,<column>): error ...`.
 */
export function errorLines(output: string, file: string): readonly number[] {
  const found = new Set<number>();
  for (const line of output.split('\n')) {
    const at = /^(?<path>[^(]+)\((?<line>\d+),\d+\): error /u.exec(line);
    if (at?.groups?.['path']?.endsWith(file) === true) {
      found.add(Number(at.groups['line']));
    }
  }
  return [...found].toSorted((a, b) => a - b);
}

/** Each error the compiler reports that is not about the file: elsewhere, or in its setup. */
export function otherErrors(output: string, file: string): readonly string[] {
  return output.split('\n').filter(line => {
    if (!/error TS\d+:/u.test(line)) {
      return false;
    }
    const at = /^(?<path>[^(]+)\(\d+,\d+\): error /u.exec(line);
    return at?.groups?.['path']?.endsWith(file) !== true;
  });
}

/** What is wrong when the errors are not on exactly the marked lines. */
export function mismatches(
  marked: readonly number[],
  errors: readonly number[],
): readonly string[] {
  const compiles = marked
    .filter(line => !errors.includes(line))
    .map(
      line =>
        `line ${String(line)} compiles, but it is marked as wrong use that must not compile`,
    );
  const unmarked = errors
    .filter(line => !marked.includes(line))
    .map(
      line =>
        `line ${String(line)} does not compile, and it is not marked as wrong use`,
    );
  return [...compiles, ...unmarked];
}

// Prints each mismatch. Returns the exit code: 0 when there is none.
function main(): number {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const folder = join(root, 'test', 'consumer', 'misuse');
  const compiled = spawnSync(
    join(root, 'node_modules', '.bin', 'tsc'),
    ['-p', folder, '--pretty', 'false'],
    { cwd: root, encoding: 'utf8' },
  );
  const file = 'misuse.mts';
  const found = [
    ...otherErrors(compiled.stdout, file),
    ...mismatches(
      markedLines(readFileSync(join(folder, file), 'utf8')),
      errorLines(compiled.stdout, file),
    ),
  ];
  for (const problem of found) {
    console.error(`test/consumer/misuse/${file}: ${problem}`);
  }
  return found.length === 0 ? 0 : 1;
}

if (import.meta.main) {
  process.exitCode = main();
}
