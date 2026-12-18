# ASC

[![Release](https://github.com/BlueRival/asc/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/asc/actions/workflows/release.yml)
[![Security](https://github.com/BlueRival/asc/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/BlueRival/asc/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/asc/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/asc)
[![npm](https://img.shields.io/npm/v/asc)](https://www.npmjs.com/package/asc)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

ASC (Asynchronous Self-updating Cache) puts layers of cache in front of a slow source of values, such as a database
or an API. You give it the layers in order, from the fastest to the slowest, and the source last. ASC asks each layer
in turn, and when a slower layer has the value, it puts the value into every faster layer before it.

ASC:

- Keeps values in memory for a time you set, before any layer of yours.
- Asks your layers in order, and fills the faster layers from the slower ones.
- Looks a key up once at a time: parallel gets of the same key share one lookup.
- Checks every value it is given against a schema of yours, at run time: the values of `set()` and the values your
  layers return.
- Reports each error of a layer to a function of yours, and goes on to the next layer.
- Checks its config when you create it, and throws an error that lists every problem.

Home page: https://bluerival.com/oss/asc

## Version 3.x

Version 3 is ASC written in TypeScript, with a schema for the values. It needs Node.js 22.18.0 or newer.

What changes for your code when you move from version 2:

| Version 2                                                                                      | Version 3                                                                                                                   |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `const ASC = require('asc')`                                                                   | `const { ASC } = require('asc')`, or `import ASC from 'asc'`                                                                |
| No schema.                                                                                     | `schema` is required: a schema of the values, such as a schema of zod. See [Values and the schema](#values-and-the-schema). |
| A value of a layer is used as it is.                                                           | A value of a layer that does not match the schema is an error of that layer, and ASC goes on to the next layer.             |
| `set()` passes any value to the layers.                                                        | `set()` rejects a value that does not match the schema, before any layer gets it.                                           |
| Errors of layers are dropped.                                                                  | Errors of layers go to `onError`, which you may pass in the config.                                                         |
| After a get that found nothing or failed, each later get of that key returned the same result. | Each get of a key that is not in memory asks the layers again.                                                              |
| `memory.ttl: 0` means 1000 ms.                                                                 | `memory.ttl` is from 1 to 2147483647 ms, and 0 throws. The default is still 1000 ms.                                        |
| A config that is not valid is accepted in part, and keys ASC does not know are ignored.        | A config that is not valid, or that has a key ASC does not know, throws when `new ASC()` runs.                              |
| The types say `get()` resolves to a value.                                                     | `get()` resolves to `V \| undefined`: undefined when no layer has the key.                                                  |
| A key that cannot be written as JSON throws at some point inside ASC.                          | A key that cannot be written as JSON rejects the call before any layer is asked.                                            |
| The timers of the memory layer keep the process running until they end.                        | The timers of the memory layer do not keep the process running.                                                             |
| Runs on Node.js 16.10.0 and newer.                                                             | Runs on Node.js 22.18.0 and newer.                                                                                          |

## Versions and Support

| Version     | Branch | npm tag  | What it gets                |
| ----------- | ------ | -------- | --------------------------- |
| 3           | `main` | `latest` | New features and all fixes. |
| 2 and older | none   | none     | Nothing.                    |

## Install

```sh
npm install asc
```

ASC needs one package, zod, with which it checks its config. zod is a peer dependency: ASC uses the zod of your
application and brings no second copy of it.

- Your application has zod 3.25.1 or newer, or any zod 4: ASC uses that zod. There is nothing to do.
- Your application has no zod: npm installs the newest zod 4 together with ASC. A package manager that does not
  install peer dependencies by itself reports that zod is missing. Then install it: `npm install zod`.
- Your application has a zod older than 3.25.1: npm does not install ASC, and its error names the two versions.
  Update zod first.

Every pull request tests ASC with zod 3.25.1, 3.25.76, 4.0.0 and the newest zod 4.

Your schema of the values may come from zod or from any other library that implements
[Standard Schema](https://standardschema.dev), such as Valibot or ArkType. The types of ASC use no type of zod.

## Basic Usage

```ts
import ASC from 'asc';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });

const users = new ASC({
  schema: user,
  memory: { ttl: 60_000 },
  get: async (id: string) => await database.findUser(id),
});

const found = await users.get('42'); // { id: '42', name: ... } or undefined
```

With `require`:

```js
const { ASC } = require('asc');
const { z } = require('zod');

const users = new ASC({
  schema: z.object({ id: z.string(), name: z.string() }),
  get: async id => await database.findUser(id),
});
```

TypeScript takes the type of a key from your layers and the type of a value from the schema and the layers. When the
two do not agree on the value, the code does not compile.

## Layers

A layer is an object with `get`, and optionally `set` and `clear`. Each returns a Promise.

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
  schema: user,
  memory: { ttl: 30_000 },
  layers: [redisLayer],
  get: async id => await database.findUser(id),
  onError: (error, { operation, layer }) => {
    logger.warn({ operation, layer, message: error.message });
  },
});
```

A get asks the memory layer first, then each layer in order, then the `get` of the config. When a layer has the value,
ASC sets it in each layer before it that has `set`, the memory layer included, and resolves to it. The Redis layer
above returns what `JSON.parse` made of the text, unchecked: ASC checks it against the schema before it uses it.

## API

### new ASC(config)

Throws when the config is not valid. The error lists every problem.

- `schema`, required: a schema of a value, of Standard Schema version 1.
- `memory`, optional: `{ disabled, ttl }`.
  - `disabled`: true for no memory layer. Default false.
  - `ttl`: how long a value stays in memory, in milliseconds, from 1 to 2147483647. Default 1000.
- `layers`: the layers, from the fastest to the slowest. Required unless `get` is given.
- `get`: the source of the values, the same as a layer with only `get`, after the other layers. Required unless
  `layers` has at least one layer.
- `onError`, optional: `(error, { operation, layer }) => void`. Gets each error of a layer.
  - `operation` is `'get'`, `'set'` or `'clear'`.
  - `layer` is the position of the layer in `layers`, from 0. The `get` of the config has the position after the last
    layer, and the memory layer has -1.
  - Without `onError`, errors are not reported.

### asc.get(key)

Resolves to the value of the first layer that has the key, after each layer before it got the value. Resolves to
undefined when no layer has the key and none failed.

Rejects when no layer has the key and at least one failed:

- One layer failed: with the error of that layer.
- More than one failed: with an `AggregateError`. Its `errors` holds the error of each layer that failed, in the
  order of the layers.

While a get of a key is running, each other get of the same key waits for it and gets the same result. Once it ends,
the next get asks the layers again. So does a get that comes after a `set()` or `clear()` of the key started: it
never waits for a lookup that is older than that call.

### asc.set(key, value)

Checks the value against the schema, then sets it in each layer that has `set`, in order, the memory layer first.
Rejects when the value does not match the schema; no layer gets it then.

### asc.clear(key)

Clears the key in each layer that has `clear`, in order, the memory layer first.

### A set or clear while a get is running

A get that finds a value in a slower layer sets it in the faster layers. That value can be older than a `set()` or
`clear()` of the same key that ran during the get. So a get sets no value in a faster layer when a `set()` or
`clear()` of its key ran at any moment of that get, in the same process.

- The get still resolves to the value it found. Only the write to the faster layers is left out.
- After `await asc.set(key, value)`, a get of that key resolves to what the layers hold now, never to the result
  of a lookup that started before the set.
- After `await asc.clear(key)`, no running get puts the cleared value back.
- No call waits for another: `set()` and `clear()` never wait for a get, and a get never waits for them.

### Keys

A key is any value that can be written as JSON: a string, a number, an array or a plain object. ASC writes it as JSON
to tell keys apart in memory and in the lookups it shares, so `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` are two keys. Your
layers get the key itself, not its JSON. A key that cannot be written as JSON, such as one that refers to itself,
rejects the call before any layer is asked.

### Values and the schema

Every value that comes into ASC is checked against the schema: the value of `set()`, and each value a layer of yours
returns. What the schema returns is what ASC keeps, so a schema that changes a value, such as one that fills in
defaults, changes it once, as it comes in. The memory layer holds only checked values, so a value from memory is not
checked again.

A value of a layer that does not match the schema is an error of that layer: it goes to `onError`, and ASC asks the
next layer. When a later layer has a valid value, that value replaces the bad one in the layer that had it.

`undefined` means the layer does not have the key. `null` is a value, and is checked like any other.

### Errors

An error of a layer never stops ASC. It goes to `onError`, and ASC goes on to the next layer: in `get`, in `set`, in
`clear`, and when it fills a faster layer.

A thrown value that is not an `Error` reaches `onError` as an `Error` that describes it. An `onError` that throws
rejects the call, and every get waiting for the same key.

### What ASC does not do

- ASC does not put two writes to one layer in order. Two `set()` calls of one key that run at the same time both
  reach each layer, and each layer keeps the one it handled last.
- ASC does not tell other processes about a `set()` or `clear()`. The memory layer of another process keeps its
  value until its `ttl` ends, and a get that is running in another process can still set an older value in a layer
  that both processes share.

## Contribute

If you want to contribute, feel free to. Fork the repo on GitHub, make a branch from `main`, and open a pull request
against `main`.

Things to do:

- Work on ASC with the latest LTS version of Node.js, which is Node.js 26 today. `.nvmrc` names it, so `nvm use`
  selects it. Lint, the type check, the build and the release run on that version only. Older versions of Node.js are
  used for one thing: testing that ASC still runs on them. `engines` in `package.json` says which versions those are.
  From the day a newer LTS version exists than the one `.nvmrc` names, every pull request fails until ASC is moved to
  it. `.github/workflows/ci.yml` says how.
- The source is TypeScript, in `src`. `npm run build` compiles it into `dist`, which is what the package publishes.
  `dist` is not in git.
- The scripts in `bin`, `lint` and `.github/scripts` are TypeScript too, and so is the script in `test/real` that does
  the real runs. Node.js runs them as they are, with no build before them. That takes Node.js 22.18.0 or newer in the
  22 line, and 24.3.0 or newer in the 24 line: before 24.3.0, Node.js prints a warning each time it runs one. The
  scripts in `.github/scripts` do what "Releases" below describes. Their tests are in `test/release`.
- The only JavaScript files are the apps in `test/real` that the real runs start. Each stands for an app of a user of
  ASC that is written in JavaScript.
- Run `npm run lint`, `npm run typecheck` and `npm test` before you open the pull request. The pull request runs them
  again on Node.js 26. It runs the tests on Node.js 22 and 24 too, which are the older versions Node.js still supports,
  and on the oldest version of each that the development scripts run on: 22.18.0 and 24.3.0. The real runs test the
  package on 22.18.0 and 24.0.0, the oldest versions it supports.
- Add tests with your change. `npm test` fails when coverage drops below its limits, which are set in
  `vitest.config.mts`. The tests in `test/unit` run ASC on mocks of its layers and timers, so no test waits for time
  to pass.
- `npm run test:real` builds the package and runs it for real on your machine, with `require` and with `import`: get,
  set and clear through a layer and a source, the schema, the expiry of memory, and a process that exits by itself
  while a value is still in memory.
- `npm run test:zod` tests ASC with each zod version that has a folder in `test/zod`: the oldest zod 3 and the oldest
  zod 4 that `peerDependencies` in `package.json` allows, and the newest zod 3. Every other test uses the newest
  zod 4, which `package-lock.json` pins. Each folder is an application with one zod version, pinned by its own lock
  file. For each one the script installs that zod, puts the packed ASC next to it, runs the package for real, and
  then runs the unit tests with that zod. To test one more version, add a folder for it. When you change the range
  in `peerDependencies`, move the folders of the oldest versions with it.
- `npm run typecheck:package` builds the package and checks its types as a user of the package sees them, with the
  files in `test/consumer`: one loads ASC with `require`, one with `import`. `test/consumer/misuse` holds wrong uses,
  each marked `// does not compile:`, and `lint/must-not-compile.mts` fails unless the compiler reports an error on
  exactly those lines.
- Code style and patterns must conform to `.oxlintrc.json` and to Prettier. A commit formats, lints and type checks.
  The lint covers every JavaScript and TypeScript file, and limits how long, how branched and how hard to follow a
  function in `src`, `lint`, `bin`, `.github/scripts` and the script of the real runs may be. The lint rules of ASC's
  own are in `lint/rules.mts`, and their tests in `test/lint`.
- `npm run lint` builds the package first. The lint reads the types of the code, and the two user files in
  `test/consumer` get the types of ASC from the built package.
- No `any`, no `unknown`, no type assertion, no `!` after a value, and no function that calls itself. `npm run lint`
  fails on each of them.
- Async code uses `async` and `await`: a promise is awaited, and a returned promise is returned with `return await`.
- No comment that switches a lint rule or the type check off for the code next to it, such as
  `// oxlint-disable-next-line` or `// @ts-ignore`. `npm run lint` fails on each of them. A rule changes only in
  `.oxlintrc.json` or `tsconfig.json`.

### Releases

Every change reaches `main` through a pull request, and every merged pull request is a release on npm, under the tag
`latest`.

Each GitHub release has the package exactly as npm has it, with its build provenance signed through Sigstore: which
workflow built it, from which commit. To check that a package was built by the release workflow of this repository:
`gh attestation verify asc-<version>.tgz --repo BlueRival/asc`.

1. The pull request description has one line that states the scope of the change:
   - `change_scope: revision` for a fix, or a change users do not notice. 3.1.4 becomes 3.1.5.
   - `change_scope: minor` for a new feature that keeps existing code working. 3.1.4 becomes 3.2.0.
   - `change_scope: major` for a change that can break existing code. 3.1.4 becomes 4.0.0.
2. The release bot adds a commit to the branch that sets that version in `package.json` and `package-lock.json`. Do
   not set the version by hand. In a pull request from a fork the bot cannot push, so there the author sets it, and a
   check says which version it must be.
3. Lint and the type check run on the latest LTS version of Node.js. The tests run on each supported version, on Linux
   and macOS. So does a real run: the package is built and packed once, on the latest LTS version, as it is
   published. That one package is then installed and run on each supported version, on Linux (x86 and arm64) and
   macOS (Apple silicon and Intel). Every check that a pull request runs has to pass before the merge: lint, the type
   check, the tests, the real runs, the zod versions, CodeQL, the dependency review and npm audit. Before the package is published, the
   release packs it from the tag. When the tag has the same code as the commit whose checks passed, and the package
   is the same, byte for byte, as the one those real runs installed, that package is published. Otherwise the real
   runs on Linux are repeated with the package built from the tag. The last job of CI writes into the summary of the
   run how long the run took, against the limit in `.github/test-time.json`. Over the limit is a warning, not a
   failure.
4. The release bot approves the pull request and merges it as soon as the required checks pass. The rule set of `main`
   requires that approval. A draft waits until it is marked ready. A pull request from a fork is merged by a
   maintainer through the Merge workflow: Actions, Merge, Run workflow, or
   `gh workflow run merge.yml -f pull_request=<number>`.
5. Merging tags the commit `v<version>`, and the tag publishes the package to npm and creates the GitHub release.
   Releases run one at a time, in the order of their tags. When GitHub cancels a job of a release or of CI because no
   runner took it, the Re-run workflow runs the failed jobs again, up to 3 attempts of the run in all. A release that
   fails for any other reason is run again by hand: Actions, Release, Run workflow, or
   `gh workflow run release.yml -f tag=v<version>`.
6. Every other open pull request is rebuilt on the new `main` and gets its next version.

A pull request from Dependabot needs no scope line. It counts as a revision, and it is merged and released by itself
once every check passes. The one exception is an update of what users of the package install with it: a major update
of an entry under `dependencies` in `package.json`, or any change of a range under `peerDependencies`. It waits for a
maintainer to merge it through the Merge workflow.
