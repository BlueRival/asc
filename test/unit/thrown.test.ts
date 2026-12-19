import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { asError } from '../../src/thrown';

describe('asError', () => {
  it('returns an Error as it is', () => {
    const error = new TypeError('x');

    assert.equal(asError(error), error);
  });

  it('shows a value that is not an Error', () => {
    assert.equal(
      asError({ code: 7 }).message,
      'a value that is not an Error was thrown: { code: 7 }',
    );
  });

  it('never throws, even for a value that cannot be shown', () => {
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf: () => {
          throw new Error('no');
        },
      },
    );

    assert.equal(
      asError(hostile).message,
      'a value was thrown that cannot be shown',
    );
  });
});
