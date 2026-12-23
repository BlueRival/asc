#!/bin/sh
# Installs the packed package and runs it for real, on the Node.js that is active.
#
#   sh test/real/run-package.sh <packed package, asc-<version>.tgz>
set -eu
# Only what a user of the package gets: the files of the packed package, and no other package.
# The script that does the runs needs no package either, so a package that needs any other
# package fails its run.
sh test/real/install-package.sh "${1:?the packed package}"
# The samples of README.md import zod, as an application of a user does. Only they get it: the
# zod the scripts pin, and no script of a package runs.
npm ci --prefix .github/scripts --ignore-scripts
node test/real/run.mts .real/node_modules/asc .github/scripts/node_modules/zod
