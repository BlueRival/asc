// The config a caller passes to ASC: its settings, its defaults and its types.

import { checked, type Unchecked, type Validate } from './validate';

// The longest delay a Node.js timer holds. Above it, Node.js sets the delay to 1 ms.
const MAX_TIMEOUT_MS = 2_147_483_647;

const DEFAULT_TTL_MS = 1000;

const INVALID = 'The config of ASC is not valid';
const NO_LAYER =
  'The config of ASC has no layer to get a value from. Give layers, get, or both.';
const FUNCTION = 'expected a function';
const LAYER =
  'expected an object with a get function, and set and clear functions if any';

// The names of the settings. A config with any other name is refused: it is most often a
// typing error.
const SETTINGS = ['validate', 'memory', 'layers', 'get'];
const MEMORY_SETTINGS = ['disabled', 'ttl', 'maxBytes'];

/**
 * One cache layer: where values are looked up and, when it has set and clear, kept. Write
 * your own for Redis, Memcached, a file or any other store, and give it to ASC in the layers
 * of the config.
 *
 * K is the type of a key and V the type of a value. They must be the types of the ASC that
 * gets the layer, or the config does not compile. Each member takes every key and every
 * value of those types: a set that takes only some of them does not fit.
 *
 * ASC calls each method on the layer itself and waits for its promise. It passes over a
 * layer that throws: in a get that layer does not have the key, and a set or a clear goes on
 * with the next layer.
 */
export interface CacheLayer<K, V> {
  /**
   * Resolves to the value the layer has for the key, or to undefined when it has none. The
   * key is the one that ASC was given, not its JSON.
   */
  get: (key: K) => Promise<V | undefined>;
  /**
   * Keeps the value for the key. ASC calls it in set(), and after a get found the value in a
   * slower layer. How long the value is kept is up to the layer. Without set, ASC only reads
   * the layer.
   */
  set?: (key: K, value: V) => Promise<void>;
  /** Removes the key. ASC calls it in clear(). Without clear, the layer keeps its value. */
  clear?: (key: K) => Promise<void>;
}

/** The memory layer of ASC, which comes before the layers of the config. */
export interface MemoryConfig {
  /** True: no memory layer. Default false. */
  readonly disabled?: boolean;
  /** How long a value is kept, in milliseconds. Default 1000. */
  readonly ttl?: number;
  /**
   * About how many bytes the values may take. A set that takes them over it drops the values
   * used the longest time ago. Default: no limit.
   */
  readonly maxBytes?: number;
}

// What a validate may return, said where the compiler shows it: a value, never a promise and
// never undefined. A validate that returns one of those does not fit its own type.
type Returns<V> = 0 extends 1 & V
  ? Unchecked
  : [V] extends [PromiseLike<Unchecked>]
    ? 'validate returns the value itself, never a promise'
    : [V] extends [void]
      ? 'validate returns the value or throws, never undefined'
      : Unchecked;

// A layer as the compiler takes it while it does not know the type of a value yet. Its
// members are methods, which the compiler compares less strictly than those of CacheLayer.
interface AnyValueLayer<K, V> {
  get(key: K): Promise<V | undefined>;
  set?(key: K, value: V): Promise<void>;
  clear?(key: K): Promise<void>;
}

// A layer of a config. The compiler first looks at a config before a validate or a get
// written in place has given the type of a value, and takes a value of any type for it. A
// strict check at that moment would refuse every layer with set, so the strict check comes
// once the type is known. A cache whose values are of any type keeps the less strict one.
type ConfigLayer<K, V> = Unchecked extends V
  ? AnyValueLayer<K, V>
  : Readonly<CacheLayer<K, V>>;

// The settings that a config has with and without validate. A layer never gives the type of
// a value: it has to fit the type that validate, or the get of the config, gives.
interface SharedConfig<K, V> {
  readonly memory?: MemoryConfig;
  readonly layers?: readonly ConfigLayer<K, NoInfer<V>>[];
}

/**
 * A config with validate. validate gives the type of a value. It runs on each value of
 * set(), and on each value that a layer or the get of the config returns.
 */
export interface ValidatedConfig<K, V> extends SharedConfig<K, V> {
  /** Returns the value as ASC is to keep it, or throws. Never returns a promise. */
  readonly validate: Returns<NoInfer<V>> & Validate<V>;
  /**
   * The last layer: the source of the values. validate checks what it resolves to, so it
   * may resolve to a value of any type. undefined: the source does not have the key.
   */
  readonly get?: (key: K) => Promise<Unchecked>;
}

/**
 * A config without validate: nothing checks a value. The get of the config gives the type
 * of a value, and each layer is trusted to return that type.
 */
export interface TrustedConfig<K, V> extends SharedConfig<K, V> {
  readonly validate?: undefined;
  /** The last layer: the source of the values. The same as a layer with only get. */
  readonly get?: CacheLayer<K, V>['get'];
}

/**
 * What new ASC() takes: one of the two. A value of this type is passed as the one it is,
 * so a function that hands a config on takes TrustedConfig or ValidatedConfig.
 */
export type Config<K, V> = TrustedConfig<K, V> | ValidatedConfig<K, V>;

/** The config with its defaults filled in and get placed after the layers. */
export interface Settings<K, V> {
  /** The value of a set as ASC keeps it: what validate returns, or the value itself. */
  readonly check: (value: V) => V;
  readonly memory: {
    readonly disabled: boolean;
    readonly ttl: number;
    /** Infinity: no limit. */
    readonly maxBytes: number;
  };
  /** With validate, the get of each layer returns only a value that validate returned. */
  readonly layers: readonly CacheLayer<K, V>[];
  /** True when the last of the layers is the get of the config: the origin of the values. */
  readonly origin: boolean;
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

// Only checks that the methods are there.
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

function isMaxBytes(value: Unchecked): boolean {
  return (
    typeof value === 'number' && value >= 1 && value <= Number.MAX_SAFE_INTEGER
  );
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
  const { disabled, ttl, maxBytes } = memory;
  return [
    ...unless(
      disabled === undefined || typeof disabled === 'boolean',
      'memory.disabled: expected true or false',
    ),
    ...unless(
      ttl === undefined || isTtl(ttl),
      `memory.ttl: expected a number from 1 to ${String(MAX_TIMEOUT_MS)}`,
    ),
    ...unless(
      maxBytes === undefined || isMaxBytes(maxBytes),
      `memory.maxBytes: expected a number from 1 to ${String(Number.MAX_SAFE_INTEGER)}`,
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
    ...unless(isAbsentOrFunction(config['validate']), `validate: ${FUNCTION}`),
    ...memoryProblems(config['memory']),
    ...layersProblems(config['layers']),
    ...unless(isAbsentOrFunction(config['get']), `get: ${FUNCTION}`),
    ...strangers(config, SETTINGS),
  ];
}

// The checks above looked at every field that the type Config names.
function isConfig<K, V>(config: Unchecked): config is Config<K, V> {
  return problemsOf(config).length === 0;
}

function memoryOf({
  disabled = false,
  ttl = DEFAULT_TTL_MS,
  maxBytes = Number.POSITIVE_INFINITY,
}: MemoryConfig = {}): Settings<never, never>['memory'] {
  return { disabled, ttl, maxBytes };
}

// A layer whose get resolves to a value that nothing has checked yet.
interface UncheckedLayer<K, V> {
  get(key: K): Promise<Unchecked>;
  set?(key: K, value: V): Promise<void>;
  clear?(key: K): Promise<void>;
}

// The layer with validate on what its get returns. It calls the methods on the layer it was
// given, so a layer that is an instance of a class keeps its own state.
function validated<K, V>(
  layer: UncheckedLayer<K, V>,
  validate: Validate<V>,
): CacheLayer<K, V> {
  return {
    get: async key => {
      const value = await layer.get(key);
      return value === undefined ? undefined : checked(validate, value);
    },
    set: async (key, value) => {
      await layer.set?.(key, value);
    },
    clear: async key => {
      await layer.clear?.(key);
    },
  };
}

function withValidate<K, V>({
  validate,
  layers = [],
  get,
}: ValidatedConfig<K, V>): Pick<Settings<K, V>, 'check' | 'layers'> {
  const all: readonly UncheckedLayer<K, V>[] =
    get === undefined ? layers : [...layers, { get }];
  return {
    check: value => checked(validate, value),
    layers: all.map(layer => validated(layer, validate)),
  };
}

function same<V>(value: V): V {
  return value;
}

// A new array: a change the caller makes to its own array later does not reach ASC.
function trusted<K, V>({
  layers = [],
  get,
}: TrustedConfig<K, V>): Pick<Settings<K, V>, 'check' | 'layers'> {
  return {
    check: same,
    layers: get === undefined ? [...layers] : [...layers, { get }],
  };
}

function hasValidate<K, V>(
  config: Config<K, V>,
): config is ValidatedConfig<K, V> {
  return config.validate !== undefined;
}

/** The settings of a config. Throws an error that lists every problem of the config. */
export function parseConfig<K, V>(config: Unchecked): Settings<K, V> {
  if (!isConfig<K, V>(config)) {
    const problems = problemsOf(config).map(problem => `  ${problem}`);
    throw new Error(`${INVALID}:\n${problems.join('\n')}`);
  }
  const values = hasValidate(config)
    ? withValidate<K, V>(config)
    : trusted<K, V>(config);
  if (values.layers.length === 0) {
    throw new Error(NO_LAYER);
  }
  return {
    ...values,
    memory: memoryOf(config.memory),
    origin: config.get !== undefined,
  };
}
