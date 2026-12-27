import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  compare,
  coverageAgainstFloor,
  describeCoverage,
  describeFinding,
  levelOf,
  median,
  minutesBetween,
  packageSize,
  publishStarted,
  raised,
  sizeCeiling,
  type Values,
} from '../../.github/scripts/metrics-rules.mts';

const bars: Values = {
  lintFindings: 3,
  vulnerabilities: 0,
  scorecard: 8.7,
  releaseMinutes: 3,
};

const finding = (measured: Parameters<typeof compare>[1], name: string) =>
  compare(bars, measured).find(each => each.name === name);

describe('compare', () => {
  it('fails a metric where higher is better when it drops', () => {
    assert.deepEqual(finding({ scorecard: 8.5 }, 'scorecard'), {
      name: 'scorecard',
      bar: 8.7,
      value: 8.5,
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
      finding({ lintFindings: 2 }, 'lintFindings')?.verdict,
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
        lintFindings: 2,
      }),
      { ...bars, scorecard: 9.1, lintFindings: 2 },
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
    const [better] = compare(bars, { lintFindings: 2 });
    assert.equal(
      describeFinding(better ?? assert.fail()),
      'lintFindings: 2, better than the bar of 3. Run `npm run metrics -- --write` to move the bar.',
    );
  });

  it('names the bar of a metric that got worse, or was not measured', () => {
    const [worse, unmeasured] = compare(bars, { lintFindings: 4 });
    assert.equal(
      describeFinding(worse ?? assert.fail()),
      'lintFindings: 4, worse than the bar of 3.',
    );
    assert.equal(
      describeFinding(unmeasured ?? assert.fail()),
      'vulnerabilities: not measured. The bar is 0.',
    );
  });
});

describe('coverageAgainstFloor', () => {
  it('fails only a kind below the floor, and passes coverage that fell and is still at it', () => {
    const fell = { statements: 100, branches: 89.9, functions: 90, lines: 95 };
    assert.deepEqual(coverageAgainstFloor(90, fell), [
      { kind: 'statements', floor: 90, value: 100, fails: false },
      { kind: 'branches', floor: 90, value: 89.9, fails: true },
      { kind: 'functions', floor: 90, value: 90, fails: false },
      { kind: 'lines', floor: 90, value: 95, fails: false },
    ]);
  });
});

describe('describeCoverage', () => {
  it('names the floor, and asks for no record of coverage above it', () => {
    const [above, below] = coverageAgainstFloor(90, {
      statements: 95,
      branches: 89.9,
      functions: 100,
      lines: 100,
    });
    assert.equal(
      describeCoverage(above ?? assert.fail()),
      'Coverage of statements: 95, at or above the floor of 90.',
    );
    assert.equal(
      describeCoverage(below ?? assert.fail()),
      'Coverage of branches: 89.9, below the floor of 90.',
    );
  });
});

describe('minutesBetween', () => {
  it('rounds to one decimal', () => {
    assert.equal(
      minutesBetween('2026-12-19T23:48:10Z', '2026-12-19T23:50:58.307Z'),
      2.8,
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
