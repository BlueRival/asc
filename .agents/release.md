# Release

`CONTRIBUTING.md`, "Releases", describes the whole process. The points below are what an agent or a maintainer does by hand.

- Only an organization admin admits a pull request to the release queue: an approving review of its current head
  commit, the label `release` on a pull request the admin opened, or
  `gh workflow run release.yml -f pull_request=<number>`. An agent may review and comment; it never approves.
- Never set the version, and never edit `CHANGELOG.md` or `site/pages/overview/history.md`. The queue writes them in
  the version commit it adds at the pull request's turn.
- A push to the branch after the approval ends its turn: it needs a new approval.
- When the queue says the branch does not apply on `main`, rebase it on `main`, push, and get a new approval.
- Never merge by hand. The release bot merges once every required check passes.
- A release that failed: fix the cause, then `gh workflow run release.yml -f tag=v<version>`. Never make a new tag
  for the same version.
- To check a published package: `gh attestation verify asc-<version>.tgz --repo BlueRival/asc --signer-repo BlueRival/.github-oss`.
