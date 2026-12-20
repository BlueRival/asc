import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { mergeReadiness } from '../../.github/scripts/merge-rules.mts';

const pass = (name: string) => ({ name, bucket: 'pass' });

describe('mergeReadiness', () => {
  it('is ready when every required check passed', () => {
    assert.deepEqual(
      mergeReadiness(['Test', 'Version'], [pass('Test'), pass('Version')]),
      { state: 'ready' },
    );
  });

  it('waits for a required check that has not reported yet', () => {
    assert.deepEqual(mergeReadiness(['Test', 'Version'], [pass('Version')]), {
      state: 'wait',
      waiting: ['Test'],
    });
  });

  it('waits for a pending check', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [{ name: 'Test', bucket: 'pending' }]),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('waits for a cancelled check, which may be run again', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [{ name: 'Test', bucket: 'cancel' }]),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('counts a skipped check as done', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [{ name: 'Test', bucket: 'skipping' }]),
      { state: 'ready' },
    );
  });

  it('fails on a failed required check, while others still wait', () => {
    assert.deepEqual(
      mergeReadiness(
        ['Lint', 'Test', 'Build'],
        [{ name: 'Lint', bucket: 'fail' }, pass('Build')],
      ),
      { state: 'failed', failed: ['Lint'] },
    );
  });

  it('ignores a check that is not required', () => {
    assert.deepEqual(
      mergeReadiness(
        ['Test'],
        [pass('Test'), { name: 'Optional', bucket: 'fail' }],
      ),
      { state: 'ready' },
    );
  });

  it('waits on a result it does not know', () => {
    assert.deepEqual(
      mergeReadiness(['Test'], [{ name: 'Test', bucket: 'neutral' }]),
      { state: 'wait', waiting: ['Test'] },
    );
  });

  it('waits when nothing is required yet, so an empty list never merges', () => {
    assert.deepEqual(mergeReadiness([], [pass('Test')]), {
      state: 'wait',
      waiting: [],
    });
  });

  it('lists every required check that waits, in the order required', () => {
    assert.deepEqual(mergeReadiness(['A', 'B', 'C'], [pass('B')]), {
      state: 'wait',
      waiting: ['A', 'C'],
    });
  });
});
