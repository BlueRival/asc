import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { parseConfig } from '../../src/config';

const get = async (): Promise<string> => await Promise.resolve('value');
const schema = z.string();

describe('parseConfig', () => {
  it('fills in the memory layer and places get after the layers', async () => {
    const layer = { get };
    const settings = parseConfig({ schema, layers: [layer], get });

    assert.deepEqual(settings.memory, { disabled: false, ttl: 1000 });
    assert.equal(settings.layers.length, 2);
    assert.equal(settings.layers[0], layer);
    assert.equal(await settings.layers[1]?.get('k'), 'value');
  });

  it('keeps a layer that is an instance of a class, with the methods of its class', () => {
    class Layer {
      readonly #value = 'own state';
      async get(): Promise<string> {
        return await Promise.resolve(this.#value);
      }
    }
    const layer = new Layer();

    assert.equal(parseConfig({ schema, layers: [layer] }).layers[0], layer);
  });

  it('takes memory settings as given', () => {
    assert.deepEqual(
      parseConfig({ schema, memory: { disabled: true, ttl: 1.5 }, get }).memory,
      { disabled: true, ttl: 1.5 },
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
    assert.throws(
      () => parseConfig({ schema, memory: { ttl }, get }),
      /memory\.ttl/u,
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
      () => parseConfig({ schema, get, memroy: {}, memory: { tll: 5 } }),
      {
        message:
          'The config of ASC is not valid:\n' +
          '  memory.tll: ASC has no such setting\n' +
          '  memroy: ASC has no such setting',
      },
    );
  });

  it.each([
    ['a text', 'on', /memory: expected an object/u],
    ['an array', [], /memory: expected an object/u],
    ['null', null, /memory: expected an object/u],
    ['a disabled that is a text', { disabled: 'no' }, /memory\.disabled: /u],
  ])('refuses a memory that is %s', (_name, memory, problem) => {
    assert.throws(() => parseConfig({ schema, get, memory }), problem);
  });

  it('refuses layers that are not an array', () => {
    assert.throws(
      () => parseConfig({ schema, layers: { get } }),
      /layers: expected an array/u,
    );
  });

  it('lists every problem, each with where it is', () => {
    assert.throws(
      () => parseConfig({ memory: { ttl: 0 }, layers: [{ get }, {}], get: 1 }),
      {
        message:
          'The config of ASC is not valid:\n' +
          '  schema: expected a Standard Schema version 1, such as a schema of zod, Valibot or ArkType\n' +
          '  memory.ttl: expected a number from 1 to 2147483647\n' +
          '  layers.1: expected an object with a get function, and set and clear functions if any\n' +
          '  get: expected a function',
      },
    );
  });

  it('does not keep the array of layers it was given', () => {
    const given = [{ get }];
    const { layers } = parseConfig({ schema, layers: given });
    given.pop();

    assert.equal(layers.length, 1);
  });

  it.each([
    ['without get', {}],
    ['whose get is not a function', { get: 'value' }],
    ['whose set is not a function', { get, set: true }],
    ['that is not an object', 'layer'],
  ])('refuses a layer %s', (_name, layer) => {
    assert.throws(() => parseConfig({ schema, layers: [layer] }), /layers\.0/u);
  });

  it('refuses a get and an onError that are not functions', () => {
    assert.throws(
      () => parseConfig({ schema, get: 'value', onError: 'log' }),
      /get: .*\n.*onError: /u,
    );
  });

  it.each([
    ['no schema', {}],
    ['a schema that is not a Standard Schema', { schema: { parse: get } }],
    [
      'a schema of another version',
      { schema: { '~standard': { version: 2, validate: get } } },
    ],
  ])('refuses %s', (_name, given) => {
    assert.throws(() => parseConfig({ get, ...given }), /schema: /u);
  });

  it('takes a schema that is a function, as some schema libraries make them', () => {
    const callable = Object.assign(() => 'called', {
      '~standard': schema['~standard'],
    });

    assert.equal(parseConfig({ schema: callable, get }).schema, callable);
  });

  it('keeps the schema it was given', () => {
    assert.equal(parseConfig({ schema, get }).schema, schema);
  });

  it('refuses a config with no layer', () => {
    assert.throws(
      () => parseConfig({ schema, memory: { ttl: 1000 } }),
      /has no layer to get a value from/u,
    );
  });

  it('gives an onError that does nothing when none is given', () => {
    const { onError } = parseConfig({ schema, get });

    assert.doesNotThrow(() => {
      onError(new Error('x'), { operation: 'get', layer: 0 });
    });
  });
});
