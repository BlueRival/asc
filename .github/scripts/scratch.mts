// A scratch folder: a new, empty folder for files that are needed for a short time, and its
// removal. Every scratch folder is made directly inside one folder with a fixed name. Only
// a folder directly inside that one is ever removed, so a wrong path removes nothing else.

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';

const BASE_NAME = 'asc-scratch';

// A folder nearer to the root of the file system than this holds too much to remove
// anything in it by a path that code built.
const LEAST_DEPTH = 2;

/** Makes and removes scratch folders in one place. */
export interface Scratch {
  /** Makes a new, empty folder. Returns its path. */
  readonly make: () => string;
  /**
   * Removes a folder that `make` returned, with everything in it. A folder that is already
   * gone is fine. Throws for any other folder, and removes nothing.
   */
  readonly remove: (folder: string) => void;
}

// The folder that holds every scratch folder, as the operating system resolves it. It is
// made when it is not there, and it stays: other runs use it at the same time.
function baseFolder(temporary: string): string {
  // Node.js takes an empty path for the folder the process runs in.
  if (temporary === '') {
    throw new Error(
      'The path of the folder for temporary files is empty. Pass the folder of the ' +
        'operating system for temporary files.',
    );
  }
  const base = join(realpathSync(temporary), BASE_NAME);
  const depth = base.split(sep).filter(part => part !== '').length;
  if (depth < LEAST_DEPTH) {
    throw new Error(
      `${base} cannot hold scratch folders: it is less than ${String(LEAST_DEPTH)} levels ` +
        'below the root of the file system. Use a deeper folder for temporary files.',
    );
  }
  mkdirSync(base, { recursive: true });
  const resolved = realpathSync(base);
  if (resolved !== base) {
    throw new Error(
      `${base} cannot hold scratch folders: it is a link to ${resolved}. Remove the link.`,
    );
  }
  return base;
}

// The parent folder is resolved and the name is put back on it, so a folder that is already
// gone still has a resolved path, and a name of ".." leads out of the base and is refused.
function removeIn(base: string, folder: string): void {
  if (folder === '') {
    throw new Error(
      'The path of the scratch folder to remove is empty. Pass the path that make returned.',
    );
  }
  const resolved = join(realpathSync(dirname(folder)), basename(folder));
  if (dirname(resolved) !== base) {
    throw new Error(
      `Refusing to remove ${resolved}: only a folder directly inside ${base} is a scratch folder.`,
    );
  }
  rmSync(resolved, { recursive: true, force: true });
}

/**
 * Scratch folders inside `temporary`, the folder of the operating system for temporary
 * files.
 */
export function scratchIn(temporary: string): Scratch {
  return {
    // The separator at the end puts the new folder inside the base.
    make: () => mkdtempSync(`${baseFolder(temporary)}${sep}`),
    remove: folder => {
      removeIn(baseFolder(temporary), folder);
    },
  };
}
