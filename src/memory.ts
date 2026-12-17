// The memory layer: the values of this process, each dropped when its time is up.

import type { CacheLayer } from './config';
import { keyId } from './key';
import type { Cancel, Timers } from './timers';

interface Entry<V> {
  readonly value: V;
  readonly cancel: Cancel;
}

/** A cache layer in the memory of this process. Its methods never throw for a valid key. */
export class Memory<K, V> implements CacheLayer<K, V> {
  readonly #ttl: number;
  readonly #timers: Timers;
  readonly #entries = new Map<string, Entry<V>>();

  /** Each value is kept for ttl milliseconds after it was set. */
  constructor(ttl: number, timers: Timers) {
    this.#ttl = ttl;
    this.#timers = timers;
  }

  async get(key: K): Promise<V | undefined> {
    await Promise.resolve();
    return this.#entries.get(keyId(key))?.value;
  }

  async set(key: K, value: V): Promise<void> {
    await Promise.resolve();
    const id = keyId(key);
    this.#remove(id);
    const cancel = this.#timers.start(() => {
      this.#entries.delete(id);
    }, this.#ttl);
    this.#entries.set(id, { value, cancel });
  }

  async clear(key: K): Promise<void> {
    await Promise.resolve();
    this.#remove(keyId(key));
  }

  #remove(id: string): void {
    this.#entries.get(id)?.cancel();
    this.#entries.delete(id);
  }
}
