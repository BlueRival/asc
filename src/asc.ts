// ASC: the layers of a cache, tried in order, with the faster layers filled from the slower.

import {
  parseConfig,
  type CacheLayer,
  type Config,
  type OnError,
  type Operation,
  type TrustedConfig,
  type ValidatedConfig,
} from './config';
import { keyId } from './key';
import { Memory } from './memory';
import { asError, combined } from './thrown';
import { nodeTimers, type Timers } from './timers';

// A layer and its position in config.layers.
interface Entry<K, V> {
  readonly layer: CacheLayer<K, V>;
  readonly position: number;
}

// The first layer that had the key, and the error of each layer that failed before it.
interface Found<V> {
  readonly value: V | undefined;
  readonly index: number;
  readonly errors: readonly Error[];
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

const MEMORY_POSITION = -1;

/** A cache of layers. K is the type of a key, V the type of a value. */
export class ASC<K, V> {
  readonly #check: (value: V) => V;
  readonly #entries: readonly Entry<K, V>[];
  readonly #onError: OnError;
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
    const entries = settings.layers.map((layer, position) => ({
      layer,
      position,
    }));
    const { disabled, ttl } = settings.memory;
    // The memory layer holds only values that came through #check or a layer of the
    // settings, so what it returns is not checked again.
    const memory = {
      layer: new Memory<K, V>(ttl, timers),
      position: MEMORY_POSITION,
    };
    this.#check = settings.check;
    this.#entries = disabled ? entries : [memory, ...entries];
    this.#onError = settings.onError;
  }

  /**
   * The value of the first layer that has the key, after each layer before it got the value.
   * Resolves to undefined when no layer has the key and none failed. Rejects when no layer
   * has the key and one failed: with that error, or with an AggregateError that holds each
   * when more than one failed. A value that the validate of the config refuses is an error
   * of its layer.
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
    await this.#write(id, 'set', async layer => {
      await layer.set?.(key, checked);
    });
  }

  /**
   * Clears the key in each layer that has clear, in order. A get of the key that is running
   * keeps its answer, and no longer writes it to a layer.
   */
  async clear(key: K): Promise<void> {
    const id = keyId(key);
    await this.#write(id, 'clear', async layer => {
      await layer.clear?.(key);
    });
  }

  // A set or clear of a key, on each layer in order. What a lookup found may be older than
  // this write, so a lookup that runs at any moment of it fills no layer: see #mayFill.
  async #write(
    id: string,
    operation: Operation,
    call: (layer: CacheLayer<K, V>) => Promise<void>,
  ): Promise<void> {
    this.#pending.delete(id);
    this.#writing.set(id, this.#writes(id) + 1);
    try {
      await this.#each(this.#entries, operation, call);
    } finally {
      this.#pending.delete(id);
      const left = this.#writes(id) - 1;
      if (left > 0) {
        this.#writing.set(id, left);
      } else {
        this.#writing.delete(id);
      }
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
      const before = this.#entries.slice(0, found.index);
      // Asked before each layer: a set or clear can start while an earlier layer is filled.
      await this.#each(before, 'set', async layer => {
        if (this.#mayFill(task)) {
          await layer.set?.(key, value);
        }
      });
      return value;
    }
    const error = combined(found.errors);
    if (error !== undefined) {
      throw error;
    }
    return undefined;
  }

  async #find(key: K): Promise<Found<V>> {
    const errors: Error[] = [];
    for (const [index, entry] of this.#entries.entries()) {
      try {
        // One layer after the other: a layer is asked only when the ones before it missed.
        const value = await entry.layer.get(key);
        if (value !== undefined) {
          return { value, index, errors };
        }
      } catch (thrown) {
        const error = asError(thrown);
        errors.push(error);
        this.#onError(error, { operation: 'get', layer: entry.position });
      }
    }
    return { value: undefined, index: this.#entries.length, errors };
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
