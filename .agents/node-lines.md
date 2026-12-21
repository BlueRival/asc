# Add or drop a Node.js line

ASC supports every Node.js line that the Node.js project still maintains, from one code base. The schedule is at
https://github.com/nodejs/Release.

Every place that lists the lines changes in the same pull request:

1. `package.json`: `engines`, the oldest supported release of the oldest line.
2. `.github/workflows/ci.yml`: the `node` list of the test matrix, and its `include` entries. Test the oldest release
   of each line that the development scripts run on, and its latest release.
3. `.github/workflows/real.yml`: the `node` list. Test the oldest supported release of each line and its latest
   release.
4. README.md: the Node.js versions under "Install" and under "Version 3". `CONTRIBUTING.md`: the versions under
   "Build and test" and "Releases".
5. `site/project.yaml`: the Node.js line under facts.
6. `.nvmrc`, when the newest line becomes the latest LTS.

After the merge, the `main` ruleset must list the new check names, and drop the old ones. An organization admin
changes the ruleset. A check that is required and never runs blocks every pull request, and a check that runs and is
not required protects nothing.

Scope: dropping a line is `major`. Adding a line is `revision`.
