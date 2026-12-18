import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { asError, combined } from '../../src/thrown';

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

describe('combined', () => {
  it('is nothing for no error, the error itself for one, and one error that holds each for more', () => {
    const first = new Error('first');
    const second = new TypeError('second');

    assert.equal(combined([]), undefined);
    assert.equal(combined([first]), first);

    const both = combined([first, second]);
    assert.ok(both instanceof AggregateError);
    assert.equal(both.message, '2 layers failed');
    assert.deepEqual(both.errors, [first, second]);
  });
});
