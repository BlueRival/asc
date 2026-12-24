# How ASC is built

ASC is one class, `ASC`, in about 800 lines of TypeScript in `src`. It has no runtime dependencies and runs in
one Node.js process. This page says what each part does and how a call moves through them.

## The parts

| File              | What it holds                                                                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/asc.ts`      | The class `ASC`: `get()`, `set()` and `clear()`, the order of the layers, and one lookup per key.                                                  |
| `src/config.ts`   | The config a caller passes: its types, its checks, and its defaults. A config that is not valid throws.                                            |
| `src/memory.ts`   | The memory layer: a `Map` in this process. An entry is dropped when its time to live is up, or when a set takes the values over `memory.maxBytes`. |
| `src/size.ts`     | About how many bytes a value takes in the memory layer, for that limit.                                                                            |
| `src/key.ts`      | A key as JSON text, so that two keys with the same JSON are the same key.                                                                          |
| `src/validate.ts` | The call of the caller's `validate`, which must return the value at once or throw.                                                                 |
| `src/thrown.ts`   | Turns anything thrown into an `Error` for messages.                                                                                                |
| `src/timers.ts`   | The timers of Node.js, behind an interface, so tests can pass their own.                                                                           |
| `src/index.ts`    | What the package exports, for `require`; `src/index.mts` is the same for `import`.                                                                 |

## The layers

A config lists the caller's layers, fastest first, and may end with a `get` that reads the origin. ASC puts its
memory layer in front, unless the config turns it off. Each layer has `get`, and may have `set` and `clear`.

## A get

1. The key becomes its JSON text. A get of a key that is being looked up already waits for that lookup and gets
   its value, so the origin is read once per key at a time.
2. ASC asks each layer in order. A layer that throws, or whose value `validate` refuses, counts as a layer that
   does not have the key.
3. The first layer that has the key gives the value. ASC then calls `set` on each faster layer, in order, so the
   next get finds it sooner. A layer whose `set` throws is passed over.
4. When no layer has the key, the get resolves to `undefined`. When the config's `get` is reached and throws, or
   `validate` refuses its value, the get rejects with what was thrown.

## A set or a clear

`set()` and `clear()` run on each layer in order. A lookup of the same key that ran at any moment of a set or
clear does not fill the faster layers, because what it found may be older than what was set. The next get starts
a new lookup.

## How it is built and shipped

`npm run build` compiles `src` into `dist`, for both `import` and `require`, with the type declarations. Only
`dist`, `LICENSE` and `README.md` are published. The release workflow publishes from GitHub Actions with npm
provenance; `CONTRIBUTING.md` says how a change gets there.
