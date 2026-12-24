import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { sizeOf } from '../../src/size';

describe('sizeOf', () => {
  it('grows by a byte for each byte of the id and of the value', () => {
    const size = sizeOf('"k"', 'x');

    assert.equal(sizeOf('"kkk"', 'x'), size + 2);
    assert.equal(sizeOf('"k"', 'x'.repeat(101)), size + 100);
    assert.ok(size > 400);
  });

  it('is more than any limit for a value that cannot be measured', () => {
    assert.equal(sizeOf('"k"', { method: sizeOf }), Number.POSITIVE_INFINITY);
  });
});
