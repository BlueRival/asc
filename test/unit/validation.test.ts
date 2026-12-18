// What ASC does with the validate of a config: when it calls it, what it keeps, and where
// the error of a refused value goes, for a value of set, of each layer and of the source.

import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { ASC, type Validate } from '../../src/index';
import {
  MockErrors,
  MockLayer,
  MockSource,
  MockTimers,
  MockValidate,
} from './mocks';

type Unchecked = Parameters<Validate<string>>[0];

const NO_MEMORY = { disabled: true };
const REFUSED = 'expected a text that is not empty';
// A text that MockValidate refuses, as a layer may hold after another program wrote to it.
const CORRUPT = ' ';

// Typed as an Error, as a validate written in JavaScript may claim, but it is not one.
const NOT_AN_ERROR: Error = { name: 'NotAnError', message: 'not an Error' };

function throwNotAnError(): string {
  throw NOT_AN_ERROR;
}

// A validate written as an async function. Its type hides the promise from the compiler,
// which refuses a validate that says it returns one.
const later: Validate<Unchecked> = async value => await Promise.resolve(value);

function textOrNull(value: Unchecked): string | null {
  return value === null ? null : new MockValidate().validate(value);
}

// A source of values that validate refuses: numbers, and from the given call on, texts.
function numbersUntil(firstText: number): {
  readonly calls: () => number;
  readonly get: () => Promise<Unchecked>;
} {
  let calls = 0;
  return {
    calls: () => calls,
    get: async () => {
      calls += 1;
      return await Promise.resolve(calls < firstText ? calls : 'text');
    },
  };
}

// A source that has no key.
async function miss(): Promise<undefined> {
  await Promise.resolve();
  return undefined;
}

// What the get rejected with, or undefined when it resolved.
async function rejection(get: Promise<string | undefined>): Promise<Unchecked> {
  try {
    await get;
  } catch (thrown) {
    return thrown;
  }
  return undefined;
}

function three(): MockLayer<string>[] {
  return [
    new MockLayer<string>(),
    new MockLayer<string>(),
    new MockLayer<string>(),
  ];
}

describe('ASC with validate', () => {
  it('checks a value of set once, a value of the source once, and never a value from memory', async () => {
    const checks = new MockValidate();
    const source = new MockSource();
    const asc = new ASC(
      { validate: checks.validate, get: source.get },
      new MockTimers(),
    );

    await asc.set('a', 'set value');
    assert.equal(await asc.get('a'), 'set value');
    assert.equal(await asc.get('b'), 'b 1');
    assert.equal(await asc.get('b'), 'b 1');

    assert.equal(checks.calls, 2);
  });

  it('without memory, checks the value of a layer on each get: another program may have changed it', async () => {
    const checks = new MockValidate();
    const layer = new MockLayer<string>();
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = new ASC({
      validate: checks.validate,
      memory: NO_MEMORY,
      layers: [layer],
      get: source.get,
      onError: errors.onError,
    });

    await asc.set('k', 'set value');
    assert.equal(await asc.get('k'), 'set value');
    assert.equal(await asc.get('k'), 'set value');
    assert.equal(checks.calls, 3);

    layer.stored.set('k', CORRUPT);
    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual(errors.reported, [
      { message: REFUSED, failure: { operation: 'get', layer: 0 } },
    ]);
  });

  it('rejects a set with the error that validate threw, before it asks any layer', async () => {
    const checks = new MockValidate();
    const layer = new MockLayer<string>();
    const source = new MockSource();
    const asc = new ASC(
      { validate: checks.validate, layers: [layer], get: source.get },
      new MockTimers(),
    );

    await assert.rejects(
      asc.set('k', CORRUPT),
      (thrown: Error) => thrown === checks.thrown[0],
    );
    assert.equal(layer.sets, 0);
    // Memory did not get the value either: the next get asks the layer and the source.
    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual([layer.gets, source.calls], [1, 1]);
  });

  it('keeps the value as validate returns it, in memory and in each layer', async () => {
    const fast = new MockLayer<string>();
    const slow = new MockLayer<string>();
    slow.stored.set('k', '  padded  ');
    const asc = new ASC(
      { validate: new MockValidate().validate, layers: [fast, slow] },
      new MockTimers(),
    );

    assert.equal(await asc.get('k'), 'padded');
    assert.equal(fast.stored.get('k'), 'padded');
    assert.equal(await asc.get('k'), 'padded');
    assert.equal(fast.gets, 1);

    await asc.set('other', ' set ');
    assert.deepEqual(
      [fast.stored.get('other'), slow.stored.get('other')],
      ['set', 'set'],
    );
    assert.equal(await asc.get('other'), 'set');
  });

  it.each([0, 1, 2])(
    'takes a value that validate refuses in layer %i as an error of that layer, and replaces it',
    async position => {
      const checks = new MockValidate();
      const layers = three();
      layers[position]?.stored.set('k', CORRUPT);
      const errors = new MockErrors();
      const source = new MockSource();
      const asc = new ASC({
        validate: checks.validate,
        memory: NO_MEMORY,
        layers,
        get: source.get,
        onError: errors.onError,
      });

      assert.equal(await asc.get('k'), 'k 1');
      assert.deepEqual(errors.reported, [
        { message: REFUSED, failure: { operation: 'get', layer: position } },
      ]);
      assert.equal(errors.errors[0], checks.thrown[0]);
      assert.deepEqual(
        layers.map(layer => layer.stored.get('k')),
        ['k 1', 'k 1', 'k 1'],
      );
    },
  );

  it('answers from a later layer when an earlier one holds a value that validate refuses', async () => {
    const layers = three();
    layers[0]?.stored.set('k', CORRUPT);
    layers[2]?.stored.set('k', 'from the third');
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = new ASC({
      validate: new MockValidate().validate,
      memory: NO_MEMORY,
      layers,
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'from the third');
    assert.equal(source.calls, 0);
    assert.deepEqual(
      layers.map(layer => [layer.stored.get('k'), layer.sets]),
      [
        ['from the third', 1],
        ['from the third', 1],
        ['from the third', 0],
      ],
    );
    assert.deepEqual(
      errors.reported.map(({ failure }) => failure),
      [{ operation: 'get', layer: 0 }],
    );
  });

  it('rejects a get with the error that validate threw when it refuses the value of the source, and keeps nothing', async () => {
    const checks = new MockValidate();
    const layers = [new MockLayer<string>(), new MockLayer<string>()];
    const errors = new MockErrors();
    const source = numbersUntil(2);
    const asc = new ASC(
      {
        validate: checks.validate,
        layers,
        get: source.get,
        onError: errors.onError,
      },
      new MockTimers(),
    );

    await assert.rejects(
      asc.get('k'),
      (thrown: Error) => thrown === checks.thrown[0],
    );
    assert.deepEqual(errors.reported, [
      { message: REFUSED, failure: { operation: 'get', layer: 2 } },
    ]);
    assert.deepEqual(
      layers.map(layer => layer.sets),
      [0, 0],
    );
    // Nothing was kept, so the next get asks the source again.
    assert.equal(await asc.get('k'), 'text');
    assert.equal(source.calls(), 2);
  });

  it('rejects a get with every error, in the order of the layers, when validate refuses more than one value', async () => {
    const checks = new MockValidate();
    const layers = [new MockLayer<string>(), new MockLayer<string>()];
    layers[0]?.stored.set('k', CORRUPT);
    layers[1]?.stored.set('k', '');
    const errors = new MockErrors();
    const asc = new ASC({
      validate: checks.validate,
      memory: NO_MEMORY,
      layers,
      get: numbersUntil(2).get,
      onError: errors.onError,
    });

    const thrown = await rejection(asc.get('k'));

    assert.ok(thrown instanceof AggregateError);
    assert.equal(thrown.message, '3 layers failed');
    assert.equal(checks.thrown.length, 3);
    assert.equal(thrown.errors.length, 3);
    for (const [at, error] of checks.thrown.entries()) {
      assert.equal(thrown.errors[at], error);
    }
    assert.deepEqual(
      errors.reported.map(({ failure }) => failure.layer),
      [0, 1, 2],
    );
  });

  it('goes past a layer that failed and a layer whose value validate refuses, to the source', async () => {
    const down = new Error('layer down');
    const failing = new MockLayer<string>(down, ['get']);
    const corrupt = new MockLayer<string>();
    corrupt.stored.set('k', CORRUPT);
    const errors = new MockErrors();
    const source = new MockSource();
    const asc = new ASC({
      validate: new MockValidate().validate,
      memory: NO_MEMORY,
      layers: [failing, corrupt],
      get: source.get,
      onError: errors.onError,
    });

    assert.equal(await asc.get('k'), 'k 1');
    assert.deepEqual(errors.reported, [
      { message: 'layer down', failure: { operation: 'get', layer: 0 } },
      { message: REFUSED, failure: { operation: 'get', layer: 1 } },
    ]);
    assert.deepEqual(
      [failing.stored.get('k'), corrupt.stored.get('k')],
      ['k 1', 'k 1'],
    );
  });

  it('rejects with the error of the layer and the error of validate when the source has no value', async () => {
    const down = new Error('layer down');
    const checks = new MockValidate();
    const corrupt = new MockLayer<string>();
    corrupt.stored.set('k', CORRUPT);
    const asc = new ASC({
      validate: checks.validate,
      memory: NO_MEMORY,
      layers: [new MockLayer<string>(down), corrupt],
      get: miss,
    });

    const thrown = await rejection(asc.get('k'));

    assert.ok(thrown instanceof AggregateError);
    assert.equal(thrown.message, '2 layers failed');
    assert.equal(thrown.errors.length, 2);
    assert.equal(thrown.errors[0], down);
    assert.equal(thrown.errors[1], checks.thrown[0]);
  });

  it('does not call validate for a key that no layer has', async () => {
    const checks = new MockValidate();
    const asc = new ASC({
      validate: checks.validate,
      layers: [new MockLayer<string>()],
      get: miss,
    });

    assert.equal(await asc.get('k'), undefined);
    assert.equal(checks.calls, 0);
  });

  it('makes one lookup and one check for parallel gets of one key', async () => {
    const checks = new MockValidate();
    const source = new MockSource();
    const asc = new ASC({ validate: checks.validate, get: source.get });

    assert.deepEqual(
      await Promise.all([asc.get('k'), asc.get('k'), asc.get('k')]),
      ['k 1', 'k 1', 'k 1'],
    );
    assert.deepEqual([source.calls, checks.calls], [1, 1]);
  });

  it('rejects each parallel get with the one error of validate, and asks again on the next get', async () => {
    const checks = new MockValidate();
    const source = numbersUntil(2);
    const asc = new ASC({ validate: checks.validate, get: source.get });

    const rejections = await Promise.all([
      rejection(asc.get('k')),
      rejection(asc.get('k')),
      rejection(asc.get('k')),
    ]);

    assert.deepEqual(
      rejections.map(thrown => thrown === checks.thrown[0]),
      [true, true, true],
    );
    assert.equal(checks.thrown.length, 1);
    assert.equal(await asc.get('k'), 'text');
    assert.equal(source.calls(), 2);
  });

  it('rejects a set with the value that validate threw, and a get with an Error that shows it', async () => {
    const asc = new ASC({
      validate: throwNotAnError,
      memory: NO_MEMORY,
      get: async () => await Promise.resolve('value'),
    });

    await assert.rejects(
      asc.set('k', 'value'),
      (thrown: Error) => thrown === NOT_AN_ERROR,
    );
    await assert.rejects(asc.get('k'), {
      message:
        "a value that is not an Error was thrown: { name: 'NotAnError', message: 'not an Error' }",
    });
  });

  it('refuses a validate that returns a promise, in set and in get', async () => {
    const layer = new MockLayer<Unchecked>();
    const errors = new MockErrors();
    const asc = new ASC<string, Unchecked>({
      validate: later,
      memory: NO_MEMORY,
      layers: [layer],
      get: async () => await Promise.resolve('value'),
      onError: errors.onError,
    });
    const refused = {
      name: 'TypeError',
      message:
        'validate returned a promise. It must return the value itself, at once.',
    };

    await assert.rejects(asc.set('k', 'value'), refused);
    assert.equal(layer.sets, 0);
    await assert.rejects(asc.get('k'), refused);
    assert.deepEqual(
      errors.reported.map(({ failure }) => failure),
      [{ operation: 'get', layer: 1 }],
    );
  });

  it('takes null as a value when validate returns it', async () => {
    let calls = 0;
    const asc = new ASC(
      {
        validate: textOrNull,
        get: async () => {
          calls += 1;
          return await Promise.resolve(null);
        },
      },
      new MockTimers(),
    );

    assert.deepEqual([await asc.get('k'), await asc.get('k')], [null, null]);
    assert.equal(calls, 1);
  });
});
