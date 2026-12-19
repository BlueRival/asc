// What JSON.stringify() threw for a key. That can be any value, and reading the value can
// throw again, so nothing in this file throws.

import { inspect } from 'node:util';
import type { Unchecked } from './validate';

const NOT_SHOWN = 'a value was thrown that cannot be shown';

/**
 * The thrown value itself when it is an Error, and otherwise an Error that shows the value.
 * Never throws.
 */
export function asError(thrown: Unchecked): Error {
  try {
    return thrown instanceof Error
      ? thrown
      : new Error(
          `a value that is not an Error was thrown: ${inspect(thrown)}`,
        );
  } catch {
    return new Error(NOT_SHOWN);
  }
}
