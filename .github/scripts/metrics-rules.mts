// The health metrics of the project and their ratchet. .github/metrics.json holds a bar for
// each metric. A metric may hold its bar or do better, never worse. When it does better, the
// bar moves to the new value.
//
// A metric that gets worse fails the check, except the ones that measure time: how long a
// run waits for runners depends on GitHub and on the other runs of the account, not on the
// code, so those only warn. A metric that cannot be measured, because a service did not
// answer, warns too.
//
// Two numbers do not ratchet. Coverage has a floor for each kind: statements, branches,
// functions and lines. The check fails below it, and above it coverage may fall freely, with
// nothing to record (coverageAgainstFloor below). The size of the package may grow up to a
// ceiling, 125 percent of the median size of comparable packages (sizeCeiling and packageSize
// below). The number of tests is not measured: fewer tests that cover the same are fine.

/** The metrics that the check measures and compares with their bars. */
export const NAMES = [
  'lintFindings',
  'vulnerabilities',
  'scorecard',
  'releaseMinutes',
] as const;

export type MetricName = (typeof NAMES)[number];

interface Rule {
  readonly better: 'higher' | 'lower';
  readonly worse: 'fails' | 'warns';
}

/** For each metric: which way is better, and whether worse fails the check or warns. */
export const METRICS: Readonly<Record<MetricName, Rule>> = {
  lintFindings: { better: 'lower', worse: 'fails' },
  vulnerabilities: { better: 'lower', worse: 'fails' },
  scorecard: { better: 'higher', worse: 'fails' },
  releaseMinutes: { better: 'lower', worse: 'warns' },
};

/** A number for each metric. */
export type Values = Readonly<Record<MetricName, number>>;

/** What was measured. A metric that is not here could not be measured. */
export type Measured = Readonly<
  Partial<Record<MetricName, number | undefined>>
>;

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

/** The bars after each metric that did better moved its bar to its new value. */
export function raised(bars: Values, measured: Measured): Values {
  const next: Record<MetricName, number> = { ...bars };
  for (const finding of compare(bars, measured)) {
    if (finding.verdict === 'better' && finding.value !== undefined) {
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
  if (verdict === 'better') {
    return `${said}, better than the bar of ${String(bar)}. Run \`npm run metrics -- --write\` to move the bar.`;
  }
  return verdict === 'worse'
    ? `${said}, worse than the bar of ${String(bar)}.`
    : `${said}, at the bar.`;
}

/** The kinds of coverage, in the order the report shows them. */
export const COVERAGE_KINDS = [
  'statements',
  'branches',
  'functions',
  'lines',
] as const;

export type CoverageKind = (typeof COVERAGE_KINDS)[number];

/** The percent of each kind that the tests run. */
export type Coverage = Readonly<Record<CoverageKind, number>>;

export interface CoverageFinding {
  readonly kind: CoverageKind;
  readonly floor: number;
  readonly value: number;
  /** True when the kind is below the floor, which fails the check. */
  readonly fails: boolean;
}

/**
 * Each kind of coverage against the floor. Only a kind below the floor fails: above it coverage
 * may fall from one change to the next.
 */
export function coverageAgainstFloor(
  floor: number,
  coverage: Coverage,
): readonly CoverageFinding[] {
  return COVERAGE_KINDS.map(kind => {
    const value = coverage[kind];
    return { kind, floor, value, fails: value < floor };
  });
}

/** One line for a kind of coverage, as the report of the check shows it. */
export function describeCoverage(finding: CoverageFinding): string {
  const { kind, floor, value, fails } = finding;
  const said = `Coverage of ${kind}: ${String(value)}`;
  return fails
    ? `${said}, below the floor of ${String(floor)}.`
    : `${said}, at or above the floor of ${String(floor)}.`;
}

/** A published package that does the same job, measured the same way as this one. */
export interface Comparable {
  readonly name: string;
  readonly version: string;
  /** Its unpacked size on npm (dist.unpackedSize), in bytes. */
  readonly bytes: number;
  /** One line on why it compares. */
  readonly why: string;
}

/**
 * The size of what a user downloads: npm's unpacked size of the package. It may grow freely
 * up to the ceiling, 125 percent of the median of the comparable packages.
 */
export interface Size {
  /** The unpacked size of this package, as npm pack --dry-run reports it, in bytes. */
  readonly bytes: number;
  /** The most bytes the package may have: sizeCeiling of the comparable packages. */
  readonly ceiling: number;
  readonly comparables: readonly Comparable[];
}

const CEILING_PERCENT = 125;
const PERCENT = 100;
const RECORD = 'Run `npm run metrics -- --write` to record it.';

/** The middle number, or the mean of the two middle ones of an even count. 0 for no number. */
export function median(numbers: readonly number[]): number {
  const sorted = numbers.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** 125 percent of the median size of the comparable packages, in whole bytes. */
export function sizeCeiling(comparables: readonly Comparable[]): number {
  const middle = median(comparables.map(comparable => comparable.bytes));
  return Math.floor((middle * CEILING_PERCENT) / PERCENT);
}

/** What the size of the package says against the file. */
export interface PackageSize {
  /** True when the package is above its ceiling, or the file's ceiling is wrong. */
  readonly fails: boolean;
  readonly text: string;
}

/**
 * The unpacked size of the package against the ceiling the file records. Growth below the
 * ceiling passes. Only a package above it fails, and a ceiling that does not follow from the
 * comparable packages.
 */
export function packageSize(size: Size, measured: number): PackageSize {
  const ceiling = sizeCeiling(size.comparables);
  if (size.ceiling !== ceiling) {
    return {
      fails: true,
      text: `The file records a size ceiling of ${String(size.ceiling)} bytes; its comparable packages give ${String(ceiling)}. ${RECORD}`,
    };
  }
  if (measured > ceiling) {
    return {
      fails: true,
      text: `The package is ${String(measured)} bytes, above its ceiling of ${String(ceiling)}: ${String(CEILING_PERCENT)} percent of the median of ${String(size.comparables.length)} comparable packages. Make the package smaller.`,
    };
  }
  const under = `The package is ${String(measured)} bytes, under its ceiling of ${String(ceiling)}`;
  if (measured === size.bytes) {
    return { fails: false, text: `${under}, as the file records.` };
  }
  return {
    fails: false,
    text: `${under}; the file records ${String(size.bytes)}. ${RECORD}`,
  };
}

/** Minutes from `from` to `to`, two ISO times, to one decimal. */
export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 6000) / 10;
}

/** A step of a release run: its name, and when it started. */
export interface Step {
  readonly name: string;
  readonly started: string;
}

// The names of the step of the shared release workflow that sends the package to npm. Until
// 2026-12-25 a step did only that, and the next one waited for npm. Since then one step does
// both. A workflow that names it another way is not measured, which warns: no other step is
// taken for it.
const PUBLISH_STEPS: ReadonlySet<string> = new Set([
  'Publish that package',
  'Publish, and wait until npm shows it',
]);

/** When a release started to send its package to npm. Undefined when none of its steps does. */
export function publishStarted(steps: readonly Step[]): string | undefined {
  return steps.find(step => PUBLISH_STEPS.has(step.name))?.started;
}
