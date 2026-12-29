// ASC: the layers of a cache, tried in order, with the faster layers filled from the slower.

import {
  parseConfig,
  type CacheLayer,
  type Config,
  type TrustedConfig,
  type ValidatedConfig,
} from './config';
import { keyId } from './key';
import { Memory } from './memory';
import { nodeTimers, type Timers } from './timers';

// The first layer that had the key: its value, and its place among the layers.
interface Found<V> {
  readonly value: V | undefined;
  readonly index: number;
}

// One lookup of a key. The turn tells it from every other lookup of that key.
interface Task<K> {
  readonly id: string;
  readonly key: K;
  readonly turn: symbol;
}

// A lookup that is running, and the value that every get waiting for it gets.
interface Pending<V> {
  readonly turn: symbol;
  readonly value: Promise<V | undefined>;
}

/** A cache of layers. K is the type of a key, V the type of a value. */
export class ASC<K, V> {
  readonly #check: (value: V) => V;
  readonly #layers: readonly CacheLayer<K, V>[];
  // The get of the config, when it has one: the only layer that can fail a get.
  readonly #origin: CacheLayer<K, V> | undefined;
  // One lookup per key at a time: a get of a key that is being looked up waits for it.
  // A set or clear of the key removes the entry, at its start and at its end, so a get that
  // comes after it starts a new lookup.
  readonly #pending = new Map<string, Pending<V>>();
  // How many sets and clears of a key are running now. A key with none has no entry.
  readonly #writing = new Map<string, number>();

  /**
   * Without validate: the get of the config gives the type of a value, and nothing checks
   * a value. Throws when the config is not valid. Tests pass their own timers.
   */
  constructor(config: TrustedConfig<K, V>, timers?: Timers);
  /**
   * With validate in the config: validate gives the type of a value, and checks each value.
   * Throws when the config is not valid.
   */
  constructor(config: ValidatedConfig<K, V>, timers?: Timers);
  constructor(config: Config<K, V>, timers: Timers = nodeTimers) {
    const settings = parseConfig<K, V>(config);
    const { disabled, ttl, maxBytes } = settings.memory;
    // The memory layer holds only values that came through #check or a layer of the
    // settings, so what it returns is not checked again.
    const memory = new Memory<K, V>(ttl, timers, maxBytes);
    this.#check = settings.check;
    this.#layers = disabled ? settings.layers : [memory, ...settings.layers];
    this.#origin = settings.origin ? settings.layers.at(-1) : undefined;
  }

  /**
   * The value of the first layer that has the key, after each layer before it got the value.
   * A layer that throws, or whose value the validate of the config refuses, is passed over
   * as a layer that does not have the key. Resolves to undefined when nothing has the key.
   * Rejects when the key cannot be written as JSON, before any layer is read. Otherwise it
   * rejects only when the get of the config is reached and throws, or validate refuses its
   * value: with what was thrown, as it was thrown.
   */
  async get(key: K): Promise<V | undefined> {
    const id = keyId(key);
    const pending = this.#pending.get(id);
    if (pending !== undefined) {
      return await pending.value;
    }
    const task = { id, key, turn: Symbol(id) };
    // #lookupOnce reads the entry only after an await, so always after this line.
    const value = this.#lookupOnce(task);
    this.#pending.set(id, { turn: task.turn, value });
    return await value;
  }

  /**
   * Sets the value in each layer that has set, in order. With a validate in the config, the
   * value is what validate returns, and a value it refuses rejects with what it threw. A get
   * of the key that is running keeps its answer, and no longer writes it to a layer.
   */
  async set(key: K, value: V): Promise<void> {
    const id = keyId(key);
    const checked = this.#check(value);
    await this.#write(id, async layer => {
      await layer.set?.(key, checked);
    });
  }

  /**
   * Clears the key in each layer that has clear, in order. A get of the key that is running
   * keeps its answer, and no longer writes it to a layer.
   */
  async clear(key: K): Promise<void> {
    const id = keyId(key);
    await this.#write(id, async layer => {
      await layer.clear?.(key);
    });
  }

  // A set or clear of a key, on each layer in order. What a lookup found may be older than
  // this write, so a lookup that runs at any moment of it fills no layer: see #mayFill.
  async #write(
    id: string,
    call: (layer: Readonly<CacheLayer<K, V>>) => Promise<void>,
  ): Promise<void> {
    this.#pending.delete(id);
    this.#writing.set(id, this.#writes(id) + 1);
    // Never rejects: #each passes over a layer that throws.
    await this.#each(this.#layers, call);
    this.#pending.delete(id);
    const left = this.#writes(id) - 1;
    if (left > 0) {
      this.#writing.set(id, left);
    } else {
      this.#writing.delete(id);
    }
  }

  #writes(id: string): number {
    return this.#writing.get(id) ?? 0;
  }

  #isPending(task: Task<K>): boolean {
    return this.#pending.get(task.id)?.turn === task.turn;
  }

  // True when no set or clear of the key ran at any moment of the lookup. One that started
  // or ended during the lookup removed its entry. One that started before the lookup and
  // has not ended is still counted.
  #mayFill(task: Task<K>): boolean {
    return this.#isPending(task) && !this.#writing.has(task.id);
  }

  async #lookupOnce(task: Task<K>): Promise<V | undefined> {
    try {
      return await this.#lookup(task);
    } finally {
      // A newer lookup of the key keeps its entry.
      if (this.#isPending(task)) {
        this.#pending.delete(task.id);
      }
    }
  }

  async #lookup(task: Task<K>): Promise<V | undefined> {
    const { key } = task;
    const found = await this.#find(key);
    const { value } = found;
    if (value !== undefined) {
      const before = this.#layers.slice(0, found.index);
      // Asked before each layer: a set or clear can start while an earlier layer is filled.
      await this.#each(before, async layer => {
        if (this.#mayFill(task)) {
          await layer.set?.(key, value);
        }
      });
    }
    return value;
  }

  // Asks one layer after the other: a layer is asked only when the ones before it did not
  // have the key.
  async #find(key: K): Promise<Found<V>> {
    for (const [index, layer] of this.#layers.entries()) {
      const value = await this.#ask(layer, key);
      if (value !== undefined) {
        return { value, index };
      }
    }
    return { value: undefined, index: this.#layers.length };
  }

  // What a layer has for the key. A layer that throws does not have it: what a layer does
  // about its own errors is the business of the layer. The get of the config is the origin
  // of the values, so what it throws ends the get, as it was thrown.
  async #ask(
    layer: Readonly<CacheLayer<K, V>>,
    key: K,
  ): Promise<V | undefined> {
    if (layer === this.#origin) {
      return await layer.get(key);
    }
    try {
      return await layer.get(key);
    } catch {
      return undefined;
    }
  }

  // Calls the method on each layer in order. A layer that throws is passed over: its error
  // is the business of the layer, and the layers after it still get the call.
  async #each(
    layers: readonly Readonly<CacheLayer<K, V>>[],
    call: (layer: Readonly<CacheLayer<K, V>>) => Promise<void>,
  ): Promise<void> {
    for (const layer of layers) {
      try {
        await call(layer);
      } catch {
        // Passed over.
      }
    }
  }
}
