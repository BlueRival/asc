import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { checked } from '../../src/validate';

class Refused extends Error {}

const refused = new Refused('not text');

function text(value: Parameters<typeof checked>[1]): string {
  if (typeof value !== 'string') {
    throw refused;
  }
  return value.trim();
}

// A validate written as an async function, which is the mistake checked refuses.
async function later(): Promise<string> {
  await Promise.resolve();
  throw refused;
}

function textOrNull(value: Parameters<typeof checked>[1]): string | null {
  return value === null ? null : text(value);
}

function nothing(): undefined {
  return undefined;
}

describe('checked', () => {
  it('returns the value as validate returns it', () => {
    assert.equal(checked(text, ' a '), 'a');
  });

  it('throws the error of validate itself, not one of its own', () => {
    assert.throws(
      () => checked(text, 1),
      thrown => thrown === refused,
    );
  });

  it('throws the error of a schema library as that library throws it', () => {
    const user = z.object({ id: z.string() });

    assert.deepEqual(
      checked(value => user.parse(value), { id: 'u1' }),
      { id: 'u1' },
    );
    assert.throws(
      () => checked(value => user.parse(value), { id: 1 }),
      z.ZodError,
    );
  });

  it('refuses a validate that returns a promise, also one that rejects', async () => {
    assert.throws(
      () => {
        void checked(later, 'a');
      },
      {
        name: 'TypeError',
        message:
          'validate returned a promise. It must return the value itself, at once.',
      },
    );
    // The refused promise has rejected by now. A rejection nothing handles fails the run.
    await new Promise<void>(resolve => {
      setImmediate(resolve);
    });
  });

  it('refuses a validate that returns undefined, which most often forgot to return', () => {
    assert.throws(
      () => {
        checked(nothing, 'a');
      },
      {
        name: 'TypeError',
        message:
          'validate returned undefined. It must return the value, or throw.',
      },
    );
  });

  it('takes null as a value', () => {
    assert.equal(checked(textOrNull, null), null);
  });
});
