// What ASC does when layers fail: one, several or all of them, in get, set and clear, at
// each position. Each test runs for a config without validate and for one with it.

import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  cacheOf,
  MockLayer,
  MockSource,
  MockTimers,
  MODES,
  type Operation,
} from './mocks';

// Typed as an Error, as a layer written in JavaScript may claim, but it is not one.
const NOT_AN_ERROR: Error = {
  name: 'NotAnError',
  message: 'only looks like an Error',
};

// A source that does not have the key.
async function miss(): Promise<undefined> {
  await Promise.resolve();
  return undefined;
}

const NO_MEMORY = { disabled: true };
const POSITIONS = [0, 1, 2];

// Three layers. The ones at the given positions fail in the operations named, each with an
// error that names its position.
function layersFailingAt(
  positions: readonly number[],
  failing: readonly Operation[],
): MockLayer<string>[] {
  return POSITIONS.map(position =>
    positions.includes(position)
      ? new MockLayer<string>(
          new Error(`layer ${String(position)} failed`),
          failing,
        )
      : new MockLayer<string>(),
  );
}

async function failingSource(): Promise<never> {
  await Promise.resolve();
  throw new Error('the source failed');
}

// A layer whose methods throw at once, as a method that is not async does.
const THROWS_AT_ONCE = {
  get: (): never => {
    throw new Error('get threw at once');
  },
  set: (): never => {
    throw new Error('set threw at once');
  },
  clear: (): never => {
    throw new Error('clear threw at once');
  },
};

describe.each(MODES)('layers that fail, %s', mode => {
  it.each(POSITIONS)(
    'goes past layer %i when its get fails, answers from the source, and fills every layer',
    async position => {
      const layers = layersFailingAt([position], ['get']);
      const source = new MockSource();
      const asc = cacheOf(mode, {
        memory: NO_MEMORY,
        layers,
        get: source.get,
      });

      assert.equal(await asc.get('k'), 'k 1');
      assert.deepEqual(
        layers.map(layer => [layer.gets, layer.stored.get('k')]),
        [
          [1, 'k 1'],
          [1, 'k 1'],
          [1, 'k 1'],
        ],
      );
    },
  );

  it('answers from the first layer that has the key, past two that failed, and asks no layer after it', async () => {
    const layers = layersFailingAt([0, 1], ['get']);
    layers[2]?.stored.set('k', 'from the third');
    const last = new MockLayer<string>(new Error('never asked'));
    const source = new MockSource();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [...layers, last],
      get: source.get,
    });

    assert.equal(await asc.get('k'), 'from the third');
    assert.deepEqual([last.gets, source.calls], [0, 0]);
    assert.deepEqual(
      layers.map(layer => layer.stored.get('k')),
      ['from the third', 'from the third', 'from the third'],
    );
  });

  it('rejects with the error of the source itself when only the source failed, and fills nothing', async () => {
    const layers = layersFailingAt([], []);
    const asc = cacheOf(mode, { layers, get: failingSource }, new MockTimers());

    await assert.rejects(asc.get('k'), { message: 'the source failed' });
    assert.deepEqual(
      layers.map(layer => layer.sets),
      [0, 0, 0],
    );
  });

  it('rejects with the error of the source alone, the last one thrown, when every layer and the source failed', async () => {
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: layersFailingAt(POSITIONS, ['get']),
      get: failingSource,
    });

    await assert.rejects(asc.get('k'), {
      name: 'Error',
      message: 'the source failed',
    });
  });

  it('rejects with the error of the last layer that failed when no layer and no source has the key', async () => {
    const layers = layersFailingAt([0, 1], ['get']);
    const withSource = cacheOf(mode, {
      memory: NO_MEMORY,
      layers,
      get: miss,
    });
    const withoutSource = cacheOf(mode, { memory: NO_MEMORY, layers });

    await assert.rejects(withSource.get('k'), { message: 'layer 1 failed' });
    await assert.rejects(withoutSource.get('k'), {
      message: 'layer 1 failed',
    });
  });

  it('rejects with the value itself when what the last layer threw is not an Error', async () => {
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      // A layer written in JavaScript can reject with a value that is not an Error.
      get: async () => await Promise.reject(NOT_AN_ERROR),
    });

    await assert.rejects(
      asc.get('k'),
      (thrown: Error) => thrown === NOT_AN_ERROR,
    );
  });

  it.each(POSITIONS)(
    'sets the value in the other layers when the set of layer %i fails, and resolves',
    async position => {
      const layers = layersFailingAt([position], ['set']);
      const asc = cacheOf(mode, { memory: NO_MEMORY, layers });

      await asc.set('k', 'set value');

      assert.deepEqual(
        layers.map(layer => layer.stored.get('k')),
        POSITIONS.map(at => (at === position ? undefined : 'set value')),
      );
    },
  );

  it.each(POSITIONS)(
    'clears the key in the other layers when the clear of layer %i fails, and resolves',
    async position => {
      const layers = layersFailingAt([position], ['clear']);
      const asc = cacheOf(mode, { memory: NO_MEMORY, layers });
      await asc.set('k', 'set value');

      await asc.clear('k');

      assert.deepEqual(
        layers.map(layer => layer.stored.has('k')),
        POSITIONS.map(at => at === position),
      );
    },
  );

  it('resolves a set and a clear when every layer failed, and still answers from memory', async () => {
    const layers = layersFailingAt(POSITIONS, ['set', 'clear']);
    const source = new MockSource();
    const asc = cacheOf(mode, { layers, get: source.get }, new MockTimers());

    await asc.set('k', 'set value');
    assert.equal(await asc.get('k'), 'set value');
    await asc.clear('k');
    assert.equal(await asc.get('k'), 'k 1');

    assert.deepEqual(
      layers.map(layer => layer.clears),
      [1, 1, 1],
    );
  });

  it.each(POSITIONS)(
    'answers a get when layer %i cannot be filled, and fills the others',
    async position => {
      const layers = layersFailingAt([position], ['set']);
      const source = new MockSource();
      const asc = cacheOf(mode, {
        memory: NO_MEMORY,
        layers,
        get: source.get,
      });

      assert.equal(await asc.get('k'), 'k 1');
      assert.deepEqual(
        layers.map(layer => layer.stored.get('k')),
        POSITIONS.map(at => (at === position ? undefined : 'k 1')),
      );
    },
  );

  it('takes a method that throws at once as it takes one that rejects', async () => {
    const source = new MockSource();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [THROWS_AT_ONCE],
      get: source.get,
    });
    const alone = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [THROWS_AT_ONCE],
    });

    assert.equal(await asc.get('k'), 'k 1');
    await asc.set('k', 'set value');
    await asc.clear('k');
    await assert.rejects(alone.get('k'), { message: 'get threw at once' });
  });

  it('asks a layer again on the next get after it failed', async () => {
    let fail = true;
    const stored = new MockLayer<string>();
    stored.stored.set('k', 'stored');
    const flaky = {
      get: async (key: string): Promise<string | undefined> => {
        if (fail) {
          fail = false;
          await Promise.resolve();
          throw new Error('failed once');
        }
        return await stored.get(key);
      },
    };
    const source = new MockSource();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [flaky],
      get: source.get,
    });

    assert.deepEqual(
      [await asc.get('k'), await asc.get('k')],
      ['k 1', 'stored'],
    );
    assert.equal(source.calls, 1);
  });

  it('for any mix of layers whose get fails, answers from the first layer that works and has the key, or from the source', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ fails: fc.boolean(), has: fc.boolean() }), {
          maxLength: 4,
        }),
        async kinds => {
          const layers = kinds.map(({ fails, has }, position) => {
            const layer = fails
              ? new MockLayer<string>(new Error('failed'), ['get'])
              : new MockLayer<string>();
            if (has) {
              layer.stored.set('k', `from layer ${String(position)}`);
            }
            return layer;
          });
          const source = new MockSource();
          const asc = cacheOf(mode, {
            memory: NO_MEMORY,
            layers,
            get: source.get,
          });
          const first = kinds.findIndex(({ fails, has }) => !fails && has);

          assert.equal(
            await asc.get('k'),
            first === -1 ? 'k 1' : `from layer ${String(first)}`,
          );
          assert.equal(source.calls, first === -1 ? 1 : 0);
        },
      ),
    );
  });
});
