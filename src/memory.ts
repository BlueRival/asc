// The memory layer: the values of this process, each dropped when its time is up, or when a
// new value needs its room.

import type { CacheLayer } from './config';
import { keyId } from './key';
import { sizeOf } from './size';
import type { Cancel, Timers } from './timers';

interface Entry<V> {
  readonly value: V;
  readonly bytes: number;
  readonly cancel: Cancel;
}

/** A cache layer in the memory of this process. Its methods never throw for a valid key. */
export class Memory<K, V> implements CacheLayer<K, V> {
  readonly #ttl: number;
  readonly #timers: Timers;
  readonly #maxBytes: number;
  // In the order of their last use: the one used the longest time ago is first.
  readonly #entries = new Map<string, Entry<V>>();
  // The bytes of all entries. Stays 0 without a limit.
  #bytes = 0;

  /**
   * Each value is kept for ttl milliseconds after it was set. With maxBytes, a set that takes
   * the values over it drops the ones used the longest time ago.
   */
  constructor(
    ttl: number,
    timers: Timers,
    maxBytes: number = Number.POSITIVE_INFINITY,
  ) {
    this.#ttl = ttl;
    this.#timers = timers;
    this.#maxBytes = maxBytes;
  }

  async get(key: K): Promise<V | undefined> {
    await Promise.resolve();
    const id = keyId(key);
    const entry = this.#entries.get(id);
    if (entry !== undefined) {
      this.#entries.delete(id);
      this.#entries.set(id, entry);
    }
    return entry?.value;
  }

  async set(key: K, value: V): Promise<void> {
    await Promise.resolve();
    const id = keyId(key);
    this.#remove(id);
    const bytes = this.#measure(id, value);
    // It would not fit even alone, so nothing is dropped for it.
    if (bytes > this.#maxBytes) {
      return;
    }
    const cancel = this.#timers.start(() => {
      this.#remove(id);
    }, this.#ttl);
    this.#entries.set(id, { value, bytes, cancel });
    this.#bytes += bytes;
    this.#dropOldest();
  }

  async clear(key: K): Promise<void> {
    await Promise.resolve();
    this.#remove(keyId(key));
  }

  // Measuring takes time, so nothing is measured without a limit.
  #measure(id: string, value: V): number {
    return Number.isFinite(this.#maxBytes) ? sizeOf(id, value) : 0;
  }

  // The value that was just set is last and fits alone, so it always stays.
  #dropOldest(): void {
    for (const id of this.#entries.keys()) {
      if (this.#bytes <= this.#maxBytes) {
        return;
      }
      this.#remove(id);
    }
  }

  #remove(id: string): void {
    const entry = this.#entries.get(id);
    if (entry !== undefined) {
      entry.cancel();
      this.#entries.delete(id);
      this.#bytes -= entry.bytes;
    }
  }
}
