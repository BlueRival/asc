import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  compare,
  describeFinding,
  levelOf,
  minutesBetween,
  raised,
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
  bestPracticesLevel: 0,
  mergeToPublishedMinutes: 3,
  packageBytes: 54_121,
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
      finding({ mergeToPublishedMinutes: 9 }, 'mergeToPublishedMinutes') ??
      assert.fail();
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

  it('never fails a metric that is recorded only, either way', () => {
    assert.equal(
      finding({ packageBytes: 90_000 }, 'packageBytes')?.fails,
      false,
    );
    assert.equal(finding({ packageBytes: 1000 }, 'packageBytes')?.fails, false);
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

  it('moves the value of a metric that is recorded only, either way', () => {
    assert.deepEqual(raised(bars, { packageBytes: 90_000 }), {
      ...bars,
      packageBytes: 90_000,
    });
    assert.deepEqual(raised(bars, { packageBytes: 1000 }), {
      ...bars,
      packageBytes: 1000,
    });
  });
});

const level = (measured: Parameters<typeof compare>[1], name: string) =>
  levelOf(finding(measured, name) ?? assert.fail());

describe('levelOf', () => {
  it('marks a failure as an error, a worse time or a gap as a warning, the rest as a notice', () => {
    assert.equal(level({ vulnerabilities: 1 }, 'vulnerabilities'), 'error');
    assert.equal(
      level({ mergeToPublishedMinutes: 9 }, 'mergeToPublishedMinutes'),
      'warning',
    );
    assert.equal(level({}, 'scorecard'), 'warning');
    assert.equal(level({ scorecard: 8.7 }, 'scorecard'), 'notice');
    assert.equal(level({ scorecard: 9 }, 'scorecard'), 'notice');
    assert.equal(level({ packageBytes: 90_000 }, 'packageBytes'), 'notice');
    assert.equal(level({}, 'packageBytes'), 'warning');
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

  it('says that a metric that is recorded only changed, and how to record it', () => {
    const recorded = finding({ packageBytes: 90_000 }, 'packageBytes');
    assert.equal(
      describeFinding(recorded ?? assert.fail()),
      'packageBytes: 90000, recorded only: the file holds 54121. Run `npm run metrics -- --write` to record it.',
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
