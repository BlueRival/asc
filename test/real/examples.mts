// Runs the examples of the project's page on the website, as they stand.
//
// Each Markdown file in site/pages/overview/examples holds code blocks. A block whose
// language is javascript is a program. It is run with Node.js, in a folder where `asc` is
// the package under test and no other package can be loaded. Its lines that start with
// "// " are what it must print, in that order, and it must print nothing else. So the page
// never shows code that fails, or output that the code does not print.

import { execFile } from 'node:child_process';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratchIn } from '../../.github/scripts/scratch.mts';

const EXAMPLES = fileURLToPath(
  new URL('../../site/pages/overview/examples/', import.meta.url),
);

// A javascript code block: the line that opens it, its code, and the line that closes it.
const BLOCK = /^```javascript[^\n]*\n(?<code>.*?)^```[ \t]*$/gmsu;

// A line of a program that starts with this shows what the program prints.
const PRINTS = '// ';

const scratch = scratchIn(tmpdir());

interface Program {
  /** The file of the example, and which of its programs this is. */
  readonly name: string;
  readonly code: string;
}

/** How a run of a program ended. `failure` is '' when it exited by itself with code 0. */
interface Outcome {
  readonly failure: string;
  readonly stdout: string;
  readonly stderr: string;
}

// Every program of every example, in the order of the files' names.
function programs(): readonly Program[] {
  const files = readdirSync(EXAMPLES).filter(file => file.endsWith('.md'));
  return files
    .toSorted((one, other) => one.localeCompare(other))
    .flatMap(file => {
      const text = readFileSync(join(EXAMPLES, file), 'utf8');
      return [...text.matchAll(BLOCK)].map((block, at) => ({
        name: `${file}, program ${String(at + 1)}`,
        code: block.groups?.['code'] ?? '',
      }));
    });
}

// What a program says it prints.
function expected(code: string): string {
  return code
    .split('\n')
    .filter(line => line.startsWith(PRINTS))
    .map(line => `${line.slice(PRINTS.length)}\n`)
    .join('');
}

// What is wrong with a run of a program, or '' when it printed what it says it prints.
function faultOf(
  { name, code }: Program,
  { failure, stdout, stderr }: Outcome,
): string {
  if (failure !== '') {
    return `${name}: failed, or did not exit in time: ${failure}`;
  }
  if (stdout !== expected(code) || stderr !== '') {
    return (
      `${name}: printed ${JSON.stringify(stdout)} and wrote ${JSON.stringify(stderr)} ` +
      `to stderr. It says it prints ${JSON.stringify(expected(code))}`
    );
  }
  return '';
}

// Runs one program to its end, in a folder of its own. Returns what is wrong with the run.
async function check(
  program: Program,
  packageFolder: string,
  limit: number,
): Promise<string> {
  const folder = scratch.make();
  mkdirSync(join(folder, 'node_modules'));
  symlinkSync(packageFolder, join(folder, 'node_modules', 'asc'), 'dir');
  const file = join(folder, 'example.mjs');
  writeFileSync(file, program.code);
  const outcome = await new Promise<Outcome>(done => {
    execFile(
      process.execPath,
      [file],
      { cwd: folder, timeout: limit, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        done({ failure: error === null ? '' : error.message, stdout, stderr });
      },
    );
  });
  scratch.remove(folder);
  return faultOf(program, outcome);
}

/**
 * Runs every example of the website's page with the built asc package in `packageFolder`.
 * A program that runs longer than `limit` milliseconds is stopped. Returns what is wrong,
 * one line each: nothing when every program printed what it says it prints.
 */
export async function siteExamples(
  packageFolder: string,
  limit: number,
): Promise<readonly string[]> {
  const found = programs();
  if (found.length === 0) {
    return [`No javascript code block found in ${EXAMPLES}`];
  }
  const faults = await Promise.all(
    found.map(async program => await check(program, packageFolder, limit)),
  );
  return faults.filter(fault => fault !== '');
}
