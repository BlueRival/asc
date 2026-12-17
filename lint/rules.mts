// The lint rules of our own, for what the linter has no rule for. `.oxlintrc.json` loads
// this file as the plugin "asc". Each rule visits the syntax tree of one file.
// test/lint/rules.test.mts runs each rule on small pieces of code.

import type { RuleTester } from 'oxlint/plugins-dev';

// The linter gives the type of a rule only through its rule tester.
type Rule = Parameters<RuleTester['run']>[1];

const UNKNOWN =
  'unknown switches the type check off. Parse the value with a schema.';
const SCRIPT_NOT_STRICT = "A script starts with 'use strict'.";
const MODULE_STRICT = "A module is always strict. Remove 'use strict'.";
const RECURSION =
  'This function calls itself. Use a loop or an explicit stack.';

// `unknown` as a type. The linter has rules for `any`, for a type assertion and for `!`.
const noUnknown: Rule = {
  create: context => ({
    TSUnknownKeyword(node) {
      context.report({ node, message: UNKNOWN });
    },
  }),
};

// An underscore between two other characters.
const INNER_UNDERSCORE = /[^_]_+[^_]/u;

// A constant is written in capitals with underscores: MAX_WORKER_COUNT.
function isCamelCase(name: string): boolean {
  return !INNER_UNDERSCORE.test(name) || name === name.toUpperCase();
}

// A name this code gives to a thing is in camel case. A property that is only read, as in
// `event.pull_request`, is a name other code chose, and is not checked.
const camelcase: Rule = {
  create: context => ({
    Identifier(node) {
      const { parent } = node;
      const isPropertyRead =
        parent.type === 'MemberExpression' &&
        parent.property.start === node.start;
      if (!isPropertyRead && !isCamelCase(node.name)) {
        const message = `The name '${node.name}' is not in camel case.`;
        context.report({ node, message });
      }
    },
  }),
};

// A file that Node.js runs as a script, where strict mode has to be asked for.
const SCRIPT_FILE = /\.c?js$/u;

// A script starts with 'use strict'. A module is strict already, and does not say so.
const strict: Rule = {
  create: context => ({
    Program(node) {
      const isScript = SCRIPT_FILE.test(context.filename);
      const [first] = node.body;
      const directive =
        first?.type === 'ExpressionStatement' &&
        first.directive === 'use strict'
          ? first
          : undefined;
      if (isScript && directive === undefined) {
        context.report({ node, message: SCRIPT_NOT_STRICT });
      }
      if (!isScript && directive !== undefined) {
        context.report({ node: directive, message: MODULE_STRICT });
      }
    },
  }),
};

// What a rule gives the linter: one function for each kind of syntax node it visits.
type Visitor = ReturnType<NonNullable<Rule['create']>>;

interface FunctionNames {
  /** The names of the functions the visitor is in, outermost first. */
  readonly inside: readonly (string | undefined)[];
  /** Keeps `inside` up to date while the linter walks the file. */
  readonly visitor: Visitor;
}

// A function is known by the name it is declared with, or by the name of the variable it is
// assigned to. A function with neither has no name to call itself by.
function trackFunctionNames(): FunctionNames {
  const inside: (string | undefined)[] = [];
  const assignedNames = new Map<number, string>();
  const leave = (): void => {
    inside.pop();
  };
  const visitor: Visitor = {
    VariableDeclarator(node) {
      if (node.id.type === 'Identifier' && node.init !== null) {
        assignedNames.set(node.init.start, node.id.name);
      }
    },
    FunctionDeclaration(node) {
      inside.push(node.id?.name);
    },
    'FunctionDeclaration:exit': leave,
    FunctionExpression(node) {
      inside.push(node.id?.name ?? assignedNames.get(node.start));
    },
    'FunctionExpression:exit': leave,
    ArrowFunctionExpression(node) {
      inside.push(assignedNames.get(node.start));
    },
    'ArrowFunctionExpression:exit': leave,
  };
  return { inside, visitor };
}

// A function that calls itself by its own name. Calls through `this` are not followed.
const noRecursion: Rule = {
  create: context => {
    const { inside, visitor } = trackFunctionNames();
    return {
      ...visitor,
      CallExpression(node) {
        const { callee } = node;
        if (callee.type === 'Identifier' && inside.includes(callee.name)) {
          context.report({ node, message: RECURSION });
        }
      },
    };
  },
};

// Cognitive complexity, the measure of SonarSource, says how hard a function is to follow.
// - 1 for each if, else if, else, switch, loop, catch, ternary, run of one logical operator,
//   and break or continue with a label.
// - An if, a switch, a loop, a catch and a ternary add 1 more for each of those five that
//   they are in. An else if is no deeper than its if.
// - A function inside another is counted on its own.
const COGNITIVE_LIMIT = 10;

// With the if, the kinds of syntax that add 1 more for each of them that they are in.
const NESTING_KINDS = [
  'SwitchStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'CatchClause',
  'ConditionalExpression',
];

// The count of one function while the linter is in it. Only `Counts` changes it.
interface Count {
  score: number;
  depth: number;
}

// The counts of the functions the linter is in, innermost last. Code outside every function
// is not counted.
class Counts {
  readonly #counts: Count[] = [];

  startFunction(): void {
    this.#counts.push({ score: 0, depth: 0 });
  }

  /** Ends the innermost function and gives its score. */
  endFunction(): number {
    return this.#counts.pop()?.score ?? 0;
  }

  /** Adds to the score of the innermost function. */
  add(score: number): void {
    const count = this.#counts.at(-1);
    if (count !== undefined) {
      count.score += score;
    }
  }

  /** Goes into a kind of syntax that nests: 1, and 1 for each such one around it. */
  nest(): void {
    const count = this.#counts.at(-1);
    if (count !== undefined) {
      count.score += 1 + count.depth;
      count.depth += 1;
    }
  }

  /** Leaves what `nest` went into. */
  unnest(): void {
    const count = this.#counts.at(-1);
    if (count !== undefined) {
      count.depth -= 1;
    }
  }
}

function nestingHandlers(counts: Counts): Visitor {
  const enter = (): void => {
    counts.nest();
  };
  const leave = (): void => {
    counts.unnest();
  };
  return Object.fromEntries(
    NESTING_KINDS.flatMap((kind): [string, () => void][] => [
      [kind, enter],
      [`${kind}:exit`, leave],
    ]),
  );
}

// An else if is the if that another if has as its else. It adds 1 and does not nest.
function ifHandlers(counts: Counts): Visitor {
  const elseIfs = new Set<number>();
  return {
    IfStatement(node) {
      const { alternate } = node;
      if (elseIfs.has(node.start)) {
        counts.add(1);
      } else {
        counts.nest();
      }
      if (alternate?.type === 'IfStatement') {
        elseIfs.add(alternate.start);
      } else if (alternate !== null) {
        counts.add(1);
      }
    },
    'IfStatement:exit'(node) {
      if (!elseIfs.has(node.start)) {
        counts.unnest();
      }
    },
  };
}

// A run of one logical operator adds 1 where it starts: `a && b && c` adds 1, and
// `a && b || c` adds 2. A break or a continue adds 1 when it has a label.
function flatHandlers(counts: Counts): Visitor {
  return {
    LogicalExpression(node) {
      const { parent } = node;
      const continuesRun =
        parent.type === 'LogicalExpression' &&
        parent.operator === node.operator;
      if (!continuesRun) {
        counts.add(1);
      }
    },
    BreakStatement(node) {
      if (node.label !== null) {
        counts.add(1);
      }
    },
    ContinueStatement(node) {
      if (node.label !== null) {
        counts.add(1);
      }
    },
  };
}

// What a rule is given for one file.
type Context = Parameters<NonNullable<Rule['create']>>[0];

// What a report points at.
type Reported = NonNullable<Parameters<Context['report']>[0]['node']>;

const cognitiveComplexity: Rule = {
  create: context => {
    const counts = new Counts();
    const start = (): void => {
      counts.startFunction();
    };
    const end = (node: Reported): void => {
      const score = counts.endFunction();
      if (score > COGNITIVE_LIMIT) {
        const message = `This function has a cognitive complexity of ${String(score)}, over ${String(COGNITIVE_LIMIT)}. Split it into smaller functions.`;
        context.report({ node, message });
      }
    };
    return {
      ...nestingHandlers(counts),
      ...ifHandlers(counts),
      ...flatHandlers(counts),
      FunctionDeclaration: start,
      'FunctionDeclaration:exit': end,
      FunctionExpression: start,
      'FunctionExpression:exit': end,
      ArrowFunctionExpression: start,
      'ArrowFunctionExpression:exit': end,
    };
  },
};

export default {
  meta: { name: 'asc' },
  rules: {
    camelcase,
    'cognitive-complexity': cognitiveComplexity,
    'no-recursion': noRecursion,
    'no-unknown': noUnknown,
    strict,
  },
};
