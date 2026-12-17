import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { keyId } from '../../src/key';

describe('keyId', () => {
  it('is the JSON of the key', () => {
    assert.equal(keyId({ a: [1, 'b'] }), '{"a":[1,"b"]}');
    assert.equal(keyId('k'), '"k"');
  });

  it.each([
    ['undefined', undefined],
    ['a function', (): void => {}],
    ['a symbol', Symbol('k')],
  ])('refuses %s, which JSON cannot write', (_name, key) => {
    assert.throws(() => keyId(key), /cannot be written as JSON/u);
  });

  it('refuses a BigInt, and says why', () => {
    assert.throws(() => keyId(1n), /cannot be written as JSON\. .* BigInt/u);
  });
});
