#!/bin/sh
# Installs the packed package as a user gets it: unpacked into .real/node_modules/asc, with
# the packages it needs, and no development package. Nothing is built, and no script of a
# package runs, so no real run can load a file that is not in the packed package.
#
#   sh test/real/install-package.sh <packed package, asc-<version>.tgz>
#
# npm ci, with the lock file of the repository, installs exactly the versions in the lock
# file, checked against their hashes. The lock file has the same dependencies as the
# package.json in the packed package, and npm ci fails when the two differ.
set -eu
package="${1:?the packed package}"
target=.real/node_modules/asc
mkdir -p "$target"
tar -xzf "$package" -C "$target" --strip-components=1
cp package-lock.json "$target/"
npm ci --prefix "$target" --omit=dev --ignore-scripts
