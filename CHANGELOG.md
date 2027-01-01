# Change log

## 3.2.7 - 2027-01-01

- SECURITY.md says that version 0 is strictly for non-production use, and that all our software is used at your own risk and has no warranty.

## 3.2.6 - 2026-12-30

- Contributors: `CONTRIBUTING.md` says that a major change is a change of the specification, and that a stricter check of the same specification is a revision.

## 3.2.5 - 2026-12-30

- Internal: Bump oxlint from 1.98.0 to 1.99.0

## 3.2.4 - 2026-12-30

- Internal: Bump marked from 18.4.2 to 18.4.4

## 3.2.3 - 2026-12-30

- Internal: Bump BlueRival/.github-oss/.github/workflows/oss.yml from 0.0.7 to 0.0.8

## 3.2.2 - 2026-12-29

- Fixed: TypeScript now refuses a cache layer whose `set` or `clear` takes only some of the keys or values of the cache, for example a `set` that takes an `Admin` in a cache of `User`. It compiled before.
- Fixed: TypeScript now refuses a layer of a narrower value type in a config, for example a `CacheLayer<string, Admin>` in a cache of `User`. It compiled before.
- Fixed: when a layer takes more keys than the `get` of the config, TypeScript now refuses that `get`, because the layers give the type of a key. Name the types of the cache to keep such a layer: `new ASC<string, User>({ layers, get })`. Before, it compiled and `cache.get()` took keys that the `get` of the config does not.
- Code that used the interface as the README describes it compiles as before.

## 3.2.1 - 2026-12-28

- Changed: the README says whom to write to when you need a different license than the Apache License 2.0.

## 3.2.0 - 2026-12-28

- Changed: the license is now the Apache License 2.0, which includes a patent grant. It was MIT. Versions up to 3.1.15 stay under MIT.

## 3.1.15 - 2026-12-28

- Changed: the README says how to write your own cache layer with the exported `CacheLayer` type, and the type has doc comments that your editor shows.

## 3.1.14 - 2026-12-27

- Internal: test coverage has a floor of 90 percent, and the number of tests is no longer measured.

## 3.1.13 - 2026-12-26

- Internal: the release time is measured again after the move to version 0.0.7 of the shared release workflow.

## 3.1.12 - 2026-12-26

- Internal: asc releases through version 0.0.7 of the shared release workflow, whose queue takes a release manager's approval for internal work.

## 3.1.11 - 2026-12-26

- Fixed: the description of `get()` in the types says that a key that cannot be written as JSON rejects.

## 3.1.10 - 2026-12-26

- Internal: the documents say who may approve a pull request, and that nobody bypasses a test.

## 3.1.9 - 2026-12-26

- Changed: the introduction of the README says exactly when a get rejects, and no longer says that every layer stays in sync with the source.

## 3.1.8 - 2026-12-26

- Changed: the home page says more plainly what asc does, and when a value is not copied into a faster layer.

## 3.1.7 - 2026-12-24

- Internal: `CODEOWNERS` names the team that reviews every change by its new name.

## 3.1.6 - 2026-12-24

- Changed: clearer wording on the home page and in the README.

## 3.1.5 - 2026-12-24

- Removed: the OpenSSF Best Practices badge from the README and the home page.

## 3.1.4 - 2026-12-24

- Added: ASC has the silver badge of OpenSSF Best Practices, and `GOVERNANCE.md` says who takes over if the maintainer cannot go on.

## 3.1.3 - 2026-12-24

- Changed: a GitHub release lists the change log entries of its version.

## 3.1.2 - 2026-12-24

- Added: documents on governance, the roadmap, the architecture and the security of asc, and how to verify a release.

## 3.1.1 - 2026-12-24

- Changed: the README and the home page no longer show the npm version badge and the license badge.

## 3.1.0 - 2026-12-24

- Added: `memory.maxBytes` limits the memory that the values in memory take. Over it, the values used the longest time ago are removed.

## 3.0.53 - 2026-12-24

- Internal: the contributor guide names the right file for the test time limit.

## 3.0.52 - 2026-12-24

- Internal: the property tests run on fast-check 5.0.1.

## 3.0.51 - 2026-12-23

- Fixed: The documented command to check a published package works again.

## 3.0.50 - 2026-12-23

- Internal: a release no longer stops when GitHub does not list the pull request of its merge commit.

## 3.0.49 - 2026-12-23

- Internal: removed the release workflows and scripts that are now shared with other projects.

## 3.0.48 - 2026-12-23

- Internal: releases run on a workflow that is shared with other projects.

## 3.0.47 - 2026-12-22

- Internal: the metrics no longer report false lint findings.

## 3.0.46 - 2026-12-22

- Fixed: the coverage badge shows the coverage instead of "unknown".

## 3.0.45 - 2026-12-22

- Internal: asc is built and checked with TypeScript 7.1.2.

## 3.0.44 - 2026-12-22

- Internal: CI checks the format of every file.

## 3.0.43 - 2026-12-22

- The page of asc on bluerival.com shows the badges of the README.

## 3.0.42 - 2026-12-22

- Internal: the release time counts asc's own part, not the time npm takes to show a version.

## 3.0.41 - 2026-12-22

- Internal: the release bot reopens a pull request whose required check never reports.

## 3.0.40 - 2026-12-22

- Internal: the release queue reopens a pull request whose required check never reports, instead of waiting for it.

## 3.0.39 - 2026-12-22

- Internal: the release queue takes a branch that has the name of a file or folder.

## 3.0.38 - 2026-12-22

- Internal: Socket scans the dependency changes of every pull request.

## 3.0.37 - 2026-12-22

- Internal: a test checks the website folder against the website's specification.

## 3.0.36 - 2026-12-21

- Internal: the release queue runs again the required checks that failed before its turn, instead of dropping the pull request. Closes #79

## 3.0.35 - 2026-12-21

- The README shows the Socket badge. Closes #75

## 3.0.34 - 2026-12-21

- The README follows the layout of the npm page of the other BlueRival packages, and the guide for contributors holds the build, test and release steps. Closes #74

## 3.0.33 - 2026-12-21

- The README shows the OpenSSF Best Practices badge. Closes #41

## 3.0.32 - 2026-12-21

- The README shows the SonarQube Cloud quality gate badge.

## 3.0.31 - 2026-12-21

- Internal: coverage is published on Codecov, with a badge in the README.

## 3.0.30 - 2026-12-21

- Internal: the package size has a ceiling of 125% of comparable packages instead of being recorded only.

## 3.0.29 - 2026-12-21

- Internal: the code samples of the README are run in every real run.

## 3.0.28 - 2026-12-20

- Internal: the metrics file records the size of the package.

## 3.0.27 - 2026-12-20

- Internal: Bump actions/dependency-review-action from 5.0.0 to 5.0.1

## 3.0.26 - 2026-12-20

- Internal: Bump @types/node from 26.6.11 to 26.6.12

## 3.0.25 - 2026-12-20

- Internal: Bump github/codeql-action from 4.39.3 to 4.39.7

## 3.0.24 - 2026-12-20

- Internal: a release is published only from the merge commit of a pull request into main.

## 3.0.23 - 2026-12-20

- Internal: the health metrics of the project are tracked in one file, and CI fails when one gets worse.

## 3.0.22 - 2026-12-20

- Internal: Bump oxlint from 1.95.0 to 1.98.0

## 3.0.21 - 2026-12-20

- Internal: Bump ossf/scorecard-action from 2.5.0 to 2.6.0

## 3.0.20 - 2026-12-20

- Internal: Bump prettier from 3.10.2 to 3.10.3

## 3.0.19 - 2026-12-20

- Internal: Bump github/codeql-action/upload-sarif from 4.39.3 to 4.39.7

## 3.0.18 - 2026-12-20

- Internal: procedures for agents and maintainers in `.agents/`.

## 3.0.17 - 2026-12-20

- Tests and real runs run on Linux x64 only: ASC uses no part of Node.js whose behavior depends on the system or the processor.

## 3.0.16 - 2026-12-20

- Release automation: a pull request that waits more than an hour for its checks is still merged.

## 3.0.15 - 2026-12-20

- Internal: a contributing guide, a code of conduct, issue forms and weekly Dependabot updates.

## 3.0.14 - 2026-12-20

- Internal: CodeQL also scans the GitHub Actions workflows.

## 3.0.13 - 2026-12-20

- Internal: the label `release` starts the release queue again.

## 3.0.12 - 2026-12-20

- Internal: the release queue no longer stops when GitHub shows its version commit late.

## 3.0.11 - 2026-12-19

- Internal: a pull request from a fork reaches main through the release queue once an admin approves it.

## 3.0.10 - 2026-12-19

- Internal: only an organization admin lets a pull request into the release queue, and the release bot merges it without approving it.

## 3.0.9 - 2026-12-19

- Internal: a pull request enters the release queue only after a maintainer approves it.

## 3.0.8 - 2026-12-19

- Internal: Merge pull requests through a release queue, one at a time, with the version set right before each merge.

## 3.0.7 - 2026-12-19

- Internal: the README and the release lists are shorter.

## 3.0.6 - 2026-12-19

- Internal: the release job that asks bluerival.com to deploy now runs.

## 3.0.5 - 2026-12-19

- Internal: a release asks bluerival.com to deploy, so the home page shows the new version at once.

## 2.1.5 - 2024-10-26

## 2.1.4 - 2024-07-31

## 2.1.3 - 2024-07-31

## 2.1.2 - 2024-07-31

## 2.1.1 - 2024-07-31

## 2.1.0 - 2024-07-31

## 2.0.4 - 2024-07-30

## 2.0.3 - 2022-06-24

## 2.0.2 - 2019-08-08

## 2.0.1 - 2019-08-08

## 2.0.0 - 2019-05-23

## 1.1.1 - 2015-08-13

## 1.1.0 - 2015-06-24

## 1.0.0 - 2014-10-31

## 0.1.2 - 2013-04-30

## 0.1.1 - 2013-02-16

## 0.1.0 - 2013-02-16

## 0.0.3 - 2013-01-10

## 0.0.1 - 2012-12-09
