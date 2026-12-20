# Fix a bug

1. Reproduce the report with the shortest program, on the versions it names.
2. Write a test in `test/unit` that fails the same way, before any fix. A bug that needs real processes or a shared
   layer gets its test in `test/real`.
3. Find the first wrong decision in the code, and fix it there. Do not add a special case where the fault only
   shows.
4. When the bug comes from a kind of input, add that kind to the generators in `test/unit/properties.test.ts`.
5. Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:real`.
6. Open the pull request with scope `revision`, and a change log item that starts with `Fixed:`.
