// The config a caller passes to ASC: its schema, its defaults and its types.

import type { Schema, Unchecked } from './schema';

// The longest delay a Node.js timer holds. Above it, Node.js sets the delay to 1 ms.
const MAX_TIMEOUT_MS = 2_147_483_647;

const DEFAULT_TTL_MS = 1000;

const INVALID = 'The config of ASC is not valid';
const NO_LAYER =
  'The config of ASC has no layer to get a value from. Give layers, get, or both.';
const FUNCTION = 'expected a function';
const SCHEMA =
  'expected a Standard Schema version 1, such as a schema of zod, Valibot or ArkType';
const LAYER =
  'expected an object with a get function, and set and clear functions if any';

// The names of the settings. A config with any other name is refused: it is most often a
// typing error.
const SETTINGS = ['schema', 'memory', 'layers', 'get', 'onError'];
const MEMORY_SETTINGS = ['disabled', 'ttl'];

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

/** A value whose fields can be read: the settings, or one of the objects in them. */
type Fields = Readonly<Record<string, Unchecked>>;

function isObject(value: Unchecked): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFunction(value: Unchecked): boolean {
  return typeof value === 'function';
}

function isAbsentOrFunction(value: Unchecked): boolean {
  return value === undefined || isFunction(value);
}

// A schema may be an object or a function with fields: some libraries make schemas that
// are also called as functions.
function isStandardSchema(value: Unchecked): boolean {
  if (!isObject(value) && !isFunction(value)) {
    return false;
  }
  const standard: Unchecked = Reflect.get(Object(value), '~standard');
  return (
    isObject(standard) &&
    standard['version'] === 1 &&
    isFunction(standard['validate'])
  );
}

// The caller's own objects are kept, not copied: a layer's methods may use its own state.
// This only checks that the methods are there.
function isLayer(value: Unchecked): boolean {
  return (
    isObject(value) &&
    isFunction(value['get']) &&
    isAbsentOrFunction(value['set']) &&
    isAbsentOrFunction(value['clear'])
  );
}

function isTtl(value: Unchecked): boolean {
  return typeof value === 'number' && value >= 1 && value <= MAX_TIMEOUT_MS;
}

// One line when the check fails: where the problem is, then what is wrong.
function unless(passes: boolean, problem: string): readonly string[] {
  return passes ? [] : [problem];
}

function strangers(
  fields: Fields,
  known: readonly string[],
): readonly string[] {
  return Object.keys(fields)
    .filter(key => !known.includes(key))
    .map(key => `${key}: ASC has no such setting`);
}

function memoryProblems(memory: Unchecked): readonly string[] {
  if (memory === undefined) {
    return [];
  }
  if (!isObject(memory)) {
    return ['memory: expected an object'];
  }
  const { disabled, ttl } = memory;
  return [
    ...unless(
      disabled === undefined || typeof disabled === 'boolean',
      'memory.disabled: expected true or false',
    ),
    ...unless(
      ttl === undefined || isTtl(ttl),
      `memory.ttl: expected a number from 1 to ${String(MAX_TIMEOUT_MS)}`,
    ),
    ...strangers(memory, MEMORY_SETTINGS).map(problem => `memory.${problem}`),
  ];
}

function layersProblems(layers: Unchecked): readonly string[] {
  if (layers === undefined) {
    return [];
  }
  if (!Array.isArray(layers)) {
    return ['layers: expected an array'];
  }
  return layers.flatMap((layer: Unchecked, index) =>
    unless(isLayer(layer), `layers.${String(index)}: ${LAYER}`),
  );
}

// Every problem of a config, one line each. Empty when the config is valid.
function problemsOf(config: Unchecked): readonly string[] {
  if (!isObject(config)) {
    return ['expected an object with the settings of ASC'];
  }
  return [
    ...unless(isStandardSchema(config['schema']), `schema: ${SCHEMA}`),
    ...memoryProblems(config['memory']),
    ...layersProblems(config['layers']),
    ...unless(isAbsentOrFunction(config['get']), `get: ${FUNCTION}`),
    ...unless(isAbsentOrFunction(config['onError']), `onError: ${FUNCTION}`),
    ...strangers(config, SETTINGS),
  ];
}

// The checks above looked at every field that the type Config names.
function isConfig<K, V>(config: Unchecked): config is Config<K, V> {
  return problemsOf(config).length === 0;
}

function ignore(): void {
  // No onError: the caller chose not to hear about the errors of layers.
}

// A new array: a change the caller makes to its own array later does not reach ASC.
function layersOf<K, V>({
  layers = [],
  get,
}: Config<K, V>): readonly CacheLayer<K, V>[] {
  return get === undefined ? [...layers] : [...layers, { get }];
}

function memoryOf({
  disabled = false,
  ttl = DEFAULT_TTL_MS,
}: MemoryConfig = {}): Settings<never, never>['memory'] {
  return { disabled, ttl };
}

/** The settings of a config. Throws an error that lists every problem of the config. */
export function parseConfig<K, V>(config: Unchecked): Settings<K, V> {
  if (!isConfig<K, V>(config)) {
    const problems = problemsOf(config).map(problem => `  ${problem}`);
    throw new Error(`${INVALID}:\n${problems.join('\n')}`);
  }
  const layers = layersOf(config);
  if (layers.length === 0) {
    throw new Error(NO_LAYER);
  }
  return {
    schema: config.schema,
    memory: memoryOf(config.memory),
    layers,
    onError: config.onError ?? ignore,
  };
}
