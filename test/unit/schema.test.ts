import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { type Schema, checkValue } from '../../src/schema';
import { MockSchema } from './mocks';

interface User {
  readonly id: string;
}

function isUser(value: object): value is User {
  return 'id' in value && typeof value.id === 'string';
}

// A schema written by hand: no schema library made it.
const user: Schema<User> = {
  '~standard': {
    version: 1,
    vendor: 'my-app',
    validate: value =>
      typeof value === 'object' && value !== null && isUser(value)
        ? { value }
        : { issues: [{ message: 'not a user' }] },
  },
};

describe('checkValue', () => {
  it('returns the value as the schema outputs it', async () => {
    assert.deepEqual(
      await checkValue(z.object({ n: z.coerce.number() }), { n: '7' }),
      { n: 7 },
    );
  });

  it('waits for a schema that checks through a promise', async () => {
    assert.equal(await checkValue(new MockSchema(), 'text'), 'text');
  });

  it('takes a schema written by hand around a check of the application', async () => {
    assert.deepEqual(await checkValue(user, { id: 'u1' }), { id: 'u1' });
    await assert.rejects(checkValue(user, { id: 1 }), {
      message: 'The value does not match the schema: not a user',
    });
  });

  it('lists every problem the schema found', async () => {
    const schema = z.object({
      a: z.string({ message: 'a is not text' }),
      b: z.number({ message: 'b is not a number' }),
    });
    await assert.rejects(checkValue(schema, {}), {
      message:
        'The value does not match the schema: a is not text; b is not a number',
    });
  });
});
