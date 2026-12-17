import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { checkValue } from '../../src/schema';
import { MockSchema } from './mocks';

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

  it('lists every problem the schema found', async () => {
    await assert.rejects(
      checkValue(z.object({ a: z.string(), b: z.number() }), {}),
      /does not match the schema: Invalid input: expected string, received undefined; Invalid input: expected number, received undefined/u,
    );
  });
});
