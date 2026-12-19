// A key as text, so that two keys with the same JSON are the same key. The layers of the
// caller always get the key itself, never this text.

import { asError } from './thrown';
import type { Unchecked } from './validate';

const NOT_JSON =
  'The key cannot be written as JSON. Use a string, a number, an array or a plain object.';

// JSON.stringify() returns undefined, not text, for undefined, a function and a symbol.
function stringify(key: Unchecked): string | undefined {
  try {
    return JSON.stringify(key);
  } catch (thrown) {
    throw new Error(`${NOT_JSON} ${asError(thrown).message}`, {
      cause: thrown,
    });
  }
}

/** The key as JSON text. Throws when JSON.stringify() cannot write the key. */
export function keyId(key: Unchecked): string {
  const text = stringify(key);
  if (text === undefined) {
    throw new Error(NOT_JSON);
  }
  return text;
}
