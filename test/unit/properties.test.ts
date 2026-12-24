import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import { ASC } from '../../src/index';
import { keyId } from '../../src/key';
import { Memory } from '../../src/memory';
import { sizeOf } from '../../src/size';
import { MockLayer, MockTimers } from './mocks';

const keys = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.array(fc.string()),
  fc.dictionary(fc.string(), fc.string()),
);

describe('properties', () => {
  it('a key and a copy of it have the same id, and different keys have different ids', async () => {
    await fc.assert(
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
      fc.property(
        fc.array(fc.tuple(fc.string({ maxLength: 3 }), fc.string())),
        fc.boolean(),
        async (writes, disabled) => {
          const layer = new MockLayer<string>();
          const asc = new ASC<string, string>(
            { memory: { disabled }, layers: [layer] },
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

  it('memory never holds more than its limit, and holds the last value set when that fits', async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.tuple(fc.string({ maxLength: 2 }), fc.string({ maxLength: 900 })),
          { minLength: 1 },
        ),
        fc.integer({ min: 1, max: 5000 }),
        async (writes, maxBytes) => {
          const memory = new Memory<string, string>(
            250,
            new MockTimers(),
            maxBytes,
          );
          for (const [key, value] of writes) {
            await memory.set(key, value);
            const fits = sizeOf(keyId(key), value) <= maxBytes;
            assert.equal(await memory.get(key), fits ? value : undefined);
          }
          let bytes = 0;
          for (const key of new Set(writes.map(([written]) => written))) {
            const value = await memory.get(key);
            bytes += value === undefined ? 0 : sizeOf(keyId(key), value);
          }
          assert.ok(bytes <= maxBytes);
        },
      ),
    );
  });
});
