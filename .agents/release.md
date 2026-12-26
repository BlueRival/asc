# Release

`CONTRIBUTING.md`, "Releases", describes the whole process. The points below are what an agent or a maintainer does by hand.

- `CONTRIBUTING.md`, "Who may approve a pull request", says who may approve what. An agent directed by an owner or a
  release manager is a release manager.
- Approve your own finished work, and internal work, without asking anyone: add the label `release`
  (`gh pr edit <number> --add-label release`). On a pull request that someone else opened, an approving review of
  its current head commit counts too, and so does `gh workflow run release.yml -f pull_request=<number>`.
- A pull request from Dependabot is internal work. Before you approve it, check that only versions change and that
  each pinned commit is the one of its release.
- A pull request from the public waits for an owner. Review it and comment; never approve, label or merge it. You
  often work through the GitHub account of your owner, so GitHub does not stop you: you do.
- A `major` change needs an owner's explicit approval on its pull request.
- Never merge past a required test that failed, was skipped or did not run, and never switch a test off to get a
  pull request through. Only an owner approves skipping a test or an exception to one, case by case. The release
  tests that a merge to `main` starts are never disabled or bypassed, unless a release is stuck or in a circular
  dependency that cannot be solved with the test on, and an owner approves that one case.
- Never set the version, and never edit `CHANGELOG.md` or `site/pages/overview/history.md`. The queue writes them in
  the version commit it adds at the pull request's turn.
- A push to the branch after the approval ends its turn: it needs a new approval. Add the label again.
- When the queue says the branch does not apply on `main`, rebase it on `main`, push, and approve it again.
- Never merge by hand. The release bot merges once every required check passes.
- A release that failed: fix the cause, then `gh workflow run release.yml -f tag=v<version>`. Never make a new tag
  for the same version.
- To check a published package: `gh attestation verify asc-<version>.tgz --repo BlueRival/asc --signer-repo BlueRival/.github-oss`.
