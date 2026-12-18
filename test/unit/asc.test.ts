import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { ASC, type Config } from '../../src/index';
import {
  deferred,
  HeldLayer,
  hold,
  MockErrors,
  MockLayer,
  MockSchema,
  MockSource,
  MockTimers,
} from './mocks';

// Typed as an Error, as a layer written in JavaScript may claim, but it is not one.
const NOT_AN_ERROR: Error = {
  name: 'NotAnError',
  message: 'only looks like an Error',
};

const NO_MEMORY = { disabled: true };
const schema = z.string();
const digits = z.string().regex(/^\d+$/u, 'only digits');

function create(config: Omit<Config<string, string>, 'schema'>): {
  readonly asc: ASC<string, string>;
  readonly timers: MockTimers;
} {
  const timers = new MockTimers();
  return { asc: new ASC({ schema, ...config }, timers), timers };
}

async function fail(message: string): Promise<never> {
  await Promise.resolve();
  throw new Error(message);
}

function failOnError(): never {
  throw new Error('onError failed');
}

// A source whose first answer the test gives. It says when it was asked. Each later call
// answers 'fresh' at once.
function heldSource(): {
  readonly asked: Promise<void>;
  readonly answer: (value: string) => void;
  readonly calls: () => number;
  readonly get: () => Promise<string>;
} {
  const asked = deferred<void>();
  const first = deferred<string>();
  let calls = 0;
  const get = async (): Promise<string> => {
    calls += 1;
    if (calls > 1) {
      return await Promise.resolve('fresh');
    }
    asked.resolve();
    return await first.promise;
  };
  return {
    asked: asked.promise,
    answer: first.resolve,
    calls: () => calls,
    get,
  };
}

describe('ASC', () => {
  it('hands each layer the key itself, not a copy', async () => {
    const seen: object[] = [];
    const key = { user: 'a', parts: ['b', { c: 'd' }] };
    const layer = {
      get: async (given: object): Promise<string> => {
        seen.push(given);
        return await Promise.resolve('value');
      },
      set: async (given: object): Promise<void> => {
        seen.push(given);
        await Promise.resolve();
      },
      clear: async (given: object): Promise<void> => {
        seen.push(given);
        await Promise.resolve();
      },
    };
    const asc = new ASC({ schema, memory: NO_MEMORY, layers: [layer] });

    await asc.set(key, 'value');
    await asc.get(key);
    await asc.clear(key);

    assert.equal(seen.length, 3);
    assert.ok(seen.every(given => given === key));
  });

  it.each([
    ['without', true],
    ['with', false],
  ])('sets, gets and clears %s the memory layer', async (_name, disabled) => {
    const layers = [new MockLayer<string>(), new MockLayer<string>()];
    const source = new MockSource();
    const { asc } = create({ memory: { disabled }, layers, get: source.get });

    await asc.set('k', 'set value');
    assert.equal(await asc.get('k'), 'set value');
    assert.equal(source.calls, 0);

    await asc.clear('k');
    assert.deepEqual(
      layers.map(layer => layer.clears),
      [1, 1],
    );
    assert.equal(await asc.get('k'), 'k 1');
  });

  it('asks each layer in order, and fills the layers before the one that had the key', async () => {
    const first = new MockLayer<string>();
    const second = new MockLayer<string>();
    const source = new MockSource();
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [first, second],
      get: source.get,
    });

    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual(
      [first.stored.get('k'), second.stored.get('k')],
      ['k 1', 'k 1'],
    );

    first.stored.clear();
    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual(
      [first.gets, first.sets, second.gets, second.sets, source.calls],
      [2, 2, 2, 1, 1],
    );
  });

  it('answers a second get of a key from memory until its time is up', async () => {
    const source = new MockSource();
    const { asc, timers } = create({ memory: { ttl: 5000 }, get: source.get });

    assert.equal(await asc.get('k'), 'k 1');
    assert.equal(await asc.get('k'), 'k 1');
    assert.equal(await asc.get('other'), 'other 2');
    assert.deepEqual(timers.waiting, [5000, 5000]);

    timers.fireAll();
    assert.equal(await asc.get('k'), 'k 3');
  });

  it('asks the layers again after a get that found nothing or failed', async () => {
    const answers = [undefined, 'fail', 'found'];
    const { asc } = create({
      memory: NO_MEMORY,
      get: async () => {
        const answer = answers.shift();
        return answer === 'fail'
          ? await fail('down')
          : await Promise.resolve(answer);
      },
    });

    assert.equal(await asc.get('k'), undefined);
    await assert.rejects(asc.get('k'), { message: 'down' });
    assert.equal(await asc.get('k'), 'found');
  });

  it('makes one lookup for parallel gets of one key', async () => {
    const answer = deferred<string>();
    let calls = 0;
    const { asc } = create({
      memory: NO_MEMORY,
      get: async () => {
        calls += 1;
        return await answer.promise;
      },
    });

    const gets = [asc.get('k'), asc.get('k'), asc.get('k')];
    answer.resolve('value');

    assert.deepEqual(await Promise.all(gets), ['value', 'value', 'value']);
    assert.equal(calls, 1);
  });

  it('reports each error of a layer, goes on to the next layer, and still fills the one that failed', async () => {
    const failing = new MockLayer<string>(new Error('layer down'));
    const errors = new MockErrors();
    const source = new MockSource();
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [failing],
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'k 1');
    await asc.set('k', 'v');
    await asc.clear('k');

    assert.deepEqual(
      errors.reported.map(({ failure }) => failure),
      [
        { operation: 'get', layer: 0 },
        { operation: 'set', layer: 0 },
        { operation: 'set', layer: 0 },
        { operation: 'clear', layer: 0 },
      ],
    );
  });

  it('rejects with every error, in the order of the layers, when more than one layer failed', async () => {
    const first = new Error('first');
    const source = new Error('source');
    const errors = new MockErrors();
    const { asc } = create({
      layers: [new MockLayer<string>(first)],
      get: async () => {
        await Promise.resolve();
        throw source;
      },
      onError: errors.onError,
    });

    await assert.rejects(asc.get('k'), {
      name: 'AggregateError',
      message: '2 layers failed',
      errors: [first, source],
    });
    assert.deepEqual(
      errors.reported.map(({ message, failure }) => [message, failure.layer]),
      [
        ['first', 0],
        ['source', 1],
      ],
    );
  });

  it('rejects with the error itself when one layer failed and no layer has the key', async () => {
    const only = new Error('only');
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [new MockLayer<string>(only), new MockLayer<string>()],
    });

    await assert.rejects(asc.get('k'), (thrown: Error) => thrown === only);
  });

  it('takes a value that does not match the schema as an error of its layer', async () => {
    const corrupt = new MockLayer<string>();
    corrupt.stored.set('k', 'not digits');
    const errors = new MockErrors();
    const asc = new ASC({
      schema: digits,
      memory: NO_MEMORY,
      layers: [corrupt],
      get: async () => await Promise.resolve('42'),
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), '42');
    assert.equal(corrupt.stored.get('k'), '42');
    assert.deepEqual(errors.reported, [
      {
        message: 'The value does not match the schema: only digits',
        failure: { operation: 'get', layer: 0 },
      },
    ]);
  });

  it('checks each value from outside once, and never a value from memory', async () => {
    const checks = new MockSchema();
    const source = new MockSource();
    const asc = new ASC({ schema: checks, get: source.get }, new MockTimers());

    await asc.set('a', 'set value');
    assert.equal(await asc.get('a'), 'set value');
    assert.equal(await asc.get('b'), 'b 1');
    assert.equal(await asc.get('b'), 'b 1');

    assert.equal(checks.checks, 2);
  });

  it('rejects a value that does not match the schema in set before it asks any layer', async () => {
    const layer = new MockLayer<string>();
    const asc = new ASC({ schema: digits, memory: NO_MEMORY, layers: [layer] });

    await assert.rejects(asc.set('k', 'abc'), /only digits/u);
    assert.equal(layer.sets, 0);
    await asc.set('k', '7');
    assert.equal(layer.stored.get('k'), '7');
  });

  it('turns a thrown value that is not an Error into one', async () => {
    const { asc } = create({
      memory: NO_MEMORY,
      get: async () => {
        // A layer written in JavaScript can reject with a value that is not an Error.
        return await Promise.reject(NOT_AN_ERROR);
      },
    });

    await assert.rejects(asc.get('k'), {
      message:
        "a value that is not an Error was thrown: { name: 'NotAnError', message: 'only looks like an Error' }",
    });
  });

  it('takes null as a value and undefined as a miss', async () => {
    const asc = new ASC({
      schema: z.string().nullable(),
      memory: NO_MEMORY,
      layers: [new MockLayer<string | null>()],
      get: async () => await Promise.resolve(null),
    });

    assert.equal(await asc.get('k'), null);
  });

  it('rejects a key JSON cannot write before it asks any layer', async () => {
    const layer = new MockLayer<string>();
    const asc = new ASC({
      schema,
      memory: NO_MEMORY,
      layers: [
        {
          get: async (_key: object) => await layer.get('k'),
          set: async (_key: object) => {
            await layer.set('k', 'v');
          },
          clear: async (_key: object) => {
            await layer.clear('k');
          },
        },
      ],
    });
    const cyclic: Record<string, object> = {};
    cyclic['self'] = cyclic;

    await assert.rejects(asc.get(cyclic), /cannot be written as JSON/u);
    await assert.rejects(asc.set(cyclic, 'v'), /cannot be written as JSON/u);
    await assert.rejects(asc.clear(cyclic), /cannot be written as JSON/u);
    assert.deepEqual([layer.gets, layer.sets, layer.clears], [0, 0, 0]);
  });

  it('rejects every waiting get when onError throws, and asks again on the next get', async () => {
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [new MockLayer<string>(new Error('layer down'))],
      get: async () => await Promise.resolve('value'),
      onError: failOnError,
    });

    const results = await Promise.allSettled([asc.get('k'), asc.get('k')]);

    assert.deepEqual(
      results.map(result => result.status),
      ['rejected', 'rejected'],
    );
    await assert.rejects(asc.get('k'), { message: 'onError failed' });
  });

  it('keeps the value of a set that ran during a get of the key', async () => {
    const layer = new MockLayer<string>();
    const source = heldSource();
    const { asc } = create({ layers: [layer], get: source.get });

    const early = asc.get('k');
    await source.asked;
    await asc.set('k', 'new');
    const later = asc.get('k');
    source.answer('old');

    assert.deepEqual([await early, await later], ['old', 'new']);
    assert.deepEqual(
      [layer.stored.get('k'), await asc.get('k'), source.calls()],
      ['new', 'new', 1],
    );
  });

  it('does not put back a value that a clear removed during a get of the key', async () => {
    const layer = new MockLayer<string>();
    const source = heldSource();
    const { asc } = create({ layers: [layer], get: source.get });

    const early = asc.get('k');
    await source.asked;
    await asc.clear('k');
    source.answer('old');

    assert.equal(await early, 'old');
    assert.deepEqual([layer.stored.has('k'), layer.sets], [false, 0]);
    assert.deepEqual([await asc.get('k'), source.calls()], ['fresh', 2]);
  });

  it('leaves a newer lookup in place when an older lookup of the key ends', async () => {
    const answers = [deferred<string>(), deferred<string>()];
    let calls = 0;
    const { asc } = create({
      memory: NO_MEMORY,
      get: async () => {
        const answer = answers[calls];
        calls += 1;
        return answer === undefined
          ? await fail('asked a third time')
          : await answer.promise;
      },
    });

    const early = asc.get('k');
    await asc.clear('k');
    const newer = asc.get('k');
    answers[0]?.resolve('old');
    assert.equal(await early, 'old');
    const joined = asc.get('k');
    answers[1]?.resolve('new');

    assert.deepEqual([await newer, await joined, calls], ['new', 'new', 2]);
  });

  it('does not fill a layer while a set or clear of the key is running', async () => {
    const first = hold();
    const second = hold();
    const layer = new HeldLayer([first, second]);
    const source = new MockSource();
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [layer],
      get: source.get,
    });

    const one = asc.clear('k');
    const two = asc.clear('k');
    await second.started.promise;
    first.released.resolve();
    await one;
    assert.deepEqual([await asc.get('k'), layer.sets], ['k 1', 0]);

    second.released.resolve();
    await two;
    assert.deepEqual(
      [await asc.get('k'), layer.sets, layer.stored.get('k')],
      ['k 2', 1, 'k 2'],
    );
  });

  it('starts a new lookup for a get after a set, and does not join one that began during the set', async () => {
    const held = hold();
    const layer = new HeldLayer([held]);
    const answer = deferred<string>();
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [layer],
      get: async () => await answer.promise,
    });

    const write = asc.set('k', 'new');
    await held.started.promise;
    const during = asc.get('k');
    held.released.resolve();
    await write;
    const after = asc.get('k');
    answer.resolve('old');

    assert.deepEqual(
      [await during, await after, layer.sets, layer.stored.get('k')],
      ['old', 'new', 1, 'new'],
    );
  });

  it('answers a get from what a running set has written, not from an older lookup', async () => {
    const held = hold();
    const layer = new HeldLayer([held]);
    const source = heldSource();
    const { asc } = create({ layers: [layer], get: source.get });

    const early = asc.get('k');
    await source.asked;
    const write = asc.set('k', 'new');
    await held.started.promise;
    const during = asc.get('k');
    held.released.resolve();
    await write;
    source.answer('old');

    assert.deepEqual(
      [await early, await during, layer.sets, layer.stored.get('k')],
      ['old', 'new', 1, 'new'],
    );
  });

  it('fills the layers again after a set whose onError threw', async () => {
    const stored = new Map<string, string>();
    const layer = {
      get: async (key: string) => await Promise.resolve(stored.get(key)),
      set: async (key: string, value: string) => {
        if (value === 'refused') {
          await fail('layer down');
        }
        stored.set(key, value);
      },
    };
    const source = new MockSource();
    const { asc } = create({
      memory: NO_MEMORY,
      layers: [layer],
      get: source.get,
      onError: failOnError,
    });

    await assert.rejects(asc.set('k', 'refused'), {
      message: 'onError failed',
    });

    assert.deepEqual([await asc.get('k'), stored.get('k')], ['k 1', 'k 1']);
  });
});
