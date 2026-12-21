// Runs the code samples of README.md, as they stand.
//
// A sample shows a part of an application, so it uses names that the application has:
// `database`, `redis`, `findUser` and others. readme-globals.mjs gives each of those names a
// mock before a sample runs, and a name that a sample declares itself hides the mock.
//
// A `ts` block runs as an .mts file, which Node.js runs with its types stripped. A `js` block
// runs as a .cjs file. An `sh` block is a command, not a program: it is not run. A block in
// any other language is a fault, so no new sample is left out unseen. Each sample runs in a
// folder of its own, where only the package under test, zod and the mocks can be loaded. It
// must exit by itself with code 0 and print nothing.
//
// The blocks under a `## Version <N>` heading are not run: each shows the code of the previous
// major version next to the code of this one, and the code of the previous version is not
// meant to run on this one.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runProgram } from './program.mts';

const README = fileURLToPath(new URL('../../README.md', import.meta.url));
const GLOBALS = fileURLToPath(new URL('readme-globals.mjs', import.meta.url));

// A code block: its language, and its code.
const BLOCK = /^```(?<language>[a-z]*)[^\n]*\n(?<code>.*?)^```[ \t]*$/gmsu;

// The heading of a section that compares two major versions.
const VERSION_HEADING = /^## Version \d+$/u;

// The file each language runs as. A language that maps to '' is not run.
const FILES: Readonly<Record<string, string>> = {
  ts: 'sample.mts',
  js: 'sample.cjs',
  sh: '',
};

interface Sample {
  readonly name: string;
  readonly language: string;
  readonly code: string;
}

// Whether the text before a block puts it in a section that compares two major versions.
function inVersionSection(before: string): boolean {
  const heading = before.split('\n').findLast(line => line.startsWith('## '));
  return heading !== undefined && VERSION_HEADING.test(heading);
}

// Every code block of README.md that runs, in order.
function samples(): readonly Sample[] {
  const text = readFileSync(README, 'utf8');
  const blocks = [...text.matchAll(BLOCK)].filter(
    block => !inVersionSection(text.slice(0, block.index)),
  );
  return blocks.map(block => {
    const language = block.groups?.['language'] ?? '';
    const line = text.slice(0, block.index).split('\n').length;
    return {
      name: `README.md, ${language === '' ? 'block' : language + ' block'} at line ${String(line)}`,
      language,
      code: block.groups?.['code'] ?? '',
    };
  });
}

/** Where a sample runs, and for how long at most. */
interface Setup {
  readonly packageFolder: string;
  readonly zodFolder: string;
  readonly limit: number;
}

// Runs one sample as `file`. Returns what is wrong with the run, or '' when it ran clean.
async function run(
  sample: Sample,
  file: string,
  setup: Setup,
): Promise<string> {
  const { failure, stdout, stderr } = await runProgram({
    files: {
      [file]: sample.code,
      'globals.mjs': readFileSync(GLOBALS, 'utf8'),
    },
    program: file,
    // Node.js 22 and 24 before 24.3.0 warn on each file whose types they strip.
    options: [
      '--disable-warning=ExperimentalWarning',
      '--import',
      './globals.mjs',
    ],
    packages: { asc: setup.packageFolder, zod: setup.zodFolder },
    limit: setup.limit,
  });
  if (failure !== '') {
    return `${sample.name}: failed, or did not exit in time: ${failure}`;
  }
  if (stdout !== '' || stderr !== '') {
    return (
      `${sample.name}: printed ${JSON.stringify(stdout)} and wrote ` +
      `${JSON.stringify(stderr)} to stderr. It must print nothing.`
    );
  }
  return '';
}

// Runs one sample, by its language. Returns what is wrong with it, or '' when it ran clean.
async function check(sample: Sample, setup: Setup): Promise<string> {
  const file = FILES[sample.language];
  if (file === undefined) {
    return `${sample.name}: no way to run a block in "${sample.language}". Use ts, js or sh.`;
  }
  return file === '' ? '' : await run(sample, file, setup);
}

/**
 * Runs every code sample of README.md with the built asc package in `packageFolder` and the
 * zod in `zodFolder`. A sample that runs longer than `limit` milliseconds is stopped.
 * Returns what is wrong, one line each: nothing when every sample ran clean.
 */
export async function readmeSamples(
  packageFolder: string,
  zodFolder: string,
  limit: number,
): Promise<readonly string[]> {
  const found = samples();
  if (found.length === 0) {
    return [`No code block found in ${README}`];
  }
  const setup = { packageFolder, zodFolder, limit };
  const faults = await Promise.all(
    found.map(async sample => await check(sample, setup)),
  );
  return faults.filter(fault => fault !== '');
}
