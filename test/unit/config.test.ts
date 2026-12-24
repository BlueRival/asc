import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { parseConfig } from '../../src/config';

const get = async (): Promise<string> => await Promise.resolve('value');
const stored = async (): Promise<string> => await Promise.resolve(' a ');

function text(value: Parameters<typeof parseConfig>[0]): string {
  if (typeof value !== 'string') {
    throw new TypeError('expected text');
  }
  return value.trim();
}

describe('parseConfig', () => {
  it('fills in the memory layer and places get after the layers', async () => {
    const layer = { get };
    const settings = parseConfig({ layers: [layer], get });

    assert.deepEqual(settings.memory, {
      disabled: false,
      ttl: 1000,
      maxBytes: Number.POSITIVE_INFINITY,
    });
    assert.equal(settings.layers.length, 2);
    assert.equal(settings.layers[0], layer);
    assert.equal(await settings.layers[1]?.get('k'), 'value');
    assert.equal(settings.origin, true);
  });

  it('keeps a layer that is an instance of a class, with the methods of its class', () => {
    class Layer {
      readonly #value = 'own state';
      async get(): Promise<string> {
        return await Promise.resolve(this.#value);
      }
    }
    const layer = new Layer();

    const settings = parseConfig({ layers: [layer] });

    assert.equal(settings.layers[0], layer);
    assert.equal(settings.origin, false);
  });

  it('with validate, calls each method on the layer it was given', async () => {
    class Layer {
      readonly #stored = new Map<string, string>([['k', ' own state ']]);
      async get(key: string): Promise<string | undefined> {
        return await Promise.resolve(this.#stored.get(key));
      }
      async set(key: string, value: string): Promise<void> {
        await Promise.resolve();
        this.#stored.set(key, value);
      }
      async clear(key: string): Promise<void> {
        await Promise.resolve();
        this.#stored.delete(key);
      }
    }
    const [layer] = parseConfig<string, string>({
      validate: text,
      layers: [new Layer()],
    }).layers;

    assert.equal(await layer?.get('k'), 'own state');
    await layer?.set?.('k', 'set');
    assert.equal(await layer?.get('k'), 'set');
    await layer?.clear?.('k');
    assert.equal(await layer?.get('k'), undefined);
  });

  it('with validate, a layer without set and clear is still asked nothing on set and clear', async () => {
    const [layer] = parseConfig<string, string>({ validate: text, get }).layers;

    await layer?.set?.('k', 'v');
    await layer?.clear?.('k');
    assert.equal(await layer?.get('k'), 'value');
  });

  it('takes memory settings as given', () => {
    assert.deepEqual(
      parseConfig({ memory: { disabled: true, ttl: 1.5, maxBytes: 1 }, get })
        .memory,
      { disabled: true, ttl: 1.5, maxBytes: 1 },
    );
  });

  it.each([
    ['0', 0],
    ['less than 0', -1],
    ['more than a timer holds', 2_147_483_648],
    ['not a number', '1000'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('refuses a ttl that is %s', (_name, ttl) => {
    assert.throws(() => parseConfig({ memory: { ttl }, get }), /memory\.ttl/u);
  });

  it.each([
    ['0', 0],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['not a number', '50 MB'],
  ])('refuses a maxBytes that is %s', (_name, maxBytes) => {
    assert.throws(
      () => parseConfig({ memory: { maxBytes }, get }),
      /memory\.maxBytes: expected a number from 1 to 9007199254740991/u,
    );
  });

  it.each([
    ['nothing', undefined],
    ['an array', [{ get }]],
    ['a function', get],
  ])('refuses %s as the config', (_name, config) => {
    assert.throws(() => parseConfig(config), /The config of ASC is not valid/u);
  });

  it('refuses a key it does not know, which is most often a typing error', () => {
    assert.throws(
      () =>
        parseConfig({
          get,
          memroy: {},
          schema: {},
          onError: {},
          memory: { tll: 5 },
        }),
      {
        message:
          'The config of ASC is not valid:\n' +
          '  memory.tll: ASC has no such setting\n' +
          '  memroy: ASC has no such setting\n' +
          '  schema: ASC has no such setting\n' +
          '  onError: ASC has no such setting',
      },
    );
  });

  it.each([
    ['a text', 'on', /memory: expected an object/u],
    ['an array', [], /memory: expected an object/u],
    ['null', null, /memory: expected an object/u],
    ['a disabled that is a text', { disabled: 'no' }, /memory\.disabled: /u],
  ])('refuses a memory that is %s', (_name, memory, problem) => {
    assert.throws(() => parseConfig({ get, memory }), problem);
  });

  it('refuses layers that are not an array', () => {
    assert.throws(
      () => parseConfig({ layers: { get } }),
      /layers: expected an array/u,
    );
  });

  it('lists every problem, each with where it is', () => {
    assert.throws(
      () =>
        parseConfig({
          validate: 'text',
          memory: { ttl: 0 },
          layers: [{ get }, {}],
          get: 1,
        }),
      {
        message:
          'The config of ASC is not valid:\n' +
          '  validate: expected a function\n' +
          '  memory.ttl: expected a number from 1 to 2147483647\n' +
          '  layers.1: expected an object with a get function, and set and clear functions if any\n' +
          '  get: expected a function',
      },
    );
  });

  it('does not keep the array of layers it was given', () => {
    const given = [{ get }];
    const { layers } = parseConfig({ layers: given });
    given.pop();

    assert.equal(layers.length, 1);
  });

  it.each([
    ['without get', {}],
    ['whose get is not a function', { get: 'value' }],
    ['whose set is not a function', { get, set: true }],
    ['that is not an object', 'layer'],
  ])('refuses a layer %s', (_name, layer) => {
    assert.throws(() => parseConfig({ layers: [layer] }), /layers\.0/u);
  });

  it('refuses a get that is not a function', () => {
    assert.throws(
      () => parseConfig({ get: 'value' }),
      /get: expected a function/u,
    );
  });

  it.each([
    ['an object with a parse method', { parse: text }],
    ['null', null],
    ['a text', 'text'],
  ])('refuses a validate that is %s', (_name, validate) => {
    assert.throws(
      () => parseConfig({ get, validate }),
      /validate: expected a function/u,
    );
  });

  it('with validate, checks a set value and each value a layer returns with it', async () => {
    const settings = parseConfig<string, string>({
      validate: text,
      layers: [{ get: stored }],
      get: stored,
    });

    assert.equal(settings.check(' set '), 'set');
    assert.equal(await settings.layers[0]?.get('k'), 'a');
    assert.equal(await settings.layers[1]?.get('k'), 'a');
  });

  it('with validate, rejects a layer value that validate refuses, and passes a miss on', async () => {
    const values = new Map<string, number>([['bad', 1]]);
    const settings = parseConfig<string, string>({
      validate: text,
      get: async (key: string) => await Promise.resolve(values.get(key)),
    });

    await assert.rejects(settings.layers[0]?.get('bad') ?? get(), {
      name: 'TypeError',
      message: 'expected text',
    });
    assert.equal(await settings.layers[0]?.get('miss'), undefined);
  });

  it('without validate, keeps a set value as it is', () => {
    const value = { id: 'a' };

    assert.equal(parseConfig({ get }).check(value), value);
  });

  it('refuses a config with no layer', () => {
    assert.throws(
      () => parseConfig({ memory: { ttl: 1000 } }),
      /has no layer to get a value from/u,
    );
  });
});
