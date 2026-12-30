# Add a feature or change what ASC does

1. Take or open the issue, then make a branch from `main`.
2. A change to the specification of the public interface (what `new ASC(config)`, `get`, `set`, `clear`, the config
   keys, the types, or what ASC throws are documented to take, return or do) needs the explicit approval of an owner
   on the issue before any code is written. A check that refuses code which never met the specification does not
   change it: that is a fix, and `.agents/fix-bug.md` covers it.
3. Write the test first, in the file of `test/unit` that covers the part, and see it fail. The tests run ASC on the
   mocks in `test/unit/mocks.ts`, so no test waits for time to pass. Add a property to `test/unit/properties.test.ts`
   when the change takes arbitrary keys or values.
4. Change the code in `src`. The rules in `CONTRIBUTING.md`, "The code", hold: no `any`, no `unknown`, no type assertion, no `!`
   after a value, no function that calls itself, and `async` and `await` for async code.
5. A change to a public type: add a use to `test/consumer/use.cts` and `test/consumer/use.mts`, and a wrong use that
   must not compile to `test/consumer/misuse/misuse.mts`, marked `// does not compile:`.
6. A change to what a layer, a source or the memory sees across processes: extend `test/real`.
7. Update the section in README.md, and the example on the home page in `site/pages/overview/examples`. Each example
   prints exactly its `// ` lines.
8. Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:real`. Coverage is at least 90% of lines,
   branches, functions and statements.
9. Open the pull request. Scope: `minor` for a new feature, `major` when the specification changes so that code
   written to it can break. A stricter check of the same specification is a `revision`, and its change log names what
   is now refused.
10. Approve your own finished work with the label `release`, without asking anyone. A `major` change waits for an
    owner's approval on the pull request. `.agents/release.md` says who may approve what, and that nobody merges past
    a test.
