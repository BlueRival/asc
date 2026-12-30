# Contributing to asc

Thank you for helping. Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).
[GOVERNANCE.md](GOVERNANCE.md) says who decides what, and [ROADMAP.md](ROADMAP.md) what asc intends to do.

- To report a bug or ask for a feature, open an issue and pick its form.
- To report a vulnerability, never open an issue: follow [SECURITY.md](SECURITY.md).
- To change the code or the documentation, open a pull request: fork the repository, make a branch from `main`, and
  open the pull request against `main`.

## Build and test

Work on asc with the latest LTS version of Node.js, which is Node.js 26 today. `.nvmrc` names it, so this selects it:

```sh
nvm use
```

Lint, the type check, the build and the release run on that version only. Older versions of Node.js are used for one
thing: testing that asc still runs on them. `engines` in `package.json` says which versions those are. From the day a
newer LTS version exists than the one `.nvmrc` names, every pull request fails until asc is moved to it.
`.agents/node-lines.md` says how.

Run these before you open the pull request:

```sh
npm run lint
npm run typecheck
npm test
```

The pull request runs them again on Node.js 26. It runs the tests on Node.js 22 and 24 too, which are the older
versions Node.js still supports, and on the oldest version of each that the development scripts run on: 22.18.0 and
24.3.0. The real runs test the package on 22.18.0 and 24.0.0, the oldest versions it supports.

### The code

[docs/architecture.md](docs/architecture.md) says what each part of `src` does and how a call moves through them.

- The source is TypeScript, in `src`. The build compiles it into `dist`, which is what the package publishes. `dist`
  is not in git.

  ```sh
  npm run build
  ```

- The scripts in `bin`, `lint` and `.github/scripts` are TypeScript too, and so are the scripts in `test/real` that do
  the real runs. Node.js runs them as they are, with no build before them. That takes Node.js 22.18.0 or newer in the
  22 line, and 24.3.0 or newer in the 24 line: before 24.3.0, Node.js prints a warning each time it runs one. The
  scripts in `.github/scripts` measure the health numbers of `.github/metrics.json`. Their tests are in `test/release`.
  They check what they read with zod. The real runs install only that zod, for the samples of the README:
  `.github/scripts/package.json` and the lock file next to it pin it. Keep its version the same as the zod under `devDependencies` in `package.json`: a test fails when
  the two differ.
- The only JavaScript files are in `test/real`: the apps that the real runs start, each of which stands for an app of a
  user of asc that is written in JavaScript, and `readme-globals.mjs`, the mocks for the samples of the README.
- Code style and patterns must conform to `.oxlintrc.json` and to Prettier. A commit formats, lints and type checks, and CI fails on a
  file that Prettier would change.
  The lint covers every JavaScript and TypeScript file, and limits how long, how branched and how hard to follow a
  function in `src`, `lint`, `bin`, `.github/scripts` and the scripts of the real runs may be. The lint rules of asc's
  own are in `lint/rules.mts`, and their tests in `test/lint`.
- The lint builds the package first. It reads the types of the code, and the two user files in `test/consumer` get
  the types of asc from the built package.
- No `any`, no `unknown`, no type assertion, no `!` after a value, and no function that calls itself. The lint fails
  on each of them.
- Async code uses `async` and `await`. A promise is awaited, and so is a promise that a function returns:

  ```ts
  return await layer.get(key);
  ```

- No comment that switches a lint rule or the type check off for the code next to it. The lint fails on each of them.
  A rule changes only in `.oxlintrc.json` or `tsconfig.json`.

### The tests

- Add tests with your change. The tests fail when the coverage of lines, branches, functions or statements is below
  90 percent, the floor in `.github/metrics.json`. Above the floor coverage may fall, and the number of tests does not
  matter. The tests in `test/unit` run asc on mocks of its layers and timers, so no test waits for time to pass.
- This builds the package and checks its types as a user of the package sees them, with the files in
  `test/consumer`: one loads asc with `require`, one with `import`.

  ```sh
  npm run typecheck:package
  ```

  `test/consumer/misuse` holds wrong uses, each marked with a comment that says it does not compile, and
  `lint/must-not-compile.mts` fails unless the compiler reports an error on exactly those lines.

- This builds the package and runs it for real on your machine, with `require` and with `import`:

  ```sh
  npm run test:real
  ```

  It runs get, set and clear through a layer and a source, `validate`, the expiry of memory, and a process that exits
  by itself while a value is still in memory. It also starts two processes that share one layer. Each makes three
  gets of one key at the same time. The shared layer must be asked once by each process, and the source twice at
  most. It runs each example of the home page: see [The home page](#the-home-page). Last, it runs each code sample of
  `README.md` as it stands, a `ts` block as TypeScript and a `js` block with `require`, and each must exit with no
  output. A sample uses names of the application around it, such as `database` and `redis`:
  `test/real/readme-globals.mjs` gives each a mock. A block in another language than `ts`, `js` or `sh` fails the
  run. The blocks under a heading that is Version and a number are not run: they show the code of the previous major version.

### Metrics

`.github/metrics.json` holds the health metrics of asc and a bar for each. A metric may hold its bar or do better,
never worse, except coverage and the size of the package. Run this after the lint and the tests:

```sh
npm run metrics
```

It measures each metric and compares it with its bar: lint findings, known vulnerabilities, the OpenSSF Scorecard
score, and `releaseMinutes`: the minutes from a merge until the release starts to send the package to npm, as the
median of the last five releases. The time npm takes to show it is not counted. CI fails when a metric got worse,
except `releaseMinutes` and a metric whose service did not answer, which only warn.

Coverage does not ratchet. `coverageFloor` holds its floor, 90 percent, for each kind: statements, branches, functions
and lines of `src`. CI fails when a kind is below the floor. Above it coverage may fall, and nothing is recorded. The
number of tests is not measured.

When a metric does better, this moves its bar; commit the file with your change. It never moves the floor of coverage:

```sh
npm run metrics -- --write
```

The size of the package does not ratchet. `size` holds its unpacked size as the pack command of npm measures it, four published
packages that do the same job, each with its size on npm and why it compares, and a ceiling of 125% of their median
size. The package may grow freely below the ceiling; CI fails above it. The write records the new size. The
comparable packages are chosen again at each major version, and when asc adds a feature they lack.

The limit of the test time is not in that file: it is `testTimeMinutes` in `.github/pipeline.json`, and CI measures the
time itself.

### The home page

`site` is the folder of asc's home page, https://bluerival.com/oss/asc. The website copies it from `main` once a day.
The website's repository describes its format, in `docs/oss-project-page.md`. Each `javascript` code block in
`site/pages/overview/examples` is a program that the real runs run with the built package and no other package. The
lines of a block that start with two slashes and a space are what it must print, and it must print nothing else. So
an example that needs another package, fails, or shows output it does not print fails the real run.

`npm test` checks the whole folder against that format, with the rules in `lint/site.mts`, so a page the website
would refuse fails before it is released. When the format changes, change the rules with it.

`CHANGELOG.md` and `site/pages/overview/history.md` list the releases. Only the release bot writes them: see
[Releases](#releases). Do not edit them by hand.

## Open a pull request

1. Fill in every section of the pull request template.
2. The description states the scope of the change on one line, one of these three:

   ```text
   change_scope: revision
   change_scope: minor
   change_scope: major
   ```

   A revision is a fix, or a change users do not notice: 3.1.4 becomes 3.1.5. A minor change is a new feature that
   keeps existing code working: 3.1.4 becomes 3.2.0. A major change can break existing code: 3.1.4 becomes 4.0.0.
   What counts is the specification: a change of what asc is documented to take, return or do is major when code
   written to it can break. A check that refuses code which never met the specification is a fix, so a revision, and
   its change log names what is now refused.

3. The description has a section named Change log: a list with one item for each thing a user of asc would notice. A
   change with nothing for users has one item that starts with `Internal:`. A description without the section, or
   with an empty one, fails the Change log check, which also shows the version a merge now would get.
4. Do not set the version, and do not edit `CHANGELOG.md` or `site/pages/overview/history.md`. The release bot
   writes them.

A pull request from Dependabot needs no scope line and no change log. It counts as a revision, and its one change log
item is `Internal:` and its title. It is approved as internal work: see
[Who may approve a pull request](#who-may-approve-a-pull-request).

### Your right to contribute

By opening a pull request you certify the Developer Certificate of Origin 1.1 (https://developercertificate.org)
for every commit in it: you wrote the change, or have the right to submit it under the Apache License 2.0 of ASC. You
may add a `Signed-off-by:` line to each commit to say so explicitly; the certificate applies either way.

## Who may approve a pull request

Anyone may clone or fork this repository, open a pull request, and review one. Whether a pull request merges depends
on who approves it:

| Role               | Who                                                                          | May open a pull request on      | May approve                                                                            |
| ------------------ | ---------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------- |
| Owner or admin     | The organization's admins, who are the `maintainers` team                    | Anything                        | Anything: their own work, internal work, and work from the public or an unknown source |
| Release manager    | Some people, and a personal AI agent directed by an owner or release manager | Anything                        | Their own work and internal work. Never work from the public or an unknown source      |
| Internal developer | The organization's other engineers                                           | Private and public repositories | Nothing                                                                                |
| Public developer   | Everyone else                                                                | Public repositories             | Nothing                                                                                |

Internal work is the work of owners, release managers, internal developers and the AI agents they direct.

- Owners and release managers approve their own finished work with the label `release`, without asking anyone. This
  includes AI agents.
- A pull request from Dependabot counts as internal work. Whoever approves it first checks that only versions change
  and that each pinned commit is the one of its release.
- A pull request from the public waits for an owner. A release manager or an AI agent reviews it and comments, and
  never approves, labels or merges it. An AI agent often works through the GitHub account of its owner, so GitHub
  cannot hold it to this: the agent does.
- Nobody, in any role, merges into `main`, or into `main_v<major>`, the branch of an older major version, past a
  required test that failed, was skipped or did not run. Only an owner approves skipping a test or an exception to
  one, case by case.
- The automated release tests that a merge to `main` starts are never disabled or bypassed, not even by an owner. The
  one exception is a stuck release, or a circular dependency that cannot be solved with the test on, and an owner
  approves that one case.

## Releases

Every change reaches `main` through a pull request, and every merged pull request is a release on npm, under the tag
`latest`.

Nobody merges by hand. The release queue takes a pull request that was approved as
[Who may approve a pull request](#who-may-approve-a-pull-request) says, and the release bot does the merging.

- The release queue checks the role of the account that approved, at that moment. An owner has the admin role. A
  release manager with an account of their own has the maintain role, through the team `release-managers`, and an AI
  agent works through the account of whoever directs it. The write role is not enough, and the bot never admits its
  own work.
- The queue takes a release manager's approval only for internal work: a branch of this repository, which only
  internal people can push, or a fork of someone who has the triage role or more here, which the public never has.
- The bot merges through a bypass that works only on pull requests: it never pushes to `main`, and it never merges
  past a failing or missing check.

Each GitHub release has the package exactly as npm has it, with its build provenance signed through Sigstore: which
workflow built it, from which commit. The shared workflow signs, so to check a package:

```sh
gh attestation verify asc-<version>.tgz --repo BlueRival/asc --signer-repo BlueRival/.github-oss
```

The steps are in the workflow that BlueRival's open-source projects share,
https://github.com/BlueRival/.github-oss. `.github/pipeline.json` holds what is particular to asc: its commands, the
versions of Node.js to test on, and where to publish. `.github/workflows/release.yml` names the exact commit of the
shared workflow that asc uses.

1. A pull request enters the release queue only when its current head commit is approved. Passing checks alone never
   merge anything. An approval is given in one of three ways:
   - an approving review on GitHub;
   - the label `release`, which is also how the author of a pull request approves it, because GitHub does not let an
     author review their own pull request. The label does not count on a pull request from a fork;
   - Actions, Release, Run workflow, or this command:

     ```sh
     gh workflow run release.yml -f pull_request=<number>
     ```

   A push after the approval needs a new approval. Pull requests are merged one at a time, in the order they were
   approved. At its turn, the queue puts the branch on top of `main` as it is then, and adds one commit last. That
   commit sets the version in `package.json` and `package-lock.json`, and writes the release, with its version, the
   day and the change log items, at the top of `CHANGELOG.md` and of `site/pages/overview/history.md`, the release
   history of the home page. When the branch does not apply on `main`, the queue says so on the pull request and moves
   on: rebase the branch on `main`, push, and approve it again.

2. Lint and the type check run on the latest LTS version of Node.js. The tests run on each supported version, on Linux
   x64. So does a real run: the package is built and packed once, on the latest LTS version, as it is published. That
   one package is then installed and run on each supported version. No other system or processor is tested, because
   neither can change whether asc works: `src` imports no file system, process, path, network or native code, and uses
   only JavaScript, the timers of Node.js, and `inspect()` and `serialize()` of Node.js on values in memory. Every check has to pass before the merge: lint, the type check, the
   tests, the real runs, CodeQL, SonarQube Cloud, Socket, the dependency review and npm audit. When the service of
   SonarQube Cloud or Socket is down, the queue merges without its result, and opens an issue to read it later.
3. The queue marks that commit with the checks `Version` and `Outside checks`, which only the queue sets, waits until
   the required checks pass, and the release bot merges the pull request. Only then does the next pull request get its
   turn. Two rule sets guard `main`, and `main_v<major>`, the branch of an older major version. The rule set `main`
   requires every check, so nothing reaches those branches outside the queue. The rule set `main review` requires a
   review from a code owner (`.github/CODEOWNERS`); the release bot may skip that one rule, on a pull request only,
   because an approval let the pull request into the queue. A failed check, or a push to the branch, ends the
   turn; the pull request needs a new approval. The queue never runs code from the pull request. It cannot push to a
   fork, so for a pull request from a fork it pushes the approved commit, with its version commit, to a branch of this
   repository named `fork/` and the number of the pull request, merges a pull request from that branch, and closes the
   fork's pull request with a link to it.
4. Merging tags the commit with `v` and the version, and the tag publishes the package to npm and creates the GitHub
   release. The release packs the package from the tag, and publishes it only when it is the same, byte for byte, as
   the one the real runs installed. Releases run one at a time, in the order of their tags. A version of an older
   major version gets the npm tag `latest-<major>`, and `latest` stays where it is. When GitHub cancels a job because
   no runner took it, the failed jobs run again, up to 3 attempts in all. A release that fails for any other reason
   opens an issue, and is run again by hand: Actions, Release, Run workflow, or this command:

   ```sh
   gh workflow run release.yml -f tag=v<version>
   ```
