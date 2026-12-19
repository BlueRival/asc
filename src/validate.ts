// The check of a value: a function of the application that returns the value or throws.

/**
 * A value nothing has checked yet. It is the type that the checks of JavaScript itself
 * take, so the types of ASC need no package.
 */
export type Unchecked = Parameters<NumberConstructor['isInteger']>[0];

/**
 * Checks a value: returns it as ASC is to keep it, or throws. It returns the value itself,
 * at once, never a promise.
 */
export type Validate<V> = (value: Unchecked) => V;

const PROMISE =
  'validate returned a promise. It must return the value itself, at once.';
const NOTHING =
  'validate returned undefined. It must return the value, or throw.';

function ignore(): void {
  // The promise is refused, whether it resolves or rejects.
}

function isPromise(value: Unchecked): value is PromiseLike<Unchecked> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

/**
 * The value as validate returns it. Throws what validate throws, unchanged, and a TypeError
 * when validate returns a promise or undefined.
 */
export function checked<V>(validate: Validate<V>, value: Unchecked): V {
  const result = validate(value);
  if (isPromise(result)) {
    // Handled here, so that a promise that rejects is not a rejection nothing handles.
    result.then(ignore, ignore);
    throw new TypeError(PROMISE);
  }
  if (result === undefined) {
    throw new TypeError(NOTHING);
  }
  return result;
}
