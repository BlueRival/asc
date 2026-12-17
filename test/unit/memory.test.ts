import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { Memory } from '../../src/memory';
import { MockTimers } from './mocks';

describe('Memory', () => {
  it('returns a value it was given until its timer fires', async () => {
    const timers = new MockTimers();
    const memory = new Memory<object, string>(250, timers);

    await memory.set({ id: 1 }, 'value');
    assert.equal(await memory.get({ id: 1 }), 'value');
    assert.deepEqual(timers.waiting, [250]);

    timers.fireAll();
    assert.equal(await memory.get({ id: 1 }), undefined);
  });

  it('starts the time again when a key is set again', async () => {
    const timers = new MockTimers();
    const memory = new Memory<string, string>(250, timers);

    await memory.set('k', 'old');
    await memory.set('k', 'new');

    assert.deepEqual(timers.waiting, [250]);
    assert.equal(await memory.get('k'), 'new');
  });

  it('stops the timer of a key it clears', async () => {
    const timers = new MockTimers();
    const memory = new Memory<string, string>(250, timers);

    await memory.set('k', 'value');
    await memory.clear('k');

    assert.deepEqual(timers.waiting, []);
    assert.equal(await memory.get('k'), undefined);
  });

  it('does nothing when it clears a key it does not have', async () => {
    const memory = new Memory<string, string>(250, new MockTimers());

    await memory.clear('k');
    assert.equal(await memory.get('k'), undefined);
  });
});
