// Runs a built asc package for real and checks what it does.
//
//   node test/real/run.mts <package folder> <zod folder>
//
// <package folder> is the folder of a built asc package: `.` after `npm run build`, or the
// folder that a packed asc was installed into (see install-package.sh). <zod folder> is the
// folder of a zod package. Only the samples of README.md get it: they import zod as an
// application of a user does.
//
// It runs app.cjs, which loads the package with require, and app.mjs, which loads it with
// import, each in its own Node.js process. Both run the checks of scenario.cjs. Each process
// must print its line, write nothing to stderr, and exit by itself with code 0 within
// HANG_LIMIT_MS, while a value is still in the memory of ASC for an hour: so the timers of
// ASC do not keep a process running.
//
// It also runs two processes that share one layer: see processes.mts. And it runs the
// examples of the project's page on the website, see examples.mts, and the code samples of
// README.md, see readme.mts.
//
// Exits with 1 when any run differs.

import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteExamples } from './examples.mts';
import { twoProcesses } from './processes.mts';
import { readmeSamples } from './readme.mts';

// Far longer than a run takes, far shorter than the hour of the value in memory.
const HANG_LIMIT_MS = 30_000;

interface Run {
  readonly app: string;
  readonly expected: string;
}

const RUNS: readonly Run[] = [
  { app: 'app.cjs', expected: 'require ok\n' },
  { app: 'app.mjs', expected: 'import ok\n' },
];

const here = fileURLToPath(new URL('.', import.meta.url));

interface Outcome {
  readonly stdout: string;
  readonly stderr: string;
  /** Why the process failed, or ran past HANG_LIMIT_MS. Empty when it exited with code 0. */
  readonly failure: string;
}

// Runs a Node.js file to its end.
async function run(file: string, folder: string): Promise<Outcome> {
  return await new Promise(done => {
    execFile(
      process.execPath,
      [file, folder],
      { timeout: HANG_LIMIT_MS, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        done({ stdout, stderr, failure: error === null ? '' : error.message });
      },
    );
  });
}

async function check(folder: string, { app, expected }: Run): Promise<string> {
  const { stdout, stderr, failure } = await run(resolve(here, app), folder);
  if (failure !== '') {
    return `${app}: failed, or did not exit within ${String(HANG_LIMIT_MS)} ms: ${failure}`;
  }
  if (stdout !== expected || stderr !== '') {
    return `${app}: printed ${JSON.stringify(stdout)} and wrote ${JSON.stringify(stderr)} to stderr`;
  }
  return '';
}

async function main(): Promise<void> {
  const [folder, zod] = process.argv.slice(2);
  if (folder === undefined || zod === undefined) {
    throw new Error(
      'Usage: node test/real/run.mts <package folder> <zod folder>',
    );
  }
  const [apps, processes, examples, samples] = await Promise.all([
    Promise.all(RUNS.map(async each => await check(resolve(folder), each))),
    twoProcesses(resolve(folder), HANG_LIMIT_MS),
    siteExamples(resolve(folder), HANG_LIMIT_MS),
    readmeSamples(resolve(folder), resolve(zod), HANG_LIMIT_MS),
  ]);
  const found = [...apps, ...processes, ...examples, ...samples].filter(
    fault => fault !== '',
  );
  for (const fault of found) {
    console.error(fault);
  }
  if (found.length > 0) {
    process.exitCode = 1;
    return;
  }
  const names = RUNS.map(each => each.app).join(', ');
  console.log(
    `Real runs passed: ${names}, two processes on a shared layer, the examples of the website, the samples of README.md`,
  );
}

await main();
