// What ASC does with the layers of a config: which it asks, which it fills, which it skips,
// how it numbers them, and what two caches that share a layer cost the source. Each test
// runs for a config without validate and for one with it.

import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { ASC, CacheLayer } from '../../src/index';
import {
  cacheOf,
  deferred,
  MockErrors,
  MockLayer,
  MockSource,
  MockTimers,
  MODES,
} from './mocks';

const NO_MEMORY = { disabled: true };

async function fail(message: string): Promise<never> {
  await Promise.resolve();
  throw new Error(message);
}

// A layer that never has the key, and whose set and clear fail.
const READ_ONLY_STORE: CacheLayer<string, string> = {
  get: async () => {
    await Promise.resolve();
    return undefined;
  },
  set: async () => await fail('set failed'),
  clear: async () => await fail('clear failed'),
};

/**
 * A layer that two caches share. It answers no get before as many gets as it was told to
 * wait for have arrived, so those lookups overlap, whatever the order of the callers.
 */
class SharedLayer implements CacheLayer<string, string> {
  readonly stored = new Map<string, string>();
  gets = 0;
  readonly #waitFor: number;
  readonly #arrived = deferred<void>();

  constructor(waitFor: number) {
    this.#waitFor = waitFor;
  }

  async get(key: string): Promise<string | undefined> {
    this.gets += 1;
    const found = this.stored.get(key);
    if (this.gets >= this.#waitFor) {
      this.#arrived.resolve();
    }
    await this.#arrived.promise;
    return found;
  }

  async set(key: string, value: string): Promise<void> {
    await Promise.resolve();
    this.stored.set(key, value);
  }
}

async function three(
  asc: ASC<string, string>,
): Promise<(string | undefined)[]> {
  return await Promise.all([asc.get('k'), asc.get('k'), asc.get('k')]);
}

describe.each(MODES)('the layers of ASC, %s', mode => {
  it('skips a layer without set and clear when it fills, sets and clears', async () => {
    const before = new MockLayer<string>();
    const after = new MockLayer<string>();
    let asked = 0;
    const getOnly = {
      get: async (): Promise<undefined> => {
        asked += 1;
        await Promise.resolve();
        return undefined;
      },
    };
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [before, getOnly, after],
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual(
      [before.stored.get('k'), after.stored.get('k'), asked],
      ['k 1', 'k 1', 1],
    );

    await asc.set('k', 'set value');
    assert.deepEqual(
      [before.stored.get('k'), after.stored.get('k')],
      ['set value', 'set value'],
    );

    await asc.clear('k');
    assert.deepEqual([before.stored.size, after.stored.size], [0, 0]);
    assert.deepEqual(errors.reported, []);
  });

  it('fills only the layers before the one that had the key, and asks none after it', async () => {
    const layers = [
      new MockLayer<string>(),
      new MockLayer<string>(),
      new MockLayer<string>(),
      new MockLayer<string>(),
    ];
    layers[2]?.stored.set('k', 'from the third');
    const source = new MockSource();
    const asc = cacheOf(mode, { memory: NO_MEMORY, layers, get: source.get });

    assert.equal(await asc.get('k'), 'from the third');
    assert.deepEqual(
      layers.map(layer => [layer.gets, layer.sets]),
      [
        [1, 1],
        [1, 1],
        [1, 0],
        [0, 0],
      ],
    );
    assert.equal(source.calls, 0);
  });

  it('fills only memory from the first layer, and then answers from memory', async () => {
    const layer = new MockLayer<string>();
    layer.stored.set('k', 'stored');
    const timers = new MockTimers();
    const asc = cacheOf(mode, { layers: [layer] }, timers);

    assert.deepEqual(
      [await asc.get('k'), await asc.get('k')],
      ['stored', 'stored'],
    );
    assert.deepEqual([layer.gets, layer.sets], [1, 0]);
    assert.deepEqual(timers.waiting, [1000]);
  });

  it('goes on to the other layers when the set or clear of one fails, and numbers it by its place in layers', async () => {
    const working = new MockLayer<string>();
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = cacheOf(mode, {
      layers: [READ_ONLY_STORE, working],
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'k 1');
    assert.equal(working.stored.get('k'), 'k 1');
    await asc.set('k', 'set value');
    assert.equal(working.stored.get('k'), 'set value');
    await asc.clear('k');
    assert.equal(working.stored.has('k'), false);

    assert.deepEqual(errors.reported, [
      { message: 'set failed', failure: { operation: 'set', layer: 0 } },
      { message: 'set failed', failure: { operation: 'set', layer: 0 } },
      { message: 'clear failed', failure: { operation: 'clear', layer: 0 } },
    ]);
  });

  it('reports an error of the memory layer as layer -1, and still answers', async () => {
    const errors = new MockErrors();
    const source = new MockSource();
    const noTimers = {
      start: (): never => {
        throw new Error('no timers');
      },
    };
    const asc = cacheOf(
      mode,
      { get: source.get, onError: errors.onError },
      noTimers,
    );

    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual(errors.reported, [
      { message: 'no timers', failure: { operation: 'set', layer: -1 } },
    ]);
  });
});

// Two caches on one shared layer are what two processes with a shared store are: each has
// its own memory layer and its own lookups, and nothing else joins them.
describe.each(MODES)('two caches that share a layer, %s', mode => {
  it('ask the source twice when their lookups overlap: once for each cache, not once for each get', async () => {
    const shared = new SharedLayer(2);
    const source = new MockSource();
    const one = cacheOf(mode, { layers: [shared], get: source.get });
    const two = cacheOf(mode, { layers: [shared], get: source.get });

    const [first, second] = await Promise.all([three(one), three(two)]);

    assert.deepEqual([shared.gets, source.calls], [2, 2]);
    assert.deepEqual([new Set(first).size, new Set(second).size], [1, 1]);
    assert.deepEqual(new Set([...first, ...second]), new Set(['k 1', 'k 2']));
  });

  it('ask the source once when one cache filled the shared layer before the other looked', async () => {
    const shared = new SharedLayer(1);
    const source = new MockSource();
    const one = cacheOf(mode, { layers: [shared], get: source.get });
    const two = cacheOf(mode, { layers: [shared], get: source.get });

    const first = await three(one);
    const second = await three(two);

    assert.deepEqual([shared.gets, source.calls], [2, 1]);
    assert.deepEqual([...first, ...second], Array<string>(6).fill('k 1'));
  });
});
