#!/bin/sh
# Installs the packed package as a user gets it: unpacked into .real/node_modules/asc, and
# nothing else. ASC has no dependencies, so npm installs no other package with it. Nothing
# is built and no package is installed, so a real run can load only the files of the packed
# package: a package that needs any other package fails its real run.
#
#   sh test/real/install-package.sh <packed package, asc-<version>.tgz>
set -eu
package="${1:?the packed package}"
target=.real/node_modules/asc
mkdir -p "$target"
tar -xzf "$package" -C "$target" --strip-components=1
