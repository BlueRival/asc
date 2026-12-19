// What ASC does when layers fail: one, several or all of them, in get, set and clear, at
// each position. Each test runs for a config without validate and for one with it.

import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import type { Operation } from '../../src/index';
import {
  cacheOf,
  MockErrors,
  MockLayer,
  MockSource,
  MockTimers,
  MODES,
} from './mocks';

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
      const errors = new MockErrors();
      const source = new MockSource();
      const asc = cacheOf(mode, {
        memory: NO_MEMORY,
        layers,
        get: source.get,
        onError: errors.onError,
      });

      assert.equal(await asc.get('k'), 'k 1');
      assert.deepEqual(errors.reported, [
        {
          message: `layer ${String(position)} failed`,
          failure: { operation: 'get', layer: position },
        },
      ]);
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
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [...layers, new MockLayer<string>(new Error('never asked'))],
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'from the third');
    assert.equal(source.calls, 0);
    assert.deepEqual(
      errors.reported.map(({ failure }) => failure),
      [
        { operation: 'get', layer: 0 },
        { operation: 'get', layer: 1 },
      ],
    );
    assert.deepEqual(
      layers.map(layer => layer.stored.get('k')),
      ['from the third', 'from the third', 'from the third'],
    );
  });

  it('rejects with the error of the source itself when only the source failed, and fills nothing', async () => {
    const layers = layersFailingAt([], []);
    const errors = new MockErrors();
    const asc = cacheOf(
      mode,
      { layers, get: failingSource, onError: errors.onError },
      new MockTimers(),
    );

    await assert.rejects(asc.get('k'), { message: 'the source failed' });
    assert.deepEqual(errors.reported, [
      {
        message: 'the source failed',
        failure: { operation: 'get', layer: 3 },
      },
    ]);
    assert.deepEqual(
      layers.map(layer => layer.sets),
      [0, 0, 0],
    );
  });

  it('rejects with the error of each layer and of the source, in order, when all of them failed', async () => {
    const errors = new MockErrors();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: layersFailingAt(POSITIONS, ['get']),
      get: failingSource,
      onError: errors.onError,
    });

    await assert.rejects(asc.get('k'), {
      name: 'AggregateError',
      message: '4 layers failed',
    });
    assert.deepEqual(
      errors.reported.map(({ message, failure }) => [message, failure.layer]),
      [
        ['layer 0 failed', 0],
        ['layer 1 failed', 1],
        ['layer 2 failed', 2],
        ['the source failed', 3],
      ],
    );
  });

  it.each(POSITIONS)(
    'sets the value in the other layers when the set of layer %i fails, and resolves',
    async position => {
      const layers = layersFailingAt([position], ['set']);
      const errors = new MockErrors();
      const asc = cacheOf(mode, {
        memory: NO_MEMORY,
        layers,
        onError: errors.onError,
      });

      await asc.set('k', 'set value');

      assert.deepEqual(
        layers.map(layer => layer.stored.get('k')),
        POSITIONS.map(at => (at === position ? undefined : 'set value')),
      );
      assert.deepEqual(errors.reported, [
        {
          message: `layer ${String(position)} failed`,
          failure: { operation: 'set', layer: position },
        },
      ]);
    },
  );

  it.each(POSITIONS)(
    'clears the key in the other layers when the clear of layer %i fails, and resolves',
    async position => {
      const layers = layersFailingAt([position], ['clear']);
      const errors = new MockErrors();
      const asc = cacheOf(mode, {
        memory: NO_MEMORY,
        layers,
        onError: errors.onError,
      });
      await asc.set('k', 'set value');

      await asc.clear('k');

      assert.deepEqual(
        layers.map(layer => layer.stored.has('k')),
        POSITIONS.map(at => at === position),
      );
      assert.deepEqual(errors.reported, [
        {
          message: `layer ${String(position)} failed`,
          failure: { operation: 'clear', layer: position },
        },
      ]);
    },
  );

  it('resolves a set and a clear when every layer failed, and still answers from memory', async () => {
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = cacheOf(
      mode,
      {
        layers: layersFailingAt(POSITIONS, ['set', 'clear']),
        get: source.get,
        onError: errors.onError,
      },
      new MockTimers(),
    );

    await asc.set('k', 'set value');
    assert.equal(await asc.get('k'), 'set value');
    await asc.clear('k');
    assert.equal(await asc.get('k'), 'k 1');

    assert.deepEqual(
      errors.reported
        .slice(0, 6)
        .map(({ failure }) => [failure.operation, failure.layer]),
      [
        ['set', 0],
        ['set', 1],
        ['set', 2],
        ['clear', 0],
        ['clear', 1],
        ['clear', 2],
      ],
    );
  });

  it.each(POSITIONS)(
    'answers a get when layer %i cannot be filled, and fills the others',
    async position => {
      const layers = layersFailingAt([position], ['set']);
      const errors = new MockErrors();
      const source = new MockSource();
      const asc = cacheOf(mode, {
        memory: NO_MEMORY,
        layers,
        get: source.get,
        onError: errors.onError,
      });

      assert.equal(await asc.get('k'), 'k 1');
      assert.deepEqual(
        layers.map(layer => layer.stored.get('k')),
        POSITIONS.map(at => (at === position ? undefined : 'k 1')),
      );
      assert.deepEqual(
        errors.reported.map(({ failure }) => failure),
        [{ operation: 'set', layer: position }],
      );
    },
  );

  it('takes a method that throws at once as it takes one that rejects', async () => {
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = cacheOf(mode, {
      memory: NO_MEMORY,
      layers: [THROWS_AT_ONCE],
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'k 1');
    await asc.set('k', 'set value');
    await asc.clear('k');

    assert.deepEqual(
      errors.reported.map(({ message }) => message),
      [
        'get threw at once',
        'set threw at once',
        'set threw at once',
        'clear threw at once',
      ],
    );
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
          const errors = new MockErrors();
          const source = new MockSource();
          const asc = cacheOf(mode, {
            memory: NO_MEMORY,
            layers,
            get: source.get,
            onError: errors.onError,
          });
          const first = kinds.findIndex(({ fails, has }) => !fails && has);
          const asked = first === -1 ? kinds : kinds.slice(0, first);

          assert.equal(
            await asc.get('k'),
            first === -1 ? 'k 1' : `from layer ${String(first)}`,
          );
          assert.equal(source.calls, first === -1 ? 1 : 0);
          assert.equal(
            errors.reported.length,
            asked.filter(({ fails }) => fails).length,
          );
        },
      ),
    );
  });
});
