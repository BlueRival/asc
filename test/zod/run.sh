#!/bin/sh
# Tests ASC with each zod version that has a folder next to this file.
#
#   sh test/zod/run.sh [packed package]
#
# ASC takes zod from the application that uses it. Each folder here is such an application:
# its package.json names one zod version, and its package-lock.json pins it. For each folder
# this installs that zod, puts the packed ASC next to it the way npm would, and runs that
# package for real (test/real/run.mts). Then it runs the unit tests once for each folder
# (vitest.config.mts).
#
# Without [packed package] it packs the package first. Run it from the root of the repository.
set -eu

here="$(cd "$(dirname "$0")" && pwd -P)"
case "$here" in
  /*/*/test/zod) ;;
  *)
    echo "run.sh: $here is not the folder test/zod of a repository" >&2
    exit 1
    ;;
esac

if [ "$#" -gt 0 ]; then
  package="$1"
else
  mkdir -p "$here/.packed"
  package="$here/.packed/$(npm pack --pack-destination "$here/.packed" | tail -n 1)"
fi
test -f "${package:?}"

for manifest in "$here"/*/package.json; do
  folder="$(cd "$(dirname "$manifest")" && pwd -P)"
  case "$folder" in
    "$here"/*) ;;
    *)
      echo "run.sh: $folder is outside $here" >&2
      exit 1
      ;;
  esac
  npm ci --prefix "$folder" --ignore-scripts --no-audit --no-fund
  target="$folder/node_modules/asc"
  mkdir -p "$target"
  tar -xzf "$package" -C "$target" --strip-components=1
  # The package finds the zod of its folder, not a zod further up.
  found="$(cd "$target" && node --print 'require.resolve("zod/v4")')"
  case "$found" in
    "$folder"/node_modules/zod/*) ;;
    *)
      echo "run.sh: ASC in $folder loads zod from $found" >&2
      exit 1
      ;;
  esac
  echo "zod $(basename "$folder")"
  node test/real/run.mts "$target"
done

npx vitest run --config "$here/vitest.config.mts"
