// The health metrics of the project and their ratchet. .github/metrics.json holds a bar for
// each metric. A metric may hold its bar or do better, never worse. When it does better, the
// bar moves to the new value.
//
// A metric that gets worse fails the check, except the ones that measure time: how long a
// run waits for runners depends on GitHub and on the other runs of the account, not on the
// code, so those only warn. A metric that cannot be measured, because a service did not
// answer, warns too.
//
// A metric that is recorded only is not held yet: a change neither fails nor warns, and
// --write records its new value, whichever way it moved.

/** The metrics that the check measures and compares with their bars. */
export const NAMES = [
  'statementCoverage',
  'branchCoverage',
  'functionCoverage',
  'lineCoverage',
  'testsPerStatement',
  'lintFindings',
  'vulnerabilities',
  'scorecard',
  'bestPracticesLevel',
  'mergeToPublishedMinutes',
  'packageBytes',
] as const;

export type MetricName = (typeof NAMES)[number];

interface Rule {
  readonly better: 'higher' | 'lower';
  readonly worse: 'fails' | 'warns' | 'recorded';
}

/** For each metric: which way is better, and whether worse fails the check or warns. */
export const METRICS: Readonly<Record<MetricName, Rule>> = {
  statementCoverage: { better: 'higher', worse: 'fails' },
  branchCoverage: { better: 'higher', worse: 'fails' },
  functionCoverage: { better: 'higher', worse: 'fails' },
  lineCoverage: { better: 'higher', worse: 'fails' },
  testsPerStatement: { better: 'lower', worse: 'fails' },
  lintFindings: { better: 'lower', worse: 'fails' },
  vulnerabilities: { better: 'lower', worse: 'fails' },
  scorecard: { better: 'higher', worse: 'fails' },
  bestPracticesLevel: { better: 'higher', worse: 'fails' },
  mergeToPublishedMinutes: { better: 'lower', worse: 'warns' },
  // Held from the first release that is feature complete.
  packageBytes: { better: 'lower', worse: 'recorded' },
};

/** A number for each metric. */
export type Values = Readonly<Record<MetricName, number>>;

/** What was measured. A metric that is not here could not be measured. */
export type Measured = Readonly<
  Partial<Record<MetricName, number | undefined>>
>;

/** The levels of the OpenSSF Best Practices badge, from the lowest. */
export const LEVELS = [
  'none',
  'in_progress',
  'passing',
  'silver',
  'gold',
] as const;

export type Level = (typeof LEVELS)[number];

export interface Finding {
  readonly name: MetricName;
  readonly bar: number;
  /** undefined when the metric could not be measured. */
  readonly value: number | undefined;
  readonly verdict: 'worse' | 'same' | 'better' | 'unmeasured';
  /** True when the finding fails the check. */
  readonly fails: boolean;
}

// Whether `value` is worse, the same as or better than `bar`, for a metric.
function verdictOf(
  name: MetricName,
  bar: number,
  value: number,
): 'worse' | 'same' | 'better' {
  if (value === bar) {
    return 'same';
  }
  const higher = value > bar;
  return higher === (METRICS[name].better === 'higher') ? 'better' : 'worse';
}

/** Each metric against its bar, in the order of METRICS. */
export function compare(bars: Values, measured: Measured): readonly Finding[] {
  return NAMES.map(name => {
    const bar = bars[name];
    const value = measured[name];
    if (value === undefined) {
      return { name, bar, value, verdict: 'unmeasured', fails: false };
    }
    const verdict = verdictOf(name, bar, value);
    const fails = verdict === 'worse' && METRICS[name].worse === 'fails';
    return { name, bar, value, verdict, fails };
  });
}

// Whether --write moves the bar of a finding to its value.
function moves(finding: Finding): boolean {
  return METRICS[finding.name].worse === 'recorded'
    ? finding.verdict !== 'same'
    : finding.verdict === 'better';
}

/**
 * The bars after each metric that did better moved its bar to its new value, and each metric
 * that is recorded only took its new value.
 */
export function raised(bars: Values, measured: Measured): Values {
  const next: Record<MetricName, number> = { ...bars };
  for (const finding of compare(bars, measured)) {
    if (moves(finding) && finding.value !== undefined) {
      next[finding.name] = finding.value;
    }
  }
  return next;
}

/** How the report of the check marks a finding. */
export function levelOf(finding: Finding): 'error' | 'warning' | 'notice' {
  if (finding.fails) {
    return 'error';
  }
  if (
    METRICS[finding.name].worse === 'recorded' &&
    finding.verdict !== 'unmeasured'
  ) {
    return 'notice';
  }
  return finding.verdict === 'worse' || finding.verdict === 'unmeasured'
    ? 'warning'
    : 'notice';
}

/** One line for a finding, as the report of the check shows it. */
export function describeFinding(finding: Finding): string {
  const { name, bar, value, verdict } = finding;
  if (value === undefined) {
    return `${name}: not measured. The bar is ${String(bar)}.`;
  }
  const said = `${name}: ${String(value)}`;
  if (METRICS[name].worse === 'recorded' && verdict !== 'same') {
    return `${said}, recorded only: the file holds ${String(bar)}. Run \`npm run metrics -- --write\` to record it.`;
  }
  if (verdict === 'better') {
    return `${said}, better than the bar of ${String(bar)}. Run \`npm run metrics -- --write\` to move the bar.`;
  }
  return verdict === 'worse'
    ? `${said}, worse than the bar of ${String(bar)}.`
    : `${said}, at the bar.`;
}

/** A test file in the json report of vitest: its path, and a result for each of its tests. */
export interface TestFile {
  readonly name: string;
  readonly assertionResults: readonly { readonly status: string }[];
}

/** The number of tests in the files under `folder`, an absolute path. */
export function testsUnder(files: readonly TestFile[], folder: string): number {
  return files
    .filter(file => file.name.startsWith(`${folder}/`))
    .reduce((sum, file) => sum + file.assertionResults.length, 0);
}

/** The tests for each statement of the source, to two decimals. */
export function testsPerStatement(tests: number, statements: number): number {
  return Math.round((tests / statements) * 100) / 100;
}

/** Minutes from `from` to `to`, two ISO times, to one decimal. */
export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 6000) / 10;
}
