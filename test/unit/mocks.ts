// Mocks of what ASC talks to: cache layers and timers. Nothing here waits for time to pass:
// a test fires each timer itself.

import {
  ASC,
  type CacheLayer,
  type Failure,
  type Operation,
  type TrustedConfig,
  type Validate,
} from '../../src/index';
import type { Timers } from '../../src/timers';

interface Timer {
  readonly callback: () => void;
  readonly ms: number;
  cancelled: boolean;
}

/** Timers that fire only when the test says so. */
export class MockTimers implements Timers {
  readonly #timers: Timer[] = [];

  readonly start = (callback: () => void, ms: number): (() => void) => {
    const timer: Timer = { callback, ms, cancelled: false };
    this.#timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  };

  /** The delays of the timers that have not fired and were not cancelled. */
  get waiting(): readonly number[] {
    return this.#timers
      .filter(timer => !timer.cancelled)
      .map(timer => timer.ms);
  }

  /** Fires every timer that is waiting. */
  fireAll(): void {
    const due = this.#timers.filter(timer => !timer.cancelled);
    this.#timers.length = 0;
    for (const timer of due) {
      timer.callback();
    }
  }
}

const EVERY_OPERATION: readonly Operation[] = ['get', 'set', 'clear'];

/** A cache layer that keeps values in a Map and counts the calls of each method. */
export class MockLayer<V> implements CacheLayer<string, V> {
  readonly stored = new Map<string, V>();
  gets = 0;
  sets = 0;
  clears = 0;
  readonly #failure: Error | undefined;
  readonly #failing: readonly Operation[];

  /**
   * With a failure, each method named in failing throws it after it was counted. Without
   * failing, every method does.
   */
  constructor(
    failure?: Error,
    failing: readonly Operation[] = EVERY_OPERATION,
  ) {
    this.#failure = failure;
    this.#failing = failing;
  }

  async get(key: string): Promise<V | undefined> {
    this.gets += 1;
    await Promise.resolve();
    this.#fail('get');
    return this.stored.get(key);
  }

  async set(key: string, value: V): Promise<void> {
    this.sets += 1;
    await Promise.resolve();
    this.#fail('set');
    this.stored.set(key, value);
  }

  async clear(key: string): Promise<void> {
    this.clears += 1;
    await Promise.resolve();
    this.#fail('clear');
    this.stored.delete(key);
  }

  #fail(operation: Operation): void {
    if (this.#failure !== undefined && this.#failing.includes(operation)) {
      throw this.#failure;
    }
  }
}

/** A source of values: answers each get with the next value of a counter, and counts calls. */
export class MockSource {
  calls = 0;

  readonly get = async (key: string): Promise<string> => {
    this.calls += 1;
    return await Promise.resolve(`${key} ${String(this.calls)}`);
  };
}

/** Collects what ASC reports through onError. */
export class MockErrors {
  readonly reported: { readonly message: string; readonly failure: Failure }[] =
    [];

  /** The errors themselves, in the order they came. */
  readonly errors: Error[] = [];

  readonly onError = (error: Error, failure: Failure): void => {
    this.errors.push(error);
    this.reported.push({ message: error.message, failure });
  };
}

function notStarted(): void {
  throw new Error('the promise has not started');
}

/** A promise and the function that resolves it, for a layer whose get the test finishes. */
export function deferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
} {
  let resolve: (value: T) => void = notStarted;
  const promise = new Promise<T>(settle => {
    resolve = settle;
  });
  return { promise, resolve };
}

/** What holds one set or clear of a HeldLayer until the test releases it. */
export interface Hold {
  readonly started: ReturnType<typeof deferred<void>>;
  readonly released: ReturnType<typeof deferred<void>>;
}

export function hold(): Hold {
  return { started: deferred<void>(), released: deferred<void>() };
}

/**
 * A cache layer whose sets and clears each take the next hold, say that they started, and
 * wait until the test releases them. A call after the last hold does not wait.
 */
export class HeldLayer implements CacheLayer<string, string> {
  readonly stored = new Map<string, string>();
  sets = 0;
  readonly #holds: Hold[];

  constructor(holds: readonly Hold[]) {
    this.#holds = [...holds];
  }

  async get(key: string): Promise<string | undefined> {
    return await Promise.resolve(this.stored.get(key));
  }

  async set(key: string, value: string): Promise<void> {
    this.sets += 1;
    await this.#wait();
    this.stored.set(key, value);
  }

  async clear(key: string): Promise<void> {
    await this.#wait();
    this.stored.delete(key);
  }

  async #wait(): Promise<void> {
    const held = this.#holds.shift();
    if (held !== undefined) {
      held.started.resolve();
      await held.released.promise;
    }
  }
}

/** What MockValidate throws: an error class of its own, as a schema library has one. */
export class NotText extends Error {
  constructor() {
    super('expected a text that is not empty');
  }
}

/**
 * A validate that counts its calls and keeps each error it threw. A value is a text with at
 * least one character that is not a space. It returns the text without the spaces around
 * it, so a test can see that ASC keeps what validate returns.
 */
export class MockValidate {
  calls = 0;
  readonly thrown: NotText[] = [];

  readonly validate: Validate<string> = value => {
    this.calls += 1;
    if (typeof value !== 'string' || value.trim() === '') {
      const error = new NotText();
      this.thrown.push(error);
      throw error;
    }
    return value.trim();
  };
}

/** A test that holds for a config with and without validate runs once for each mode. */
export type Mode = 'with validate' | 'without validate';

export const MODES: readonly Mode[] = ['without validate', 'with validate'];

/** A cache of the config as the mode has it: as given, or with a MockValidate added. */
export function cacheOf(
  mode: Mode,
  config: TrustedConfig<string, string>,
  timers: Timers = new MockTimers(),
): ASC<string, string> {
  return mode === 'with validate'
    ? new ASC({ ...config, validate: new MockValidate().validate }, timers)
    : new ASC(config, timers);
}
