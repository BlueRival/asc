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
- Checks every value with a function of yours, when you give it one: the values of `set()` and the values your layers
  return. With a schema library that function is one line.
- Ignores a layer that fails, and asks the next one. A get fails only when your source fails.
- Checks its config when you create it, and throws an error that lists every problem.
- Has no dependencies. `npm install asc` installs ASC and nothing else.

Home page: https://bluerival.com/oss/asc

## Version 3.x

Version 3 is ASC written in TypeScript, with a check of the values that you may add. It needs Node.js 22.18.0 or
newer. Its types need TypeScript 5.4 or newer.

What changes for your code when you move from version 2:

| Version 2                                                                                      | Version 3                                                                                                                     |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `const ASC = require('asc')`                                                                   | `const { ASC } = require('asc')`, or `import ASC from 'asc'`                                                                  |
| No check of the values.                                                                        | `validate`, which you may pass: a function that returns the value or throws. See [Values and validate](#values-and-validate). |
| A value of a layer is used as it is.                                                           | With `validate`, a layer whose value it refuses does not have the key, and ASC goes on to the next layer.                     |
| `set()` passes any value to the layers.                                                        | With `validate`, `set()` rejects a value that it refuses, before any layer gets it.                                           |
| After a get that found nothing or failed, each later get of that key returned the same result. | Each get of a key that is not in memory asks the layers again.                                                                |
| `memory.ttl: 0` means 1000 ms.                                                                 | `memory.ttl` is from 1 to 2147483647 ms, and 0 throws. The default is still 1000 ms.                                          |
| A config that is not valid is accepted in part, and keys ASC does not know are ignored.        | A config that is not valid, or that has a key ASC does not know, throws when `new ASC()` runs.                                |
| The types say `get()` resolves to a value.                                                     | `get()` resolves to `V \| undefined`: undefined when no layer has the key.                                                    |
| A key that cannot be written as JSON throws at some point inside ASC.                          | A key that cannot be written as JSON rejects the call before any layer is asked.                                              |
| The timers of the memory layer keep the process running until they end.                        | The timers of the memory layer do not keep the process running.                                                               |
| Runs on Node.js 16.10.0 and newer.                                                             | Runs on Node.js 22.18.0 and newer.                                                                                            |

### From 3.0.0, 3.0.1, 3.0.2 or 3.0.3

Versions 3.0.0 to 3.0.2 required a `schema` and installed zod. Versions 3.0.0 to 3.0.3 had the setting `onError`.
Do not use them: use 3.0.4 or newer.

| 3.0.0 to 3.0.3                                                           | 3.0.4 and newer                                                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `schema` is required.                                                    | `schema` is gone, and a config that has it throws. Pass `validate`, or nothing.                |
| `schema: user`, with a schema of zod.                                    | `validate: value => user.parse(value)`                                                         |
| A schema may check a value asynchronously.                               | `validate` returns the value at once. One that returns a promise is refused.                   |
| A value that does not match gives an error of ASC that lists the issues. | A value that `validate` refuses gives the error that `validate` threw: with zod, a `ZodError`. |
| The types `Schema`, `SchemaIssue` and `SchemaResult`.                    | The type `Validate`.                                                                           |
| `npm install asc` installs zod too.                                      | `npm install asc` installs ASC and nothing else.                                               |
| `onError` gets each error of a layer.                                    | `onError` is gone, and a config that has it throws. A layer handles its own errors.            |
| `get()` rejects when a layer failed and no layer has the key.            | `get()` rejects only when the `get` of the config fails: with what it threw, as it was thrown. |
| The types `OnError`, `Failure` and `Operation`.                          | None of them.                                                                                  |

## Versions and Support

| Version         | Branch | npm tag  | What it gets                |
| --------------- | ------ | -------- | --------------------------- |
| 3.0.4 and newer | `main` | `latest` | New features and all fixes. |
| 3.0.0 to 3.0.3  | none   | none     | Nothing. Move to 3.0.4.     |
| 2 and older     | none   | none     | Nothing.                    |

## Install

```sh
npm install asc
```

ASC has no dependencies: npm installs ASC and nothing else. In a TypeScript project, ASC needs TypeScript 5.4 or
newer.

The examples below check values with zod, which they import from your own application. ASC does not need zod: any
function that returns the value or throws will do. See [Values and validate](#values-and-validate).

## Basic Usage

```ts
import ASC from 'asc';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });

const users = new ASC({
  validate: value => user.parse(value),
  memory: { ttl: 60_000 },
  get: async (id: string) => await database.findUser(id),
});

const found = await users.get('42'); // { id: string; name: string } or undefined
```

With `require`:

```js
const { ASC } = require('asc');
const { z } = require('zod');

const user = z.object({ id: z.string(), name: z.string() });

const users = new ASC({
  validate: value => user.parse(value),
  get: async id => await database.findUser(id),
});
```

Without `validate`, ASC checks no value:

```ts
const users = new ASC({
  get: async (id: string): Promise<User | undefined> =>
    await database.findUser(id),
});
```

TypeScript takes the type of a key from your `get` and your layers. It takes the type of a value from `validate`, and
from the `get` of the config when there is no `validate`. A layer never gives the type of a value: a layer that keeps
another type does not compile.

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
  validate: value => user.parse(value),
  memory: { ttl: 30_000 },
  layers: [redisLayer],
  get: async id => await database.findUser(id),
});
```

A get asks the memory layer first, then each layer in order, then the `get` of the config. When a layer has the value,
ASC sets it in each layer before it that has `set`, the memory layer included, and resolves to it. The Redis layer
above returns what `JSON.parse` made of the text, unchecked: `validate` checks it before ASC uses it.

## API

### new ASC(config)

Throws when the config is not valid. The error lists every problem.

- `validate`, optional: `(value) => value`. Returns the value as ASC is to keep it, or throws. It returns at once,
  never a promise. Without it, ASC checks no value. See [Values and validate](#values-and-validate).
- `memory`, optional: `{ disabled, ttl }`.
  - `disabled`: true for no memory layer. Default false.
  - `ttl`: how long a value stays in memory, in milliseconds, from 1 to 2147483647. Default 1000.
- `layers`: the layers, from the fastest to the slowest. Required unless `get` is given.
- `get`: the source of the values, the same as a layer with only `get`, after the other layers. Required unless
  `layers` has at least one layer.

### asc.get(key)

Resolves to the value of the first layer that has the key, after each layer before it got the value. Resolves to
undefined when nothing has the key.

A layer of `layers` either returns a value, or does not have the key. One that throws does not have the key, whatever
it threw and why: ASC asks the next one.

The `get` of the config is the source of the values. When ASC reaches it and it throws, `get()` rejects with what it
threw, as it was thrown:

```ts
try {
  const user = await users.get(id);
} catch (error) {
  // What database.findUser(id) threw.
}
```

While a get of a key is running, each other get of the same key waits for it and gets the same result. Once it ends,
the next get asks the layers again. So does a get that comes after a `set()` or `clear()` of the key started: it
never waits for a lookup that is older than that call.

### asc.set(key, value)

Sets the value in each layer that has `set`, in order, the memory layer first.

With `validate`, the value is checked first, and ASC sets what `validate` returned. When `validate` throws, `set()`
rejects with what it threw, and no layer gets the value.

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

### Values and validate

`validate` is a function of yours. It takes a value of any type and returns it, checked, or throws. ASC calls it for
the value of each `set()`, and for each value that a layer or the `get` of the config returns. What it returns is
what ASC keeps and hands to you, so a `validate` that changes a value, such as one that fills in defaults, changes it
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

- It returns the value, or throws. What it throws is what you get, as it is: ASC puts no error of its own around
  it. With zod that is a `ZodError`. `set()` rejects with it. A layer whose value it refuses does not have the key:
  ASC asks the next one, and when a later layer or the source has a valid value, that value replaces the bad one.
  When it refuses the value of the `get` of the config, `get()` rejects with what it threw.
- It returns at once. A `validate` that returns a promise does not compile. One that returns a promise all the same
  makes each `set()` reject with a `TypeError`, and refuses each value of a layer and of the source the same way.
  The same holds for a `validate` that returns `undefined`.
- It gives the type of a value: `get()` resolves to what `validate` returns, or to undefined. The `get` of the config
  may then resolve to a value of any type, such as what `JSON.parse` returned.

Without `validate`, ASC checks nothing. It keeps and returns each value as it got it, and the type of a value is what
the `get` of the config resolves to. A config with only layers and no `validate` has nothing that gives the types,
so you name them: `new ASC<string, User>({ layers })`.

`undefined` means the layer does not have the key, and `validate` is not called for it. `null` is a value, and is
checked like any other.

To type a config before you pass it, use `ValidatedConfig<K, V>` for a config with `validate` and
`TrustedConfig<K, V>` for a config without. `Config<K, V>` is either of the two.

### Errors

ASC has one job: to answer for a source from the fastest layer that has the value, and to keep the layers in step
with that source. The errors of a layer are not part of that job. A layer that should log, count, retry or report an
error does so in its own `get`, `set` and `clear`.

- A layer of `layers` that throws is ignored: in `get()` it does not have the key, and in `set()`, in `clear()` and
  when a get fills it, the call goes on to the next layer and resolves. That holds for anything thrown, for any
  reason.
- `get()` rejects when the `get` of the config throws, or when `validate` refuses its value: with what was thrown,
  as it was thrown, an `Error` or not. Without a `get` in the config, `get()` never rejects for what a layer did.
- `set()` rejects when `validate` refuses the value.
- Each call rejects when the key cannot be written as JSON.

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
- The scripts in `bin`, `lint` and `.github/scripts` are TypeScript too, and so are the scripts in `test/real` that do
  the real runs. Node.js runs them as they are, with no build before them. That takes Node.js 22.18.0 or newer in the
  22 line, and 24.3.0 or newer in the 24 line: before 24.3.0, Node.js prints a warning each time it runs one. The
  scripts in `.github/scripts` do what "Releases" below describes. Their tests are in `test/release`. They check what
  they read with zod. A workflow installs only that zod, which `.github/scripts/package.json` and the lock file next
  to it pin. Keep its version the same as the zod under `devDependencies` in `package.json`: a test fails when the two
  differ.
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
  set and clear through a layer and a source, `validate`, the expiry of memory, and a process that exits by itself
  while a value is still in memory. It also starts two processes that share one layer. Each makes three gets of one
  key at the same time. The shared layer must be asked once by each process, and the source twice at most. Last, it
  runs each example of the home page: see the next point.
- `site` is the folder of ASC's home page, https://bluerival.com/oss/asc. The website copies it from `main` once a
  day. The website's repository describes its format, in `docs/oss-project-page.md`. Each `javascript` code block in
  `site/pages/overview/examples` is a program that `npm run test:real` runs with the built package and no other
  package. The lines of a block that start with `// ` are what it must print, and it must print nothing else. So an
  example that needs another package, fails, or shows output it does not print fails the real run.
- `CHANGELOG.md` and `site/pages/overview/history.md` list the releases. Only the release bot writes them: see
  "Releases" below. Do not edit them by hand.
- `npm run typecheck:package` builds the package and checks its types as a user of the package sees them, with the
  files in `test/consumer`: one loads ASC with `require`, one with `import`. `test/consumer/misuse` holds wrong uses,
  each marked `// does not compile:`, and `lint/must-not-compile.mts` fails unless the compiler reports an error on
  exactly those lines.
- Code style and patterns must conform to `.oxlintrc.json` and to Prettier. A commit formats, lints and type checks.
  The lint covers every JavaScript and TypeScript file, and limits how long, how branched and how hard to follow a
  function in `src`, `lint`, `bin`, `.github/scripts` and the scripts of the real runs may be. The lint rules of ASC's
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
2. The description has a section `## Change log`: a list with one item for each thing a user of ASC would notice. A
   change with nothing for users has one item that starts with `Internal:`. A description without the section, or
   with an empty one, fails the Version check.
3. The release bot adds a commit to the branch. It sets the version in `package.json` and `package-lock.json`, and
   it writes the release, with its version, the day and those items, at the top of `CHANGELOG.md` and of
   `site/pages/overview/history.md`, the release history of the home page. Do not set the version or write those two
   files by hand. In a pull request from a fork the bot cannot push, so there the author does both, and a check says
   which version and which text they must hold.
4. Lint and the type check run on the latest LTS version of Node.js. The tests run on each supported version, on Linux
   and macOS. So does a real run: the package is built and packed once, on the latest LTS version, as it is
   published. That one package is then installed and run on each supported version, on Linux (x86 and arm64) and
   macOS (Apple silicon and Intel). Every check that a pull request runs has to pass before the merge: lint, the type
   check, the tests, the real runs, CodeQL, the dependency review and npm audit. Before the package is published, the
   release packs it from the tag. When the tag has the same code as the commit whose checks passed, and the package
   is the same, byte for byte, as the one those real runs installed, that package is published. Otherwise the real
   runs on Linux are repeated with the package built from the tag. The last job of CI writes into the summary of the
   run how long the run took, against the limit in `.github/test-time.json`. Over the limit is a warning, not a
   failure.
5. The release bot approves the pull request and merges it as soon as the required checks pass. The rule set of `main`
   requires that approval. A draft waits until it is marked ready. A pull request from a fork is merged by a
   maintainer through the Merge workflow: Actions, Merge, Run workflow, or
   `gh workflow run merge.yml -f pull_request=<number>`.
6. Merging tags the commit `v<version>`, and the tag publishes the package to npm and creates the GitHub release.
   Releases run one at a time, in the order of their tags. When GitHub cancels a job of a release or of CI because no
   runner took it, the Re-run workflow runs the failed jobs again, up to 3 attempts of the run in all. A release that
   fails for any other reason is run again by hand: Actions, Release, Run workflow, or
   `gh workflow run release.yml -f tag=v<version>`.
7. Every other open pull request is rebuilt on the new `main` and gets its next version.

A pull request from Dependabot needs no scope line and no change log. It counts as a revision, its one change log item
is `Internal:` and its title, and it is merged and released by itself
once every check passes. The one exception is a major update of a runtime dependency (an entry under `dependencies` in
`package.json`): users of the package install those, so it waits for a maintainer to merge it through the Merge
workflow.
