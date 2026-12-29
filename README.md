# asc

<img src="https://bluerival.com/oss/asc/_assets/_mascot/icon_center_300.png" alt="The asc elephant" width="180" align="right">

[![Release](https://github.com/BlueRival/asc/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/asc/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/asc/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/asc)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_asc&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_asc)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/asc/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/asc)
[![Socket Badge](https://badge.socket.dev/npm/package/asc)](https://badge.socket.dev/npm/package/asc)

**A multi-layer cache for slow data sources: concurrent requests share one lookup, and the faster layers are filled
from the slower ones.**

[Documentation and examples](https://bluerival.com/oss/asc) ·
[Change log](https://github.com/BlueRival/asc/blob/main/CHANGELOG.md)

asc (Asynchronous Self-updating Cache, pronounced "ask") puts cache layers in front of a slow data source, such as a
database or an API. It is for Node.js code, in TypeScript or JavaScript, that reads the same values many times.

- **One lookup per key:** concurrent gets of the same key share one lookup.
- **Multiple layers:** asc reads memory, then your layers from fastest to slowest, then the source, and copies the
  value into each faster layer that has `set`.
- **Validated:** with a `validate` function, every value is validated before asc caches or returns it.
- **Fault tolerant:** a layer that throws is treated as a cache miss. A get rejects only when the source throws, the
  value of the source is invalid, or the key cannot be written as JSON.
- **Typed:** the types of keys and values come from your config.
- **No dependencies.**

<br clear="right">

## Install

```sh
npm install asc
```

asc runs on Node.js 22.18.0 and newer. Its types need TypeScript 5.4 or newer.

## Quick start

```ts
import ASC from 'asc';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });

const users = new ASC({
  validate: value => user.parse(value),
  memory: { ttl: 60_000 },
  get: async (id: string) => await database.findUser(id),
});

const found = await users.get('42'); // { id: '42', name: 'User 42' }, from the database
const again = await users.get('42'); // the same, from memory for the next 60 seconds
```

The examples validate values with zod, which they import from your own application. asc does not need zod: any
function that returns the value or throws will do. See [Validation](#validation).

## Class and interface

| Name                            | What it does                                                        |
| ------------------------------- | ------------------------------------------------------------------- |
| [`new ASC()`](#new-ascconfig)   | Creates a cache from its layers, source and validation function.    |
| [`asc.get()`](#ascgetkey)       | Resolves to the value of a key, from the fastest layer that has it. |
| [`asc.set()`](#ascsetkey-value) | Sets the value of a key in every layer.                             |
| [`asc.clear()`](#ascclearkey)   | Clears a key in every layer.                                        |
| [`CacheLayer`](#cache-layers)   | The interface of a cache layer, for the layers you write.           |

## Usage

```ts
import ASC from 'asc';
```

```js
const { ASC } = require('asc');
```

`ASC` is the default export and a named export. The types are exported too: `CacheLayer`, `Config`, `ValidatedConfig`,
`TrustedConfig`, `MemoryConfig` and `Validate`. `CacheLayer` is the interface of a layer you write yourself: see
[Cache layers](#cache-layers). `Timers` and `Cancel` are the types of the timers a test may pass to the constructor as
its second argument.

Without `validate`, asc does not validate values:

```ts
const users = new ASC({
  get: async (id: string): Promise<User | undefined> =>
    await database.findUser(id),
});
```

TypeScript takes the type of a key from your `get` and your layers. It takes the type of a value from `validate`, and
from the `get` of the config when there is no `validate`. A layer never gives the type of a value: a layer that keeps
another type does not compile.

### new ASC(config)

```ts
import ASC, { type CacheLayer } from 'asc';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });
type User = z.infer<typeof user>;

const redisLayer: CacheLayer<string, User> = {
  get: async id => {
    const text = await redis.get(`user:${id}`);
    return text === null ? undefined : JSON.parse(text);
  },
  set: async (id, value) => {
    await redis.set(`user:${id}`, JSON.stringify(value), 'EX', 300);
  },
  clear: async id => {
    await redis.del(`user:${id}`);
  },
};

const users = new ASC({
  validate: value => user.parse(value),
  memory: { ttl: 30_000 },
  layers: [redisLayer],
  get: async id => await database.findUser(id),
});
```

Creates a cache. Throws when the config is not valid, with an error that lists every problem.

- `validate`, optional: a synchronous function that takes a value and returns the value to cache, or throws. Without
  it, asc does not validate values. See [Validation](#validation).
- `memory`, optional: an object with three optional keys.
  - `disabled`: set to true to turn off the memory layer. Default false.
  - `ttl`: how long a value stays in memory, in milliseconds, from 1 to 2147483647. Default 1000.
  - `maxBytes`: the approximate maximum size of the values in memory, in bytes. Default: no limit. See
    [Memory limit](#memory-limit).
- `layers`: the layers, from the fastest to the slowest. Required unless `get` is given.
- `get`: the source of the values, the same as a layer with only `get`, after the other layers. Required unless
  `layers` has at least one layer.

A layer is an object with `get`, and optionally `set` and `clear`. Each returns a promise. See
[Cache layers](#cache-layers) for how to write one. A get reads the memory layer first, then each layer in order, then
the `get` of the config. When a layer has the value, asc sets it in each layer before it that has `set`, the memory
layer included, and resolves to it. The Redis layer above returns the output of `JSON.parse()` without validating it:
`validate` does that before asc uses the value.

### asc.get(key)

```ts
try {
  const user = await users.get(id);
} catch (error) {
  // What database.findUser(id) threw.
}
```

Resolves to the value of the first layer that has the key, once that value is copied into each layer before it.
Resolves to undefined when neither the layers nor the source have the key.

A layer of `layers` that throws is treated as a cache miss, whatever it threw: asc tries the next one.

The `get` of the config is the source of the values. When asc reaches it and it throws, `get()` rejects with the same
error, unchanged.

While a get of a key is running, each other get of the same key waits for it and gets the same result. Once it ends,
the next get reads the layers again. So does a get that comes after a `set()` or `clear()` of the key started: it
never waits for a lookup that is older than that call.

### asc.set(key, value)

```ts
await users.set('42', { id: '42', name: 'Ada' });
```

Sets the value in each layer that has `set`, in order, the memory layer first.

With `validate`, the value is validated first, and asc sets the value that `validate` returned. When `validate`
throws, `set()` rejects with the same error, and no layer is written.

### asc.clear(key)

```ts
await users.clear('42');
```

Clears the key in each layer that has `clear`, in order, the memory layer first.

### Cache layers

A cache layer is any object that fits `CacheLayer<K, V>`, where `K` is the type of a key and `V` the type of a value.
asc exports the type, so you can write a layer for Redis, Memcached, a file or any other store, and TypeScript checks
it while you write it:

```ts
interface CacheLayer<K, V> {
  get: (key: K) => Promise<V | undefined>;
  set?: (key: K, value: V) => Promise<void>;
  clear?: (key: K) => Promise<void>;
}
```

- `get`: resolves to the value the layer has for the key, or to `undefined` when it has none. `null` is a value, so a
  store that answers `null` for a missing key has to turn it into `undefined`.
- `set`, optional: keeps the value for the key. asc calls it in `set()`, and after a get found the value in a slower
  layer. asc gives no time to live: how long a value is kept is up to the layer. asc only reads a layer without `set`.
- `clear`, optional: removes the key. asc calls it in `clear()`. A layer without `clear` keeps its value.

A layer as a class. `implements` makes TypeScript check each method against the interface:

```ts
import ASC, { type CacheLayer } from 'asc';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });
type User = z.infer<typeof user>;

class RedisUsers implements CacheLayer<string, User> {
  async get(id: string): Promise<User | undefined> {
    const text = await redis.get(`user:${id}`);
    return text === null ? undefined : JSON.parse(text);
  }

  async set(id: string, user: User): Promise<void> {
    await redis.set(`user:${id}`, JSON.stringify(user), 'EX', 300);
  }

  async clear(id: string): Promise<void> {
    await redis.del(`user:${id}`);
  }
}

const users = new ASC({
  validate: value => user.parse(value),
  layers: [new RedisUsers()],
  get: async (id: string) => await database.findUser(id),
});
```

A function that makes a layer for any type of value. Its return type gives `key` and `value` their types inside each
method:

```ts
import ASC, { type CacheLayer } from 'asc';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });
type User = z.infer<typeof user>;

function redisLayer<V>(prefix: string, seconds: number): CacheLayer<string, V> {
  return {
    get: async key => {
      const text = await redis.get(`${prefix}:${key}`);
      return text === null ? undefined : JSON.parse(text);
    },
    set: async (key, value) => {
      await redis.set(`${prefix}:${key}`, JSON.stringify(value), 'EX', seconds);
    },
    clear: async key => {
      await redis.del(`${prefix}:${key}`);
    },
  };
}

const users = new ASC({
  validate: value => user.parse(value),
  layers: [redisLayer<User>('user', 300)],
  get: async (id: string) => await database.findUser(id),
});
```

What is checked, and when:

- TypeScript refuses a layer whose methods use another type of key or value than the interface says, a `get` that
  does not return a promise, and a layer without `get`.
- TypeScript refuses a layer that takes only some of the keys or values. In a cache of `User`, a `set` that takes
  only an `Admin` does not fit, even though each `Admin` is a `User`: asc gives the layer every `User`.
- TypeScript refuses a config whose layer keeps another type of key or value than the rest of the config, or only
  some of its values: a `CacheLayer<string, Admin>` does not fit a cache of `User`.
- The layers give the type of a key. When a layer takes more keys than the `get` of the config, name the types of the
  cache: `new ASC<string, User>({ layers, get })`. Without the names, TypeScript refuses that `get`.
- In a cache whose values have the type `unknown`, TypeScript does not check that a layer takes every value.
- `new ASC()` throws for a layer that has no `get` function, or whose `set` or `clear` is not a function. This also
  holds in JavaScript, where nothing checks the types.
- Nothing checks at run time what a layer resolves to, unless the config has `validate`. With `validate`, asc
  validates each value a layer's `get` resolves to before it uses it. Both layers above return the output of
  `JSON.parse()` as it is, and the `validate` of their config checks it. See [Validation](#validation).

What a layer can rely on:

- asc calls each method on the layer itself, so a class can use `this`.
- The key is the one asc was given, not its JSON. See [Keys](#keys).
- asc waits for each call of a layer and sets no time limit. A layer that never answers holds the call that waits for
  it, so put the time limit in the layer.
- asc passes over a layer that throws, and reports nothing. Log and count errors in the layer. See
  [Errors](#errors).

### Concurrent get, set and clear

A get that finds a value in a slower layer sets it in the faster layers. That value can be older than a `set()` or
`clear()` of the same key that ran during the get. So a get sets no value in a faster layer when a `set()` or
`clear()` of its key ran at any moment of that get, in the same process.

- The get still resolves to the value it found. Only the write to the faster layers is skipped.
- After a `set()` of a key has resolved, a get of that key resolves to what the layers hold now, never to the result
  of a lookup that started before the set.
- After a `clear()` of a key has resolved, no running get puts the cleared value back.
- No call waits for another: `set()` and `clear()` never wait for a get, and a get never waits for them.

### Keys

```ts
await users.get({ tenant: 'a', id: '42' });
```

A key is any value that can be written as JSON: a string, a number, an array or a plain object. asc writes it as JSON
to tell keys apart in memory and in the lookups it shares, so two objects with the same keys in another order are two
keys. Your layers get the key itself, not its JSON. A key that cannot be written as JSON, such as one that refers to
itself, rejects the call before any layer is read.

### Validation

`validate` is a function you provide. It takes a value of any type and returns the validated value, or throws. asc
calls it for the value of each `set()`, and for each value that a layer or the `get` of the config returns. asc caches
and returns the value that `validate` returns, so `validate` can also transform a value, for example to fill in
defaults. The memory layer holds only validated values, so asc does not validate a value from memory again.

With a schema library, `validate` is one line around the function of the library that returns the value or throws.
With zod:

```ts
const user = z.object({ id: z.string(), name: z.string() });

const users = new ASC({ validate: value => user.parse(value), get: findUser });
```

Or write it yourself:

```ts
function user(value: unknown): User {
  if (!isUser(value)) {
    throw new TypeError('not a user');
  }
  return value;
}

const users = new ASC({ validate: user, get: findUser });
```

`isUser` is your own type guard: a function that returns whether a value is a `User`.

Rules for `validate`:

- It returns the value, or throws. asc does not wrap the error: with zod you get the `ZodError` itself. An invalid
  value makes `set()` reject with that error. An invalid value from a layer is treated as a cache miss: asc tries the
  next one, and when a later layer or the source has a valid value, it overwrites the invalid one. An invalid value
  from the `get` of the config makes `get()` reject with that error.
- It is synchronous. A `validate` that returns a promise does not compile. If one returns a promise at runtime, asc
  treats every value as invalid, with a `TypeError`. The same applies to a `validate` that returns `undefined`.
- It sets the type of a value: `get()` resolves to the return type of `validate`, or to undefined. The `get` of the
  config may then resolve to a value of any type, such as what `JSON.parse()` returned.

Without `validate`, asc caches and returns each value unchanged, and the type of a value is what the `get` of the
config resolves to. In a config with only layers and no `validate`, TypeScript cannot infer the types, so you specify
them:

```ts
const cache = new ASC<string, User>({ layers: [redisLayer] });
```

`undefined` means the layer does not have the key, and `validate` is not called for it. `null` is a value, and is
validated like any other.

To type a config before you pass it, use `ValidatedConfig` for a config with `validate` and `TrustedConfig` for a
config without. `Config` is either of the two.

### Memory limit

```ts
const pages = new ASC({
  memory: { ttl: 60_000, maxBytes: 50_000_000 },
  get: async (path: string) => await database.findPage(path),
});
```

Without `maxBytes`, a value leaves memory only when its `ttl` ends or it is cleared. With it, a set that exceeds the
limit removes the least recently used values until the rest fit. A get counts as a use. Values are removed for size
only during a set, never on a timer.

- The size of a value is the length of its `serialize()` output from `node:v8`, plus its key and 400 bytes for the
  entry. Actual memory use is higher for values made of many small objects. With a limit of 20 MB, measured on Node.js
  26, texts of 1 kB took 21 MB, small objects 28 MB, and lists of 20 objects 51 MB.
- A value larger than the limit is not kept in memory, and neither is one that `serialize()` cannot handle, such as an
  object with a function in it. The other layers still get it.
- The limit is for one `ASC`. Two of them have a limit each.

### Errors

asc does not report layer errors. To log, count, retry or report them, do so in the layer's own `get`, `set` and
`clear`.

- A layer of `layers` that throws is ignored: in `get()` it is treated as a cache miss, and in `set()`, in `clear()`
  and during a backfill, the call continues with the next layer and resolves. This applies to anything a layer throws.
- `get()` rejects when the `get` of the config throws, or when `validate` rejects its value, with the original thrown
  value, unchanged. Without a `get` in the config, a layer never makes `get()` reject.
- `set()` rejects when `validate` rejects the value.
- Each call rejects when the key cannot be written as JSON.

### Limitations

- asc does not put two writes to one layer in order. Two `set()` calls of one key that run at the same time both reach
  each layer, and each layer keeps the one it handled last.
- asc does not tell other processes about a `set()` or `clear()`. The memory layer of another process keeps its value
  until its `ttl` ends, and a get that is running in another process can still set an older value in a layer that both
  processes share.

## Version 3

Version 3 is written in TypeScript and adds optional validation with `validate`. What changes when you move from
version 2:

### Import

```js
// Version 2
const ASC = require('asc');

// Version 3
const { ASC } = require('asc');
```

With `import`, the default export is the class.

### memory.ttl

```ts
// Version 2
new ASC({ memory: { ttl: 0 }, get: findUser }); // 0 means 1000 ms

// Version 3
new ASC({ memory: { ttl: 1000 }, get: findUser }); // 0 throws
```

`ttl` is from 1 to 2147483647 ms. The default is still 1000 ms.

### The config

```ts
// Version 2
new ASC({ ttl: 5000, get: findUser }); // the unknown key ttl is ignored

// Version 3
new ASC({ memory: { ttl: 5000 }, get: findUser }); // an unknown key throws
```

A config that is not valid, or that has a key asc does not know, throws when the constructor runs. Version 2 accepted
it in part.

### Return type of get()

```ts
// Version 2
const found: User = await users.get(id);

// Version 3
const found: User | undefined = await users.get(id);
```

`get()` resolves to undefined when no layer has the key.

### Missing keys and failed gets

```ts
// Version 2
await users.get(id); // the source failed
await users.get(id); // the same failure, without reading the layers

// Version 3
await users.get(id); // the source failed
await users.get(id); // reads the layers again
```

Each get of a key that is not in memory reads the layers again.

### Invalid values

```ts
// Version 2
await users.set(id, anything); // every layer gets it

// Version 3
await users.set(id, anything); // rejects when validate rejects it
```

With `validate`, an invalid value from a layer is treated as a cache miss, and asc tries the next layer.

### Keys

```ts
// Version 2
await users.get(selfReferringKey); // throws at some point inside asc

// Version 3
await users.get(selfReferringKey); // rejects before any layer is read
```

A key that cannot be written as JSON rejects the call.

### Timers

The timers of the memory layer no longer keep the process running until they end.

### Node.js

Version 2 runs on Node.js 16.10.0 and newer, version 3 on Node.js 22.18.0 and newer.

## Versions and Support

| Version     | Branch | npm tag  | What it gets                |
| ----------- | ------ | -------- | --------------------------- |
| 3           | `main` | `latest` | New features and all fixes. |
| 2 and older | none   | none     | Nothing.                    |

The command under [Install](#install) installs version 3. This installs the last version 2:

```sh
npm install asc@2
```

## Contribute

[CONTRIBUTING.md](https://github.com/BlueRival/asc/blob/main/CONTRIBUTING.md) says how to build and test asc, how to
open a pull request, who may merge it, and how a change is released.

## Security

See [SECURITY.md](https://github.com/BlueRival/asc/blob/main/SECURITY.md) to report a vulnerability.

## License

Apache License 2.0. If you need a different license, write to oss@bluerival.com and we will discuss the details.

See [LICENSE](https://github.com/BlueRival/asc/blob/main/LICENSE) and
[NOTICE](https://github.com/BlueRival/asc/blob/main/NOTICE). Versions up to 3.1.15 keep the MIT license they were
released under.
