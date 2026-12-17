// The config a caller passes to ASC: its schema, its defaults and its types.

import { z } from 'zod';
import { parseWith, type Unchecked } from './parse';
import type { Schema } from './schema';

// The longest delay a Node.js timer holds. Above it, Node.js sets the delay to 1 ms.
const MAX_TIMEOUT_MS = 2_147_483_647;

const DEFAULT_TTL_MS = 1000;

const INVALID = 'The config of ASC is not valid';
const NO_LAYER =
  'The config of ASC has no layer to get a value from. Give layers, get, or both.';
const FUNCTION = 'expected a function';

/**
 * One cache layer: where values are looked up and, when it has set and clear, kept. get
 * resolves to undefined when the layer does not have the key.
 */
export interface CacheLayer<K, V> {
  get(key: K): Promise<V | undefined>;
  set?(key: K, value: V): Promise<void>;
  clear?(key: K): Promise<void>;
}

/** The memory layer of ASC, which comes before the layers of the config. */
export interface MemoryConfig {
  /** True: no memory layer. Default false. */
  readonly disabled?: boolean;
  /** How long a value is kept, in milliseconds. Default 1000. */
  readonly ttl?: number;
}

/** What a layer was doing when it failed. */
export type Operation = 'clear' | 'get' | 'set';

/** Where an error came from. */
export interface Failure {
  readonly operation: Operation;
  /**
   * The position of the layer in config.layers, from 0. The get of the config comes after
   * them: its position is the number of layers.
   */
  readonly layer: number;
}

/** Receives each error of a layer. ASC goes on to the next layer. */
export type OnError = (error: Error, failure: Failure) => void;

/** What a caller passes to new ASC(). */
export interface Config<K, V> {
  /** The schema of a value. Each value from set and from a layer is checked against it. */
  readonly schema: Schema<V>;
  readonly memory?: MemoryConfig;
  readonly layers?: readonly CacheLayer<K, V>[];
  /** The last layer: the source of the values. The same as a layer with only get. */
  readonly get?: CacheLayer<K, V>['get'];
  readonly onError?: OnError;
}

/** The config with its defaults filled in and get placed after the layers. */
export interface Settings<K, V> {
  readonly schema: Schema<V>;
  readonly memory: { readonly disabled: boolean; readonly ttl: number };
  readonly layers: readonly CacheLayer<K, V>[];
  readonly onError: OnError;
}

// zod checks that a value is a function. parse() would wrap it, so only success is used.
const functionCheck = z.function();

function isFunction(value: Unchecked): boolean {
  return functionCheck.safeParse(value).success;
}

const functionSchema = z.custom<(...args: readonly never[]) => void>(
  isFunction,
  FUNCTION,
);

// The caller's own objects are kept, not copied: a layer's methods may use its own state.
// The shapes only check that the methods are there.
const layerShape = z.looseObject({
  get: functionSchema,
  set: functionSchema.optional(),
  clear: functionSchema.optional(),
});

const standardShape = z.looseObject({
  '~standard': z.looseObject({
    version: z.literal(1),
    validate: functionSchema,
  }),
});

const memorySchema = z
  .strictObject({
    disabled: z.boolean().default(false),
    ttl: z.number().min(1).max(MAX_TIMEOUT_MS).default(DEFAULT_TTL_MS),
  })
  .prefault({});

function layerSchema<K, V>() {
  return z.custom<CacheLayer<K, V>>(
    value => layerShape.safeParse(value).success,
    'expected an object with a get function, and set and clear functions if any',
  );
}

function configSchema<K, V>() {
  return z.strictObject({
    schema: z.custom<Schema<V>>(
      value => standardShape.safeParse(value).success,
      'expected a Standard Schema version 1, such as a schema of zod',
    ),
    memory: memorySchema,
    layers: z.array(layerSchema<K, V>()).readonly().default([]),
    get: z.custom<CacheLayer<K, V>['get']>(isFunction, FUNCTION).optional(),
    onError: z.custom<OnError>(isFunction, FUNCTION).optional(),
  });
}

function ignore(): void {
  // No onError: the caller chose not to hear about the errors of layers.
}

/** The settings of a config. Throws an error that lists every problem of the config. */
export function parseConfig<K, V>(config: Unchecked): Settings<K, V> {
  const parsed = parseWith(configSchema<K, V>(), config, INVALID);
  const layers =
    parsed.get === undefined
      ? parsed.layers
      : [...parsed.layers, { get: parsed.get }];
  if (layers.length === 0) {
    throw new Error(NO_LAYER);
  }
  return {
    schema: parsed.schema,
    memory: parsed.memory,
    layers,
    onError: parsed.onError ?? ignore,
  };
}
