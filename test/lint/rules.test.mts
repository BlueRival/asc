// The lint rules of our own, each run on small pieces of code by the rule tester of the
// linter.

import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';
import plugin from '../../lint/rules.mts';

// The rule tester takes a function that returns nothing; the one of vitest returns a suite.
RuleTester.describe = (text, run) => {
  describe(text, run);
};
RuleTester.it = it;

const tester = new RuleTester();
const { rules } = plugin;

tester.run('no-unknown', rules['no-unknown'], {
  valid: [
    { code: 'const text: string = value;', filename: 'file.ts' },
    { code: "// unknown\nconst text = 'unknown';", filename: 'file.ts' },
  ],
  invalid: [
    {
      code: 'function read(value: unknown): void {}',
      filename: 'file.ts',
      errors: [
        {
          message:
            'unknown switches the type check off. Parse the value with a schema.',
          line: 1,
        },
      ],
    },
    {
      code: 'const list: readonly unknown[] = [];',
      filename: 'file.ts',
      errors: 1,
    },
  ],
});

tester.run('camelcase', rules.camelcase, {
  valid: [
    'const workerCount = 1;',
    'const MAX_WORKER_COUNT = 1024;',
    'const _hidden = 1; const trailing_ = 2;',
    // A name that other code chose is read as it is.
    'const state = event.pull_request.head_ref;',
    "const quoted = { 'pull_request': 1 };",
  ],
  invalid: [
    {
      code: 'const worker_count = 1;',
      errors: [{ message: "The name 'worker_count' is not in camel case." }],
    },
    { code: 'function start_workers() {}', errors: 1 },
    { code: 'const { worker_count } = config;', errors: 2 },
    { code: 'const config = { worker_count: 1 };', errors: 1 },
    { code: 'const Max_count = 1;', errors: 1 },
  ],
});

tester.run('strict', rules.strict, {
  valid: [
    { code: "'use strict';\nconst a = 1;", filename: 'script.js' },
    { code: "'use strict';\nconst a = 1;", filename: 'script.cjs' },
    { code: 'export const a = 1;', filename: 'module.ts' },
    { code: 'export const a = 1;', filename: 'module.mjs' },
  ],
  invalid: [
    {
      code: 'const a = 1;',
      filename: 'script.js',
      errors: [{ message: "A script starts with 'use strict'.", line: 1 }],
    },
    { code: '', filename: 'script.js', errors: 1 },
    {
      code: "const a = 1;\n'use strict';",
      filename: 'script.js',
      errors: 1,
    },
    {
      code: "'use strict';\nexport const a = 1;",
      filename: 'module.ts',
      errors: [
        { message: "A module is always strict. Remove 'use strict'.", line: 1 },
      ],
    },
  ],
});

tester.run('no-recursion', rules['no-recursion'], {
  valid: [
    'function outer() { return inner(); } function inner() { return 1; }',
    'const walk = nodes => nodes.map(node => node.id);',
    // The same name in another function is another function.
    'function first() { return 1; } function second() { return first(); }',
    'function count(list) { return list.count(); }',
  ],
  invalid: [
    {
      code: 'function walk(node) { return node.children.map(child => walk(child)); }',
      errors: [
        {
          message:
            'This function calls itself. Use a loop or an explicit stack.',
        },
      ],
    },
    { code: 'const walk = node => (node ? walk(node.next) : 0);', errors: 1 },
    {
      code: 'const walk = function (node) { return walk(node.next); };',
      errors: 1,
    },
  ],
});

// Four ifs, each inside the one before, score 1 + 2 + 3 + 4 = 10, which is the limit.
const fourIfs = (innerTest: string, rest = ''): string =>
  `{ if (a) { if (b) { if (c) { if (${innerTest}) { g(); } } } } ${rest} }`;
const fourDeep = (innerTest: string, rest = ''): string =>
  `function f(a, b, c, d, e) ${fourIfs(innerTest, rest)}`;
// Three ifs score 1 + 2 + 3 = 6. `inner` is inside all three.
const threeDeep = (inner: string): string =>
  `function f(a, b, c) { if (a) { if (b) { if (c) { ${inner} } } } }`;
const tooComplex = (score: number): string =>
  `This function has a cognitive complexity of ${String(score)}, over 10. Split it into smaller functions.`;

tester.run('cognitive-complexity', rules['cognitive-complexity'], {
  valid: [
    'function f() { return 1; }',
    fourDeep('d'),
    // Code outside every function is not counted.
    `if (a) ${fourIfs('d && e')}`,
    // A function inside another is counted on its own, from a depth of 0.
    fourDeep('d', `const inner = () => ${fourIfs('d')};`),
    threeDeep(`const inner = () => ${fourIfs('d')};`),
    // An else if is no deeper than its if: 1 for the if and 1 for each of 9 else ifs.
    `function f(a) { if (a === 0) {} ${'else if (a === 1) {} '.repeat(9)} }`,
    // A loop inside the three ifs adds 4. A break or a continue without a label adds 0.
    threeDeep('for (;;) { break; }'),
    threeDeep('while (a) { continue; }'),
  ],
  invalid: [
    { code: fourDeep('d && e'), errors: [{ message: tooComplex(11) }] },
    {
      code: `const f = (a, b, c, d, e) => ${fourIfs('d && e')};`,
      errors: [{ message: tooComplex(11) }],
    },
    {
      code: `class C { m(a, b, c, d, e) ${fourIfs('d && e')} }`,
      errors: [{ message: tooComplex(11) }],
    },
    // A run of one operator adds 1. A second operator starts a second run.
    { code: fourDeep('d && e && a'), errors: [{ message: tooComplex(11) }] },
    { code: fourDeep('d && e || a'), errors: [{ message: tooComplex(12) }] },
    {
      code: fourDeep('d', 'return e ?? a;'),
      errors: [{ message: tooComplex(11) }],
    },
    // An else adds 1. So does the 10th else if.
    {
      code: fourDeep('d', 'if (e) {} else {}'),
      errors: [{ message: tooComplex(12) }],
    },
    {
      code: `function f(a) { if (a === 0) {} ${'else if (a === 1) {} '.repeat(10)} }`,
      errors: [{ message: tooComplex(11) }],
    },
    // What is inside an else if is one deeper than the if: 1 + 1 + 2 for the ternary.
    {
      code: fourDeep('d', 'if (e) {} else if (a) { return b ? 1 : 2; }'),
      errors: [{ message: tooComplex(14) }],
    },
    {
      code: fourDeep('d', 'return e ? 1 : 2;'),
      errors: [{ message: tooComplex(11) }],
    },
    {
      code: fourDeep('d', 'for (const x of e) { while (x) {} }'),
      errors: [{ message: tooComplex(13) }],
    },
    {
      code: fourDeep('d', 'try { g(); } catch { switch (e) { default: } }'),
      errors: [{ message: tooComplex(13) }],
    },
    {
      code: fourDeep('d', 'do { for (const k in e) { continue; } } while (a);'),
      errors: [{ message: tooComplex(13) }],
    },
    // A break or a continue with a label adds 1.
    {
      code: fourDeep('d', 'outer: for (;;) { for (;;) { break outer; } }'),
      errors: [{ message: tooComplex(14) }],
    },
    {
      code: fourDeep('d', 'outer: for (;;) { for (;;) { continue outer; } }'),
      errors: [{ message: tooComplex(14) }],
    },
    // After a function inside it, the outer function is as deep as it was: 6 + 4 + 5.
    {
      code: threeDeep('const inner = () => {}; for (;;) { if (a) {} }'),
      errors: [{ message: tooComplex(15) }],
    },
  ],
});
