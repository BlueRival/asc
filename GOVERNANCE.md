# Governance

ASC is an open-source project of BlueRival, under the Apache License 2.0. This page says who decides what, and how the project goes on if a person leaves.

## Roles

- **Maintainers** are the members of the GitHub team `BlueRival/maintainers`, the admins of the BlueRival organization.
  They are the owners of ASC: they set its direction, may approve any pull request, decide on security reports, and
  own the `asc` package on npm through the `bluerival` npm organization. Today the team has one member, @hildoer.
- **Release managers** are people the maintainers name, and each personal AI agent that a maintainer or a release
  manager directs. They approve their own work and internal work, and never work from the public or an unknown
  source. Today no person is a release manager who is not a maintainer.
- **Internal developers** are the other engineers of BlueRival. They open pull requests and review them, and approve
  nothing.
- **Contributors** are anyone who opens an issue, a pull request, or a review. Anyone may; `CONTRIBUTING.md` says
  how. A contributor from the public approves nothing.
- **The release bot** is a GitHub App. It merges a pull request after someone who may approved it and every required
  check passed, sets the version, and publishes the release to npm. It never decides what merges.

## How decisions are made

- A change is a pull request. It merges only with an approval of its latest commit, and only when every required
  check passes. `CONTRIBUTING.md`, "Who may approve a pull request", says whose approval counts: a maintainer's for
  any pull request, a release manager's for their own work and internal work. A pull request from the public waits
  for a maintainer.
- Nobody, in any role, merges past a required test that failed, was skipped or did not run. Only a maintainer
  approves skipping a test or an exception to one, case by case.
- The automated release tests that a merge to `main` starts are never disabled or bypassed, not even by a maintainer.
  The one exception is a stuck release, or a circular dependency that cannot be solved with the test on, and a
  maintainer approves that one case.
- A change that can break existing code (`change_scope: major`) needs a maintainer's explicit approval on that pull
  request.
- Direction is written in `ROADMAP.md`. Disagreements are discussed in the issue or pull request, and the
  maintainers decide.
- A vulnerability report follows `SECURITY.md`.

## Continuity

If the maintainer cannot go on, a named backup person takes over. That person already has the instructions and the access to act as an owner of the BlueRival organization on GitHub and of the package on npm, and can manage issues, accept changes and publish releases within a week. The name of the backup person is not public.
