# Assurance case

This page argues why ASC meets its security requirements. It covers the threat model, the trust boundaries, the secure
design principles ASC applies, and how it counters common weaknesses. `docs/architecture.md` describes the parts named
here.

## Security requirements

1. A get never returns a value that the caller's `validate` rejected, when the config has `validate`.
2. A failure in one cache layer never fails a get; only the origin can.
3. ASC never sends, stores or logs data anywhere except through the layers the caller passes it.
4. The published package holds only the code built from this repository by its release workflow.

## Threat model

ASC is a library inside the caller's process. It has no network, file or process access of its own. The threats it
considers:

- A cache layer that returns wrong, stale or hostile data: a shared cache such as Redis that someone else can write
  to.
- A layer that throws, hangs or returns a promise that rejects.
- Keys or values with unusual shapes: cyclic objects, functions, symbols, very large values.
- A change to the published package that did not come from a reviewed pull request: a stolen token, a tampered build,
  a hostile dependency.

Out of scope: an attacker who can already run code in the caller's process, and the security of the caller's own
layers and origin.

## Trust boundaries

1. **The caller's config.** It is validated when `ASC` is constructed: each option's type and range. A config that is
   not valid throws, so ASC never runs with one.
2. **Data from a layer.** Every value from a cache layer or the origin crosses this boundary. With `validate`, each
   value is validated before ASC returns it or copies it to another layer. Without `validate`, the caller chose to
   trust its layers, and the types say so (`TrustedConfig`).
3. **The key.** It is turned into JSON text, and a key that cannot be written as JSON throws a clear error. The layers
   always get the key itself, never the text.
4. **The release.** Only a pull request approved by an owner, or for internal work by a release manager, enters the
   release queue. Every required check passes before the merge, and only the release workflow publishes, with
   provenance.

## Secure design principles

- **Economy of mechanism:** one class, about 800 lines, no runtime dependencies.
- **Fail-safe defaults:** a layer that misbehaves is treated as a miss, not as a value. A value `validate` rejects is
  never cached in a faster layer.
- **Complete mediation:** every value from every layer goes through the same validation, on every get.
- **Least privilege:** ASC needs no permissions. CI jobs ask only for the permissions each needs, and the workflow
  token is read-only by default.
- **Open design:** the code, tests, and release process are public in this repository.

## Countering common weaknesses

- **Injection:** ASC builds no queries, commands or paths. A key reaches a layer as the caller's own value.
- **Unvalidated input:** values from layers are validated by `validate`; the config by its own validation. The code
  has lint rules that refuse the `unknown` type where a check should parse the value instead.
- **Denial of service by repeated reads:** one lookup per key at a time, so many gets of a missing key read the origin
  once.
- **Denial of service by memory use:** `memory.maxBytes` limits what the memory layer holds. It is off unless the
  caller sets it, and then a value stays until its time to live is up.
- **Unhandled rejections:** every promise ASC starts is awaited or handled. A `validate` that returns a promise is
  refused, and that promise is handled.
- **Recursion and stack exhaustion:** a lint rule of the project refuses recursion.
- **Memory safety:** ASC is TypeScript on Node.js, which is memory safe.
- **Supply chain:** no runtime dependencies; development dependencies are pinned in the lock file, watched by
  Dependabot, and checked by `npm audit` and dependency review on every pull request. Actions are pinned by commit
  SHA.

## Evidence

- Tests: unit tests, property tests (`fast-check`), and real runs of the packed package. The unit tests cover at
  least 90% of statements, branches, functions and lines, checked on every pull request.
- Static analysis: CodeQL for TypeScript and the workflows, SonarQube Cloud, oxlint with type-aware rules and zero
  warnings, and the type check.
- Score: OpenSSF Scorecard, linked from the README.
