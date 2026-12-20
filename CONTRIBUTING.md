# Contributing to ASC

Thank you for helping. Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).

- To report a bug or ask for a feature, open an issue and pick its form.
- To report a vulnerability, never open an issue: follow [SECURITY.md](SECURITY.md).
- To change the code or the documentation, open a pull request.

## Build and test

The steps are in the README, under [Contribute](README.md#contribute): which Node.js version to use, how to build,
and the commands to run before you open a pull request. Each change comes with its tests, and coverage stays at
100%.

## Open a pull request

1. Fork the repository, make a branch from `main`, and open a pull request against `main`.
2. Fill in every section of the pull request template.
3. The description states the scope of the change on one line: `change_scope: revision`, `change_scope: minor` or
   `change_scope: major`. The release bot sets the version from it.
4. The section `## Change log` lists each thing a user of ASC would notice, one item each. A change with nothing for
   users has one item that starts with `Internal:`.
5. Do not set the version, and do not edit `CHANGELOG.md` or `site/pages/overview/history.md`. The release bot
   writes them.

An admin approves the pull request, and the release bot merges and releases it. The README, under
[Releases](README.md#releases), says what each scope means and what happens after the merge.
