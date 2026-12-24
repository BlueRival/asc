# asc

<img src="https://bluerival.com/oss/asc/_assets/_mascot/icon_center_300.png" alt="The asc elephant" width="180" align="right">

[![Release](https://github.com/BlueRival/asc/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/asc/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/asc/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/asc)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_asc&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_asc)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/asc/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/asc)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18491/badge)](https://www.bestpractices.dev/projects/18491)
[![npm](https://img.shields.io/npm/v/asc)](https://www.npmjs.com/package/asc)
[![Socket Badge](https://badge.socket.dev/npm/package/asc)](https://badge.socket.dev/npm/package/asc)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/BlueRival/asc/blob/main/LICENSE)

**A layered cache in front of any slow source: one lookup for many callers, and every layer kept in step with the
source.**

[Documentation and examples](https://bluerival.com/oss/asc) · [Change log](https://github.com/BlueRival/asc/blob/main/CHANGELOG.md)

asc (Asynchronous Self-updating Cache, said "ask") puts layers of cache in front of a slow source of values, such as a
database or an API. It is for Node.js code, in TypeScript or JavaScript, that reads the same values many times.

- **Asks once:** parallel gets of the same key share one lookup.
- **Layered:** asc asks memory, then your layers from the fastest to the slowest, then the source, and fills each
  faster layer with what a slower one had.
- **Checked:** with a `validate` function, every value is checked before asc keeps it or returns it.
- **Fault tolerant:** a layer that throws is skipped. A get fails only when the source fails.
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

The examples check values with zod, which they import from your own application. asc does not need zod: any function
that returns the value or throws will do. See [Values and validate](#values-and-validate).

## Class

| Name                            | What it does                                                         |
| ------------------------------- | -------------------------------------------------------------------- |
| [`new ASC()`](#new-ascconfig)   | Creates a cache from its layers, its source and its check of values. |
| [`asc.get()`](#ascgetkey)       | Resolves to the value of a key, from the fastest layer that has it.  |
| [`asc.set()`](#ascsetkey-value) | Sets the value of a key in every layer.                              |
| [`asc.clear()`](#ascclearkey)   | Clears a key in every layer.                                         |

## Usage

```ts
import ASC from 'asc';
```

```js
const { ASC } = require('asc');
```

`ASC` is the default export and a named export. The types are exported too: `CacheLayer`, `Config`,
`ValidatedConfig`, `TrustedConfig`, `MemoryConfig` and `Validate`. `Timers` and `Cancel` are the types of the timers a
test may pass to the constructor as its second argument.

Without `validate`, asc checks no value:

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

- `validate`, optional: a function that takes a value and returns it as asc is to keep it, or throws. It returns at
  once, never a promise. Without it, asc checks no value. See [Values and validate](#values-and-validate).
- `memory`, optional: an object with three optional keys.
  - `disabled`: true for no memory layer. Default false.
  - `ttl`: how long a value stays in memory, in milliseconds, from 1 to 2147483647. Default 1000.
  - `maxBytes`: about how many bytes the values in memory may take. Default: no limit. See
    [A limit on memory](#a-limit-on-memory).
- `layers`: the layers, from the fastest to the slowest. Required unless `get` is given.
- `get`: the source of the values, the same as a layer with only `get`, after the other layers. Required unless
  `layers` has at least one layer.

A layer is an object with `get`, and optionally `set` and `clear`. Each returns a promise. A get asks the memory layer
first, then each layer in order, then the `get` of the config. When a layer has the value, asc sets it in each layer
before it that has `set`, the memory layer included, and resolves to it. The Redis layer above returns what
`JSON.parse()` made of the text, unchecked: `validate` checks it before asc uses it.

### asc.get(key)

```ts
try {
  const user = await users.get(id);
} catch (error) {
  // What database.findUser(id) threw.
}
```

Resolves to the value of the first layer that has the key, after each layer before it got the value. Resolves to
undefined when nothing has the key.

A layer of `layers` either returns a value, or does not have the key. One that throws does not have the key, whatever
it threw and why: asc asks the next one.

The `get` of the config is the source of the values. When asc reaches it and it throws, `get()` rejects with what it
threw, as it was thrown.

While a get of a key is running, each other get of the same key waits for it and gets the same result. Once it ends,
the next get asks the layers again. So does a get that comes after a `set()` or `clear()` of the key started: it
never waits for a lookup that is older than that call.

### asc.set(key, value)

```ts
await users.set('42', { id: '42', name: 'Ada' });
```

Sets the value in each layer that has `set`, in order, the memory layer first.

With `validate`, the value is checked first, and asc sets what `validate` returned. When `validate` throws, `set()`
rejects with what it threw, and no layer gets the value.

### asc.clear(key)

```ts
await users.clear('42');
```

Clears the key in each layer that has `clear`, in order, the memory layer first.

### A set or clear while a get is running

A get that finds a value in a slower layer sets it in the faster layers. That value can be older than a `set()` or
`clear()` of the same key that ran during the get. So a get sets no value in a faster layer when a `set()` or
`clear()` of its key ran at any moment of that get, in the same process.

- The get still resolves to the value it found. Only the write to the faster layers is left out.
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
itself, rejects the call before any layer is asked.

### Values and validate

`validate` is a function of yours. It takes a value of any type and returns it, checked, or throws. asc calls it for
the value of each `set()`, and for each value that a layer or the `get` of the config returns. What it returns is
what asc keeps and hands to you, so a `validate` that changes a value, such as one that fills in defaults, changes it
once, as it comes in. The memory layer holds only values that were checked, so a value from memory is not checked
again.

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

`isUser` is your own check: a function that says whether a value is a `User`.

What holds for `validate`:

- It returns the value, or throws. What it throws is what you get, as it is: asc puts no error of its own around
  it. With zod that is a `ZodError`. `set()` rejects with it. A layer whose value it refuses does not have the key:
  asc asks the next one, and when a later layer or the source has a valid value, that value replaces the bad one.
  When it refuses the value of the `get` of the config, `get()` rejects with what it threw.
- It returns at once. A `validate` that returns a promise does not compile. One that returns a promise all the same
  makes each `set()` reject with a `TypeError`, and refuses each value of a layer and of the source the same way.
  The same holds for a `validate` that returns `undefined`.
- It gives the type of a value: `get()` resolves to what `validate` returns, or to undefined. The `get` of the config
  may then resolve to a value of any type, such as what `JSON.parse()` returned.

Without `validate`, asc checks nothing. It keeps and returns each value as it got it, and the type of a value is what
the `get` of the config resolves to. A config with only layers and no `validate` has nothing that gives the types,
so you name them:

```ts
const cache = new ASC<string, User>({ layers: [redisLayer] });
```

`undefined` means the layer does not have the key, and `validate` is not called for it. `null` is a value, and is
checked like any other.

To type a config before you pass it, use `ValidatedConfig` for a config with `validate` and `TrustedConfig` for a
config without. `Config` is either of the two.

### A limit on memory

```ts
const pages = new ASC({
  memory: { ttl: 60_000, maxBytes: 50_000_000 },
  get: async (path: string) => await database.findPage(path),
});
```

Without `maxBytes`, a value leaves memory only when its `ttl` ends or it is cleared. With it, a set that takes the
values over the limit removes the ones used the longest time ago, until the rest fit. A get counts as a use. Nothing
else removes a value early: no timer checks the memory.

- The size of a value is the length of what `serialize()` of `node:v8` makes of it, plus its key and 400 bytes for the
  entry. The real memory is more for values made of many small parts. With a limit of 20 MB, measured on Node.js 26,
  texts of 1 kB took 21 MB, small objects 28 MB, and lists of 20 objects 51 MB.
- A value larger than the limit is not kept in memory, and neither is one that `serialize()` refuses, such as an
  object with a function in it. The other layers still get it.
- The limit is for one `ASC`. Two of them have a limit each.

### Errors

asc has one job: to answer for a source from the fastest layer that has the value, and to keep the layers in step
with that source. The errors of a layer are not part of that job. A layer that should log, count, retry or report an
error does so in its own `get`, `set` and `clear`.

- A layer of `layers` that throws is ignored: in `get()` it does not have the key, and in `set()`, in `clear()` and
  when a get fills it, the call goes on to the next layer and resolves. That holds for anything thrown, for any
  reason.
- `get()` rejects when the `get` of the config throws, or when `validate` refuses its value: with what was thrown,
  as it was thrown, an `Error` or not. Without a `get` in the config, `get()` never rejects for what a layer did.
- `set()` rejects when `validate` refuses the value.
- Each call rejects when the key cannot be written as JSON.

### What asc does not do

- asc does not put two writes to one layer in order. Two `set()` calls of one key that run at the same time both
  reach each layer, and each layer keeps the one it handled last.
- asc does not tell other processes about a `set()` or `clear()`. The memory layer of another process keeps its
  value until its `ttl` ends, and a get that is running in another process can still set an older value in a layer
  that both processes share.

## Version 3

Version 3 is asc written in TypeScript, with an optional check of values, `validate`. What changes when you move from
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

### The type of get()

```ts
// Version 2
const found: User = await users.get(id);

// Version 3
const found: User | undefined = await users.get(id);
```

`get()` resolves to undefined when no layer has the key.

### A get that found nothing or failed

```ts
// Version 2
await users.get(id); // the source failed
await users.get(id); // the same failure, without asking the layers

// Version 3
await users.get(id); // the source failed
await users.get(id); // asks the layers again
```

Each get of a key that is not in memory asks the layers again.

### A layer's value and set()

```ts
// Version 2
await users.set(id, anything); // every layer gets it

// Version 3
await users.set(id, anything); // rejects when validate refuses it
```

With `validate`, a layer whose value it refuses does not have the key, and asc goes on to the next layer.

### Keys

```ts
// Version 2
await users.get(selfReferringKey); // throws at some point inside asc

// Version 3
await users.get(selfReferringKey); // rejects before any layer is asked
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

MIT. See [LICENSE](https://github.com/BlueRival/asc/blob/main/LICENSE).
