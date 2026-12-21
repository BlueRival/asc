// Runs one program to its end with Node.js, in a scratch folder of its own, where only the
// packages it is given can be loaded.

import { execFile } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scratchIn } from '../../.github/scripts/scratch.mts';

const scratch = scratchIn(tmpdir());

/** How a run of a program ended. `failure` is '' when it exited by itself with code 0. */
export interface Outcome {
  readonly failure: string;
  readonly stdout: string;
  readonly stderr: string;
}

export interface Run {
  /** The files of the folder, by name. The first is the program. */
  readonly files: Readonly<Record<string, string>>;
  /** The program, one of `files`. */
  readonly program: string;
  /** Arguments for Node.js before the program, such as `--import`. */
  readonly options: readonly string[];
  /** The packages that can be loaded: the name of each, and its folder. */
  readonly packages: Readonly<Record<string, string>>;
  /** A run longer than this, in milliseconds, is stopped. */
  readonly limit: number;
}

/** Runs the program of `run` to its end, then removes its folder. */
export async function runProgram(run: Run): Promise<Outcome> {
  const folder = scratch.make();
  mkdirSync(join(folder, 'node_modules'));
  for (const [name, target] of Object.entries(run.packages)) {
    symlinkSync(target, join(folder, 'node_modules', name), 'dir');
  }
  for (const [name, text] of Object.entries(run.files)) {
    writeFileSync(join(folder, name), text);
  }
  const outcome = await new Promise<Outcome>(done => {
    execFile(
      process.execPath,
      [...run.options, join(folder, run.program)],
      { cwd: folder, timeout: run.limit, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        done({ failure: error === null ? '' : error.message, stdout, stderr });
      },
    );
  });
  scratch.remove(folder);
  return outcome;
}
