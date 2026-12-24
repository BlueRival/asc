# Governance

ASC is an open-source project of BlueRival, under the MIT license. This page says who decides what, and how the project goes on if a person leaves.

## Roles

- **Maintainers** are the members of the GitHub team `BlueRival/owners`, the admins of the BlueRival organization.
  They set the direction of ASC, review and approve pull requests, decide on security reports, and own the `asc`
  package on npm through the `bluerival` npm organization. Today the team has one member, @hildoer.
- **Contributors** are anyone who opens an issue, a pull request, or a review. Anyone may; `CONTRIBUTING.md` says
  how.
- **The release bot** is a GitHub App. It merges a pull request after a maintainer approved it and every required
  check passed, sets the version, and publishes the release to npm. It never decides what merges.

## How decisions are made

- A change is a pull request. It merges only with the approval of a maintainer, given to its latest commit, and
  only when every required check passes. Nobody, the maintainers included, merges past a failing check.
- A change that can break existing code (`change_scope: major`) needs a maintainer's explicit approval on that pull
  request.
- Direction is written in `ROADMAP.md`. Disagreements are discussed in the issue or pull request, and the
  maintainers decide.
- A vulnerability report follows `SECURITY.md`.

## Continuity

If the maintainer cannot go on, a named successor takes over. Sealed written instructions, kept outside GitHub, give that
person what they need to act as an owner of the BlueRival organization on GitHub and on npm. With them the successor can
manage issues, accept changes and publish releases within a week. The name of the successor and the place of the
instructions are not public.
