import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  type Check,
  mergeReadiness,
} from '../../.github/scripts/merge-rules.mts';

// This turn began at 18:00. A check that started at 17:00 is from an earlier turn.
const NOW = { since: '2026-12-21T18:00:00Z', rerun: false };
const RERUN = { since: '2026-12-21T18:00:00Z', rerun: true };
const THIS_TURN = '2026-12-21T18:05:00Z';
const EARLIER = '2026-12-21T17:00:00Z';

function check(
  name: string,
  bucket: string,
  startedAt = THIS_TURN,
  run = '111',
): Check {
  return {
    name,
    bucket,
    startedAt,
    link: `https://github.com/o/r/actions/runs/${run}/job/9`,
  };
}

const pass = (name: string) => check(name, 'pass');

describe('mergeReadiness', () => {
  it('is ready when every required check passed', () => {
    assert.deepEqual(
      mergeReadiness(['Test', 'Version'], [pass('Test'), pass('Version')], NOW),
      { state: 'ready' },
    );
  });

  it('waits for a required check that has not reported yet', () => {
    assert.deepEqual(
      mergeReadiness(['Test', 'Version'], [pass('Version')], NOW),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('waits for a pending check', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'pending')], NOW),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('waits for a cancelled check, which may be run again', () => {
    assert.deepEqual(mergeReadiness(['Test'], [check('Test', 'cancel')], NOW), {
      state: 'wait',
      waiting: ['Test'],
    });
  });

  it('counts a skipped check as done', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'skipping')], NOW),
      { state: 'ready' },
    );
  });

  it('fails on a required check that failed in this turn, while others still wait', () => {
    assert.deepEqual(
      mergeReadiness(
        ['Lint', 'Test', 'Build'],
        [check('Lint', 'fail'), pass('Build')],
        NOW,
      ),
      { state: 'failed', failed: ['Lint'] },
    );
  });

  it('ignores a check that is not required', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [pass('Test'), check('Optional', 'fail')], NOW),
      { state: 'ready' },
    );
  });

  it('waits on a result it does not know', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'neutral')], NOW),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('waits when nothing is required yet, so an empty list never merges', () => {
    assert.deepEqual(mergeReadiness([], [pass('Test')], NOW), {
      state: 'wait',
      waiting: [],
    });
  });

  it('lists every required check that waits, in the order required', () => {
    assert.deepEqual(mergeReadiness(['A', 'B', 'C'], [pass('B')], NOW), {
      state: 'wait',
      waiting: ['A', 'C'],
    });
  });
});

describe('mergeReadiness, on a second admission with no change to the branch', () => {
  it('runs again, once for each run, the required checks that failed before the turn', () => {
    assert.deepEqual(
      mergeReadiness(
        ['Test', 'Lint', 'Real'],
        [
          check('Test', 'fail', EARLIER, '111'),
          check('Lint', 'fail', EARLIER, '111'),
          check('Real', 'fail', EARLIER, '222'),
        ],
        NOW,
      ),
      { state: 'rerun', runs: ['111', '222'] },
    );
  });

  it('waits once the old failures were run again and are pending', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'pending', EARLIER)], RERUN),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('is ready when the checks that were run again pass', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'pass', THIS_TURN)], RERUN),
      { state: 'ready' },
    );
  });

  it('fails when a check that was run again fails again', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'fail', THIS_TURN)], RERUN),
      { state: 'failed', failed: ['Test'] },
    );
  });

  it('runs an old failure again only once in a turn', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'fail', EARLIER)], RERUN),
      { state: 'failed', failed: ['Test'] },
    );
  });

  it('fails on an old failure that is not a workflow run it can start again', () => {
    assert.deepEqual(
      mergeReadiness(
        ['Test', 'Sonar'],
        [
          check('Test', 'fail', EARLIER),
          {
            name: 'Sonar',
            bucket: 'fail',
            startedAt: EARLIER,
            link: 'https://sonarqube.us/dashboard?id=x',
          },
        ],
        NOW,
      ),
      { state: 'failed', failed: ['Sonar'] },
    );
  });

  it('fails on a failure of this turn, even with old failures beside it', () => {
    assert.deepEqual(
      mergeReadiness(
        ['Test', 'Lint'],
        [check('Test', 'fail', EARLIER), check('Lint', 'fail', THIS_TURN)],
        NOW,
      ),
      { state: 'failed', failed: ['Lint'] },
    );
  });

  it('counts a start time it cannot read as this turn', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [check('Test', 'fail', '')], NOW),
      { state: 'failed', failed: ['Test'] },
    );
  });
});
