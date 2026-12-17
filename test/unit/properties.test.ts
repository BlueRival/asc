import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { ASC } from '../../src/index';
import { keyId } from '../../src/key';
import { MockLayer, MockTimers } from './mocks';

const keys = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.array(fc.string()),
  fc.dictionary(fc.string(), fc.string()),
);

describe('properties', () => {
  it('a key and a copy of it have the same id, and different keys have different ids', () => {
    fc.assert(
      fc.property(keys, keys, (a, b) => {
        assert.equal(keyId(structuredClone(a)), keyId(a));
        assert.equal(
          keyId(a) === keyId(b),
          JSON.stringify(a) === JSON.stringify(b),
        );
      }),
    );
  });

  it('get returns the last value set for a key, from every layer', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(fc.string({ maxLength: 3 }), fc.string())),
        fc.boolean(),
        async (writes, disabled) => {
          const layer = new MockLayer<string>();
          const asc = new ASC(
            { schema: z.string(), memory: { disabled }, layers: [layer] },
            new MockTimers(),
          );
          const expected = new Map<string, string>();
          for (const [key, value] of writes) {
            await asc.set(key, value);
            expected.set(key, value);
          }
          for (const [key, value] of expected) {
            assert.equal(await asc.get(key), value);
            assert.equal(layer.stored.get(key), value);
          }
        },
      ),
    );
  });
});
