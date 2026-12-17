// ASC: the layers of a cache, tried in order, with the faster layers filled from the slower.

import {
  parseConfig,
  type CacheLayer,
  type Config,
  type OnError,
  type Operation,
} from './config';
import { keyId } from './key';
import { Memory } from './memory';
import { checkValue, type Schema } from './schema';
import { asError } from './thrown';
import { nodeTimers, type Timers } from './timers';

// A layer and its position in config.layers. The memory layer holds only checked values,
// so what it returns is not checked again.
interface Entry<K, V> {
  readonly layer: CacheLayer<K, V>;
  readonly position: number;
  readonly checked: boolean;
}

// The first layer that had the key, and the last error before it.
interface Found<V> {
  readonly value: V | undefined;
  readonly index: number;
  readonly error: Error | undefined;
}

const MEMORY_POSITION = -1;

/** A cache of layers. K is the type of a key, V the type of a value. */
export class ASC<K, V> {
  readonly #schema: Schema<V>;
  readonly #entries: readonly Entry<K, V>[];
  readonly #onError: OnError;
  // One lookup per key at a time: a get of a key that is being looked up waits for it.
  readonly #pending = new Map<string, Promise<V | undefined>>();

  /** Throws when the config is not valid. Tests pass their own timers. */
  constructor(config: Config<K, V>, timers: Timers = nodeTimers) {
    const settings = parseConfig<K, V>(config);
    const entries = settings.layers.map((layer, position) => ({
      layer,
      position,
      checked: false,
    }));
    const { disabled, ttl } = settings.memory;
    const memory = {
      layer: new Memory<K, V>(ttl, timers),
      position: MEMORY_POSITION,
      checked: true,
    };
    this.#schema = settings.schema;
    this.#entries = disabled ? entries : [memory, ...entries];
    this.#onError = settings.onError;
  }

  /**
   * The value of the first layer that has the key, after each layer before it got the value.
   * Resolves to undefined when no layer has the key and none failed. Rejects with the last
   * error when no layer has the key and one failed. A value that does not match the schema
   * is an error of its layer.
   */
  async get(key: K): Promise<V | undefined> {
    const id = keyId(key);
    const pending = this.#pending.get(id);
    if (pending !== undefined) {
      return await pending;
    }
    // #lookupOnce removes the entry only after an await, so always after this line.
    const lookup = this.#lookupOnce(id, key);
    this.#pending.set(id, lookup);
    return await lookup;
  }

  /** Checks the value, then sets it in each layer that has set, in order. */
  async set(key: K, value: V): Promise<void> {
    keyId(key);
    const checked = await checkValue(this.#schema, value);
    await this.#each(this.#entries, 'set', async layer => {
      await layer.set?.(key, checked);
    });
  }

  /** Clears the key in each layer that has clear, in order. */
  async clear(key: K): Promise<void> {
    keyId(key);
    await this.#each(this.#entries, 'clear', async layer => {
      await layer.clear?.(key);
    });
  }

  async #lookupOnce(id: string, key: K): Promise<V | undefined> {
    try {
      return await this.#lookup(key);
    } finally {
      this.#pending.delete(id);
    }
  }

  async #lookup(key: K): Promise<V | undefined> {
    const found = await this.#find(key);
    const { value } = found;
    if (value !== undefined) {
      const before = this.#entries.slice(0, found.index);
      await this.#each(before, 'set', async layer => {
        await layer.set?.(key, value);
      });
      return value;
    }
    if (found.error !== undefined) {
      throw found.error;
    }
    return undefined;
  }

  async #find(key: K): Promise<Found<V>> {
    let error: Error | undefined;
    for (const [index, entry] of this.#entries.entries()) {
      try {
        // One layer after the other: a layer is asked only when the ones before it missed.
        const value = await this.#ask(entry, key);
        if (value !== undefined) {
          return { value, index, error };
        }
      } catch (thrown) {
        error = asError(thrown);
        this.#onError(error, { operation: 'get', layer: entry.position });
      }
    }
    return { value: undefined, index: this.#entries.length, error };
  }

  async #ask(entry: Entry<K, V>, key: K): Promise<V | undefined> {
    const value = await entry.layer.get(key);
    if (value === undefined || entry.checked) {
      return value;
    }
    return await checkValue(this.#schema, value);
  }

  // Calls the method on each layer in order. A layer that throws is reported, not retried.
  async #each(
    entries: readonly Entry<K, V>[],
    operation: Operation,
    call: (layer: CacheLayer<K, V>) => Promise<void>,
  ): Promise<void> {
    for (const entry of entries) {
      try {
        await call(entry.layer);
      } catch (thrown) {
        this.#onError(asError(thrown), { operation, layer: entry.position });
      }
    }
  }
}
