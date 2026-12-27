# ASC

ASC is an open-source npm package. Its home page is https://bluerival.com/oss/asc.

- `CONTRIBUTING.md` says how to work on ASC: "Build and test" for the toolchain and the checks, "Releases" for how
  a change reaches npm. Follow both.
- The README follows the layout of C16 in the BlueRival OSS standard, modeled on the README of doublescore.
- Before a commit, run `npm run lint`, `npm run typecheck` and `npm test`. The pre-commit hook runs Prettier, the lint
  and the type check.
- A pull request description has one `change_scope:` line: `revision`, `minor` or `major`, and a `## Change log`
  section that lists what a user would notice. Never set the version by hand, and never edit `CHANGELOG.md` or
  `site/pages/overview/history.md`: the release bot writes them.
- `site` is the folder of the home page. Its examples run in `npm run test:real`.
- Code is TypeScript in `src`, built into `dist`. Coverage is at least 90% of lines, branches, functions and
  statements.
- Every change has a GitHub issue, and one pull request per issue. The description says `Closes #<number>`.

## Procedures

Read the file in `.agents/` that matches the work before starting it. `.agents/index.md` lists them.
