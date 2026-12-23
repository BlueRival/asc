# Add or drop a Node.js line

ASC supports every Node.js line that the Node.js project still maintains, from one code base. The schedule is at
https://github.com/nodejs/Release.

Every place that lists the lines changes in the same pull request:

1. `package.json`: `engines`, the oldest supported release of the oldest line.
2. `.github/pipeline.json`: the lists `on` under `test` and under `real`. The tests run on the oldest release of each
   line that the development scripts run on, and on its latest release. The real runs use the oldest supported release
   of each line and its latest release.
3. README.md: the Node.js versions under "Install" and under "Version 3". `CONTRIBUTING.md`: the versions under
   "Build and test" and "Releases".
4. `site/project.yaml`: the Node.js line under facts.
5. `.nvmrc`, when the newest line becomes the latest LTS.

The branch rules stay as they are: they name one result, `Passed`, which covers every version in the settings.

Scope: dropping a line is `major`. Adding a line is `revision`.
