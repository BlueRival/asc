import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { nodeTimers } from '../../src/timers';

describe('nodeTimers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls the callback once its time is up', () => {
    let calls = 0;
    nodeTimers.start(() => {
      calls += 1;
    }, 100);

    vi.advanceTimersByTime(99);
    assert.equal(calls, 0);
    vi.advanceTimersByTime(1);
    assert.equal(calls, 1);
  });

  it('never calls the callback of a timer that was cancelled', () => {
    let calls = 0;
    const cancel = nodeTimers.start(() => {
      calls += 1;
    }, 100);

    cancel();
    vi.advanceTimersByTime(100);
    assert.equal(calls, 0);
  });
});
