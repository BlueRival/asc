# Roadmap

What ASC intends to do, and not do, through the end of 2027. These are plans, not promises; issues on GitHub track
the work.

## Will do

- Keep version 3 maintained: fixes, security fixes, and releases through the release queue.
- Support every Node.js line the Node.js project still maintains, from one code base: add a line when it is
  released, drop it when it reaches its end of life.
- Keep the guarantees of version 3: a get returns a value that passed `validate`, and only the origin can fail a get.
- Keep coverage at 90% or more of lines, branches, functions and statements, and the OpenSSF Scorecard score at its
  current level or higher.

## Will not do

- No runtime dependencies.
- No cache layers for particular stores, such as Redis, in this package: a layer is a few lines of the caller's
  code, shown in the README.
- No change that breaks code written for version 3.
