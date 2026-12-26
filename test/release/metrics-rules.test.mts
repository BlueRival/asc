import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  compare,
  describeFinding,
  levelOf,
  median,
  minutesBetween,
  packageSize,
  publishStarted,
  raised,
  sizeCeiling,
  testsPerStatement,
  testsUnder,
  type Values,
} from '../../.github/scripts/metrics-rules.mts';

const bars: Values = {
  statementCoverage: 100,
  branchCoverage: 100,
  functionCoverage: 100,
  lineCoverage: 100,
  testsPerStatement: 2.32,
  lintFindings: 0,
  vulnerabilities: 0,
  scorecard: 8.7,
  releaseMinutes: 3,
};

const finding = (measured: Parameters<typeof compare>[1], name: string) =>
  compare(bars, measured).find(each => each.name === name);

describe('compare', () => {
  it('fails a metric where higher is better when it drops', () => {
    assert.deepEqual(finding({ branchCoverage: 98.75 }, 'branchCoverage'), {
      name: 'branchCoverage',
      bar: 100,
      value: 98.75,
      verdict: 'worse',
      fails: true,
    });
  });

  it('fails a metric where lower is better when it rises', () => {
    const found =
      finding({ vulnerabilities: 1 }, 'vulnerabilities') ?? assert.fail();
    assert.equal(found.verdict, 'worse');
    assert.equal(found.fails, true);
  });

  it('only warns when a time gets worse', () => {
    const found =
      finding({ releaseMinutes: 9 }, 'releaseMinutes') ?? assert.fail();
    assert.equal(found.verdict, 'worse');
    assert.equal(found.fails, false);
  });

  it('calls a lower value better where lower is better', () => {
    assert.equal(
      finding({ testsPerStatement: 2.1 }, 'testsPerStatement')?.verdict,
      'better',
    );
  });

  it('passes a metric at its bar', () => {
    assert.equal(finding({ scorecard: 8.7 }, 'scorecard')?.verdict, 'same');
  });

  it('marks a metric it could not measure, and does not fail it', () => {
    assert.deepEqual(finding({}, 'scorecard'), {
      name: 'scorecard',
      bar: 8.7,
      value: undefined,
      verdict: 'unmeasured',
      fails: false,
    });
  });
});

describe('raised', () => {
  it('moves only the bars of the metrics that did better', () => {
    assert.deepEqual(
      raised(bars, {
        scorecard: 9.1,
        vulnerabilities: 2,
        testsPerStatement: 2,
      }),
      { ...bars, scorecard: 9.1, testsPerStatement: 2 },
    );
  });
});

const level = (measured: Parameters<typeof compare>[1], name: string) =>
  levelOf(finding(measured, name) ?? assert.fail());

describe('levelOf', () => {
  it('marks a failure as an error, a worse time or a gap as a warning, the rest as a notice', () => {
    assert.equal(level({ vulnerabilities: 1 }, 'vulnerabilities'), 'error');
    assert.equal(level({ releaseMinutes: 9 }, 'releaseMinutes'), 'warning');
    assert.equal(level({}, 'scorecard'), 'warning');
    assert.equal(level({ scorecard: 8.7 }, 'scorecard'), 'notice');
    assert.equal(level({ scorecard: 9 }, 'scorecard'), 'notice');
  });
});

describe('describeFinding', () => {
  it('says how to move a bar that can move', () => {
    const [better] = compare(bars, { statementCoverage: 100.5 });
    assert.equal(
      describeFinding(better ?? assert.fail()),
      'statementCoverage: 100.5, better than the bar of 100. Run `npm run metrics -- --write` to move the bar.',
    );
  });

  it('names the bar of a metric that got worse, or was not measured', () => {
    const [worse, unmeasured] = compare(bars, { statementCoverage: 99 });
    assert.equal(
      describeFinding(worse ?? assert.fail()),
      'statementCoverage: 99, worse than the bar of 100.',
    );
    assert.equal(
      describeFinding(unmeasured ?? assert.fail()),
      'branchCoverage: not measured. The bar is 100.',
    );
  });
});

describe('testsPerStatement and minutesBetween', () => {
  it('round to two decimals and to one decimal', () => {
    assert.equal(testsPerStatement(365, 157), 2.32);
    assert.equal(
      minutesBetween('2026-12-19T23:48:10Z', '2026-12-19T23:50:58.307Z'),
      2.8,
    );
  });
});

const passed = { status: 'passed' };

describe('testsUnder', () => {
  it('counts the tests of the files under the folder, and no folder that only starts the same', () => {
    assert.equal(
      testsUnder(
        [
          {
            name: '/repo/test/unit/a.test.mts',
            assertionResults: [passed, passed],
          },
          {
            name: '/repo/test/unit/deep/b.test.mts',
            assertionResults: [passed],
          },
          {
            name: '/repo/test/unit-other/c.test.mts',
            assertionResults: [passed],
          },
          { name: '/repo/test/release/d.test.mts', assertionResults: [passed] },
        ],
        '/repo/test/unit',
      ),
      3,
    );
  });
});

const comparable = (bytes: number) => ({
  name: `p${String(bytes)}`,
  version: '1.0.0',
  bytes,
  why: 'does the same job',
});

const COMPARABLES = [comparable(1000), comparable(3000), comparable(2000)];

describe('median', () => {
  it('is the middle number in order of size, whatever one slow release took', () => {
    assert.equal(median([1.7, 12.9, 1.1, 1.5, 1.6]), 1.6);
  });

  it('is the mean of the two middle numbers of an even count, and 0 for none', () => {
    assert.equal(median([4, 1, 2, 9]), 3);
    assert.equal(median([]), 0);
  });
});

const step = (name: string, started: string) => ({ name, started });

describe('publishStarted', () => {
  it('is the start of the step that publishes, when the release has a step that only publishes', () => {
    const steps = [
      step('Build provenance', '2026-12-26T19:33:23Z'),
      step('Publish that package', '2026-12-26T19:33:42Z'),
      step('npm shows the version', '2026-12-26T19:33:48Z'),
    ];
    assert.equal(publishStarted(steps), '2026-12-26T19:33:42Z');
  });

  it('is the start of the step that publishes and waits for npm, when the release has that one', () => {
    const steps = [
      step('Build provenance', '2026-12-26T19:46:53Z'),
      step('Publish, and wait until npm shows it', '2026-12-26T19:47:11Z'),
      step('Create the release', '2026-12-26T19:50:45Z'),
    ];
    assert.equal(publishStarted(steps), '2026-12-26T19:47:11Z');
  });

  it('is undefined when no step publishes, so nothing else is taken for the release', () => {
    assert.equal(
      publishStarted([step('Create the release', '2026-12-26T19:50:45Z')]),
      undefined,
    );
    assert.equal(publishStarted([]), undefined);
  });
});

describe('sizeCeiling', () => {
  it('is 125 percent of the median of an odd count, in whole bytes', () => {
    assert.equal(sizeCeiling(COMPARABLES), 2500);
  });

  it('takes the mean of the two middle sizes of an even count, rounded down', () => {
    assert.equal(
      sizeCeiling([
        comparable(1000),
        comparable(2001),
        comparable(4000),
        comparable(9000),
      ]),
      3750,
    );
  });
});

describe('packageSize', () => {
  const size = { bytes: 2400, ceiling: 2500, comparables: COMPARABLES };

  it('fails a package above the ceiling, with both sizes', () => {
    assert.deepEqual(packageSize(size, 2501), {
      fails: true,
      text: 'The package is 2501 bytes, above its ceiling of 2500: 125 percent of the median of 3 comparable packages. Make the package smaller.',
    });
  });

  it('passes growth below the ceiling, and says how to record it', () => {
    assert.deepEqual(packageSize(size, 2450), {
      fails: false,
      text: 'The package is 2450 bytes, under its ceiling of 2500; the file records 2400. Run `npm run metrics -- --write` to record it.',
    });
  });

  it('passes a package at the ceiling, of the recorded size', () => {
    assert.deepEqual(packageSize({ ...size, bytes: 2500 }, 2500), {
      fails: false,
      text: 'The package is 2500 bytes, under its ceiling of 2500, as the file records.',
    });
  });

  it('fails a recorded ceiling that its comparable packages do not give', () => {
    assert.deepEqual(packageSize({ ...size, ceiling: 9000 }, 2400), {
      fails: true,
      text: 'The file records a size ceiling of 9000 bytes; its comparable packages give 2500. Run `npm run metrics -- --write` to record it.',
    });
  });
});
