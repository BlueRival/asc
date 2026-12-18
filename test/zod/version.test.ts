// Proves that a run of vitest.config.mts tests the zod version its name says: without this,
// a fault in that file would test the zod of the repository under every name.

import assert from 'node:assert/strict';
import { describe, inject, it } from 'vitest';
import { version } from 'zod/package.json';

declare module 'vitest' {
  interface ProvidedContext {
    readonly zodVersion: string;
  }
}

describe('the zod of this run', () => {
  it('is the version that the folder pins', () => {
    assert.equal(version, inject('zodVersion'));
  });
});
