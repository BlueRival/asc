// Runs the unit tests of ASC once for each zod version that has a folder next to this file.
//
//   npm run test:zod
//
// ASC takes zod from the application that uses it (see "peerDependencies" in package.json).
// Each folder here is such an application: its package.json names one zod version and its
// package-lock.json pins it. run.sh installs them and then runs this.
//
// To test one more zod version, add a folder for it. Nothing else changes.

import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';

const here = fileURLToPath(new URL('.', import.meta.url));
const repository = resolve(here, '../..');

const versions = readdirSync(here).filter(name =>
  existsSync(resolve(here, name, 'package.json')),
);

// Every import of zod, from the library and from the tests, gets the zod of one folder, by
// the "exports" of that zod, as Node.js would find it from an application in that folder.
function zodOf(folder: string): Plugin {
  return {
    name: 'zod-of-folder',
    enforce: 'pre',
    async resolveId(source, _importer, options) {
      if (source !== 'zod' && !source.startsWith('zod/')) {
        return null;
      }
      return await this.resolve(source, resolve(folder, 'package.json'), {
        ...options,
        skipSelf: true,
      });
    },
  };
}

export default defineConfig({
  test: {
    // The saved copy of a module holds the paths of what it imports. It would give every
    // zod version the zod of the first run.
    fsModuleCache: false,
    projects: versions.map(version => ({
      plugins: [zodOf(resolve(here, version))],
      test: {
        name: `zod ${version}`,
        root: repository,
        include: ['test/unit/*.test.ts', 'test/zod/*.test.ts'],
        environment: 'node',
        globals: true,
        provide: { zodVersion: version },
      },
    })),
  },
});
