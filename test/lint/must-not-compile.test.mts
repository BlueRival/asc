import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  errorLines,
  markedLines,
  mismatches,
  otherErrors,
} from '../../lint/must-not-compile.mts';

const SOURCE = [
  'const fine = 1;',
  'asc.get(); // does not compile: get() takes a key',
  'done(false); // does not compile: false is not an Error',
  'export { fine };',
].join('\n');

describe('markedLines', () => {
  it('is the number of each line that says it does not compile', () => {
    assert.deepEqual(markedLines(SOURCE), [2, 3]);
  });
});

describe('errorLines', () => {
  it('is the line of each error the compiler reports for the file', () => {
    const output = [
      "test/consumer/misuse/misuse.mts(2,10): error TS2345: Argument of type 'string' is not assignable.",
      "test/consumer/misuse/misuse.mts(3,6): error TS2345: Argument of type 'boolean' is not assignable.",
      "test/consumer/misuse/other.mts(9,1): error TS2304: Cannot find name 'x'.",
    ].join('\n');
    assert.deepEqual(errorLines(output, 'misuse.mts'), [2, 3]);
  });

  it('counts a line once when the compiler reports two errors on it', () => {
    const output = [
      'misuse.mts(2,10): error TS2345: one.',
      'misuse.mts(2,14): error TS2554: two.',
    ].join('\n');
    assert.deepEqual(errorLines(output, 'misuse.mts'), [2]);
  });
});

describe('mismatches', () => {
  it('is empty when the errors are on exactly the marked lines', () => {
    assert.deepEqual(mismatches([2, 3], [2, 3]), []);
  });

  it('names a marked line that compiles', () => {
    assert.deepEqual(mismatches([2, 3], [2]), [
      'line 3 compiles, but it is marked as wrong use that must not compile',
    ]);
  });

  it('names an error on a line that is not marked', () => {
    assert.deepEqual(mismatches([2], [1, 2]), [
      'line 1 does not compile, and it is not marked as wrong use',
    ]);
  });
});

describe('otherErrors', () => {
  it('is each error the compiler reports outside the file', () => {
    const output = [
      'misuse.mts(2,10): error TS2345: one.',
      "other.mts(9,1): error TS2304: Cannot find name 'x'.",
      "error TS5083: Cannot read file 'tsconfig.json'.",
    ].join('\n');
    assert.deepEqual(otherErrors(output, 'misuse.mts'), [
      "other.mts(9,1): error TS2304: Cannot find name 'x'.",
      "error TS5083: Cannot read file 'tsconfig.json'.",
    ]);
  });
});
